import { describe, expect, it, vi } from 'vitest';
import { EXTENSION_TOOL_GROUP_NAME } from '@common/tools';

import { applyCompactionRequest, COMPACT_TOOL_NAME, CompactMode, createCompactToolset, requestCompaction, takeCompactionRequest } from '../compact-tool';

import type { ModelMessage } from 'ai';
import type { AgentProfile, ContextFile, ContextMessage, PromptContext } from '@common/types';
import type { Task } from '@/task';

const promptContext = { id: 'prompt-context-1' } as PromptContext;
const profile = { id: 'profile-1' } as AgentProfile;

const createMockTask = (overrides: Record<string, unknown> = {}) =>
  ({
    addToolMessage: vi.fn(),
    getContextMessages: vi.fn(async () => []),
    smartCompactConversation: vi.fn(async (messages: ContextMessage[]) => messages),
    compactConversation: vi.fn(async () => undefined),
    durabilityManager: { replaceConversation: vi.fn() },
    ...overrides,
  }) as unknown as Task;

const runTool = async (task: Task, input: Record<string, unknown>) => {
  const tool = createCompactToolset(task, promptContext)[COMPACT_TOOL_NAME];
  return (await tool.execute!(input, { toolCallId: 'call-1', messages: [], context: undefined as never })) as string;
};

const createApplyDeps = (task: Task, overrides: Record<string, unknown> = {}) => ({
  task,
  profile,
  contextMessages: [{ id: 'u1', role: 'user', content: 'old request' }] as ContextMessage[],
  contextFiles: [] as ContextFile[],
  messages: [] as ModelMessage[],
  resultMessages: [{ id: 't1', role: 'tool', content: [] }] as unknown as ContextMessage[],
  promptContext,
  abortSignal: undefined,
  prepareMessages: vi.fn(async (_task: Task, _profile: AgentProfile, messages: ContextMessage[]) => messages as unknown as ModelMessage[]),
  ...overrides,
});

describe('compact-tool', () => {
  it('registers a bare compact tool', () => {
    const toolset = createCompactToolset(createMockTask(), promptContext);

    expect(Object.keys(toolset)).toEqual([COMPACT_TOOL_NAME]);
  });

  it('defaults to summary mode and records the trimmed focus prompt', async () => {
    const task = createMockTask();

    const result = await runTool(task, { focus: '  keep the API decisions  ' });

    expect(result).toContain('Summary compaction requested');
    expect(task.addToolMessage).toHaveBeenCalledWith(
      'call-1',
      EXTENSION_TOOL_GROUP_NAME,
      COMPACT_TOOL_NAME,
      { focus: '  keep the API decisions  ' },
      undefined,
      undefined,
      promptContext,
    );
    expect(takeCompactionRequest(task)).toEqual({ mode: CompactMode.Summary, focus: 'keep the API decisions', keepRecent: undefined });
  });

  it('smart mode keeps keepRecent and ignores focus', async () => {
    const task = createMockTask();

    const result = await runTool(task, { mode: 'smart', focus: 'ignored', keepRecent: 4 });

    expect(result).toContain('Smart compaction requested');
    expect(takeCompactionRequest(task)).toEqual({ mode: CompactMode.Smart, focus: undefined, keepRecent: 4 });
  });

  it('returns a pending request only once', () => {
    const task = createMockTask();
    requestCompaction(task, { mode: CompactMode.Smart });

    expect(takeCompactionRequest(task)).toEqual({ mode: CompactMode.Smart });
    expect(takeCompactionRequest(task)).toBeUndefined();
  });

  it('does nothing without a pending request', async () => {
    const task = createMockTask();
    const deps = createApplyDeps(task);

    await expect(applyCompactionRequest(deps)).resolves.toBe(false);

    expect(task.compactConversation).not.toHaveBeenCalled();
    expect(task.smartCompactConversation).not.toHaveBeenCalled();
    expect(deps.messages).toEqual([]);
  });

  it('applies a summary compaction with the focus prompt and continues from the summary', async () => {
    const summary = { id: 'summary', role: 'assistant', content: '### **Conversation Summary**' } as ContextMessage;
    const task = createMockTask({ getContextMessages: vi.fn(async () => [{ id: 'u1', role: 'user', content: 'old request' }, summary]) });
    requestCompaction(task, { mode: CompactMode.Summary, focus: 'keep the API decisions' });
    const deps = createApplyDeps(task);

    await expect(applyCompactionRequest(deps)).resolves.toBe(true);

    expect(task.compactConversation).toHaveBeenCalledWith(
      'agent',
      'keep the API decisions',
      profile,
      [
        { id: 'u1', role: 'user', content: 'old request' },
        { id: 't1', role: 'tool', content: [] },
      ],
      promptContext,
      undefined,
      false,
      'Compacting conversation (agent request)...',
    );
    expect(deps.contextMessages).toEqual([{ id: 'u1', role: 'user', content: 'old request' }, summary]);
    expect(deps.resultMessages).toHaveLength(1);
    expect(deps.resultMessages[0]).toMatchObject({ role: 'user', promptContext });
    expect(deps.messages).toHaveLength(3);
    expect(task.durabilityManager?.replaceConversation).toHaveBeenCalledWith(promptContext.id, deps.contextMessages, deps.resultMessages);
  });

  it('applies a smart compaction with keepRecent as the protected window', async () => {
    const compacted = [{ id: 'u1', role: 'user', content: 'old request' }] as ContextMessage[];
    const task = createMockTask({ smartCompactConversation: vi.fn(async () => compacted) });
    requestCompaction(task, { mode: CompactMode.Smart, keepRecent: 4 });
    const deps = createApplyDeps(task);

    await expect(applyCompactionRequest(deps)).resolves.toBe(true);

    expect(task.smartCompactConversation).toHaveBeenCalledWith(
      [
        { id: 'u1', role: 'user', content: 'old request' },
        { id: 't1', role: 'tool', content: [] },
      ],
      'Conversation compacted (agent request).',
      { protectedMessageCount: 4 },
      promptContext.id,
    );
    expect(deps.contextMessages).toEqual(compacted);
    expect(deps.resultMessages).toEqual([]);
    expect(deps.messages).toEqual(compacted);
    expect(task.durabilityManager?.replaceConversation).toHaveBeenCalledWith(promptContext.id, deps.contextMessages, deps.resultMessages);
  });

  it('omits smart compaction options when keepRecent is not provided', async () => {
    const task = createMockTask();
    requestCompaction(task, { mode: CompactMode.Smart });
    const deps = createApplyDeps(task);

    await applyCompactionRequest(deps);

    expect(task.smartCompactConversation).toHaveBeenCalledWith(expect.any(Array), 'Conversation compacted (agent request).', undefined, promptContext.id);
  });
});
