import { tool, type ModelMessage, type ToolSet } from 'ai';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { EXTENSION_TOOL_GROUP_NAME } from '@common/tools';

import type { AgentProfile, ContextFile, ContextMessage, PromptContext } from '@common/types';
import type { Task } from '@/task';

export const COMPACT_TOOL_NAME = 'compact';

export enum CompactMode {
  Summary = 'summary',
  Smart = 'smart',
}

export type CompactionRequest = {
  mode: CompactMode;
  focus?: string;
  keepRecent?: number;
};

export type ApplyCompactionDeps = {
  task: Task;
  profile: AgentProfile;
  contextMessages: ContextMessage[];
  contextFiles: ContextFile[];
  messages: ModelMessage[];
  resultMessages: ContextMessage[];
  promptContext?: PromptContext;
  abortSignal?: AbortSignal;
  prepareMessages: (task: Task, profile: AgentProfile, contextMessages: ContextMessage[], contextFiles: ContextFile[]) => Promise<ModelMessage[]>;
};

const pendingCompactions = new WeakMap<Task, CompactionRequest>();

export const requestCompaction = (task: Task, request: CompactionRequest): void => {
  pendingCompactions.set(task, request);
};

export const takeCompactionRequest = (task: Task): CompactionRequest | undefined => {
  const request = pendingCompactions.get(task);
  if (request) {
    pendingCompactions.delete(task);
  }
  return request;
};

export const createCompactToolset = (task: Task, promptContext?: PromptContext): ToolSet => {
  const compactTool = tool({
    description: [
      'Compacts the conversation history to free context window space. Call it when context is tight or before starting a large new sub-task instead of waiting for automatic compaction.',
      'The compaction runs right after the current step and the conversation continues from the compacted history.',
      '- mode "summary" (default): the history is replaced by an LLM-generated structured summary. Pass `focus` to steer the summary toward what matters next (decisions, file paths, open questions, ...).',
      '- mode "smart": old tool output is truncated or redacted in place without an LLM call; the most recent `keepRecent` messages stay untouched.',
    ].join('\n'),
    inputSchema: z.object({
      focus: z
        .string()
        .optional()
        .describe('Summary mode only: extra instructions appended to the compaction prompt, telling the summary what to keep or focus on.'),
      mode: z
        .enum([CompactMode.Summary, CompactMode.Smart])
        .optional()
        .default(CompactMode.Summary)
        .describe('"summary" (default) replaces the history with an LLM summary; "smart" prunes old tool output in place.'),
      keepRecent: z.number().int().min(0).optional().describe('Smart mode only: number of most recent messages left untouched (default 10).'),
    }),
    execute: async (input, { toolCallId }) => {
      task.addToolMessage(toolCallId, EXTENSION_TOOL_GROUP_NAME, COMPACT_TOOL_NAME, input, undefined, undefined, promptContext);

      const mode = input.mode ?? CompactMode.Summary;
      const focus = input.focus?.trim();
      requestCompaction(task, {
        mode,
        focus: mode === CompactMode.Summary && focus ? focus : undefined,
        keepRecent: mode === CompactMode.Smart ? input.keepRecent : undefined,
      });

      return mode === CompactMode.Smart
        ? 'Smart compaction requested: old tool output will be pruned right after this step, keeping the most recent messages intact.'
        : 'Summary compaction requested: the conversation will be replaced by a summary right after this step.';
    },
  });

  return {
    [COMPACT_TOOL_NAME]: compactTool,
  };
};

export const applyCompactionRequest = async ({
  task,
  profile,
  contextMessages,
  contextFiles,
  messages,
  resultMessages,
  promptContext,
  abortSignal,
  prepareMessages,
}: ApplyCompactionDeps): Promise<boolean> => {
  const request = takeCompactionRequest(task);
  if (!request) {
    return false;
  }

  if (request.mode === CompactMode.Smart) {
    const compactedMessages = await task.smartCompactConversation(
      [...contextMessages, ...resultMessages],
      'Conversation compacted (agent request).',
      request.keepRecent !== undefined ? { protectedMessageCount: request.keepRecent } : undefined,
      promptContext?.id,
    );

    contextMessages.length = 0;
    messages.length = 0;
    resultMessages.length = 0;

    contextMessages.push(...compactedMessages);
    messages.push(...(await prepareMessages(task, profile, compactedMessages, contextFiles)));
  } else {
    await task.compactConversation(
      'agent',
      request.focus,
      profile,
      [...contextMessages, ...resultMessages],
      promptContext,
      abortSignal,
      false,
      'Compacting conversation (agent request)...',
    );

    contextMessages.length = 0;
    messages.length = 0;
    resultMessages.length = 0;

    contextMessages.push(...(await task.getContextMessages()));
    messages.push(...(await prepareMessages(task, profile, contextMessages, contextFiles)));

    resultMessages.push({
      id: uuidv4(),
      role: 'user',
      content: 'Continue the work based on the compacted summary of the conversation.',
      promptContext,
    });
    messages.push(...(resultMessages as ModelMessage[]));
  }

  if (promptContext?.id) {
    task.durabilityManager?.replaceConversation(promptContext.id, contextMessages, resultMessages);
  }

  return true;
};
