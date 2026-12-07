import { describe, expect, it } from 'vitest';
import { GroupMessage, isZenGroupMessage, LogMessage, Message, ResponseMessage, ToolMessage } from '@common/types';

import { groupZenMessages, hasZenActivityError, isZenActivityRunning, splitZenResponse, summarizeZenActivity } from '../zenMessages';
import { areMessagesEqual } from '../utils';
import { createMessageMapTurns } from '../messageMapUtils';

const response = (id: string, content = 'Answer'): ResponseMessage => ({ id, type: 'response', content, finished: true });
const tool = (id: string, content = '{}'): ToolMessage => ({ id, type: 'tool', content, serverName: 'power', toolName: 'bash', args: {}, finished: true });
const user: Message = { id: 'user', type: 'user', content: 'Question' };

describe('Zen message processing', () => {
  it('groups all assistant steps into one turn without mutating source messages', () => {
    const children = [response('first'), tool('tool'), response('last')];
    const messages = [user, ...children, { ...user, id: 'next' }, response('next-answer')];
    const result = groupZenMessages(messages);

    expect(result).toHaveLength(4);
    expect(result[0]).toBe(user);
    expect(result[1]).toMatchObject({ type: 'zen-group', children });
    expect(result[2]).toBe(messages[4]);
    expect(children[0]).not.toHaveProperty('children');
  });

  it('handles tool-only turns, nested groups and empty history', () => {
    const group: GroupMessage = { id: 'group', type: 'group', content: '', children: [response('nested')], group: { id: 'group', finished: true } };
    const children = [tool('orphan'), group];
    expect(groupZenMessages(children)[0]).toMatchObject({ children });
    expect(groupZenMessages([])).toEqual([]);
  });

  it('keeps actionable logs, errors and loading messages outside collapsed activity', () => {
    const log: Message = { id: 'log', type: 'log', content: 'Approval required' };
    const loading: Message = { id: 'loading', type: 'loading', content: 'Working' };
    const result = groupZenMessages([response('first'), log, tool('tool'), loading]);
    expect(result[1]).toBe(log);
    expect(result[3]).toBe(loading);
  });

  it('does not hide nested errors or approval actions behind an activity row', () => {
    const approval: LogMessage = { id: 'approval', type: 'log', level: 'info', content: 'Approval required', actions: [{ id: 'approve' }] };
    const group: GroupMessage = { id: 'group', type: 'group', content: '', children: [approval], group: { id: 'group', finished: false } };
    expect(groupZenMessages([response('r'), group])[1]).toBe(group);
    const failedGroup: GroupMessage = { ...group, children: [tool('failed', '{"exitCode":1}')] };
    expect(groupZenMessages([response('r'), failedGroup])[1]).toBe(failedGroup);
  });

  it('avoids generated ID collisions and keeps turn IDs stable while streaming', () => {
    const result = groupZenMessages([response('first'), { ...user, id: 'zen-first' }, response('second')]);
    expect(new Set(result.map((message) => message.id)).size).toBe(result.length);
    expect(groupZenMessages([response('first')])[0].id).toBe(groupZenMessages([response('first', 'More text'), tool('tool')])[0].id);
  });

  it('separates reasoning, including reasoning-only and legacy responses', () => {
    expect(splitZenResponse({ ...response('r', ''), reasoning: 'Private reasoning' })).toEqual({ content: '', reasoning: 'Private reasoning' });
    expect(splitZenResponse(response('r', '---\n► **THINKING**\nReasoning\n---\n► **ANSWER**\nFinal answer'))).toEqual({
      content: 'Final answer',
      reasoning: 'Reasoning',
    });
    expect(splitZenResponse(response('r', '---\n► **THINKING**\nStill thinking'))).toEqual({ content: '', reasoning: 'Still thinking' });
    expect(splitZenResponse(response('r'))).toEqual({ content: 'Answer', reasoning: '' });
  });

  it('tracks executing, streaming and completed activity', () => {
    expect(isZenActivityRunning({ ...response('r'), finished: false } as ResponseMessage)).toBe(true);
    expect(isZenActivityRunning(tool('t', ''))).toBe(true);
    expect(isZenActivityRunning({ ...tool('t'), isStreaming: true } as ToolMessage)).toBe(true);
    expect(isZenActivityRunning(tool('t'))).toBe(false);
  });

  it('identifies MCP errors and failed shell commands', () => {
    expect(hasZenActivityError(tool('t', '{"isError":true,"content":[]}'))).toBe(true);
    expect(hasZenActivityError(tool('t', '{"error":"Failed"}'))).toBe(true);
    expect(hasZenActivityError(tool('t', '{"exitCode":1,"stderr":"Failed"}'))).toBe(true);
    expect(hasZenActivityError(tool('t', '{"exitCode":0}'))).toBe(false);
    expect(hasZenActivityError(tool('t', ''))).toBe(false);
  });

  it('updates memoized groups when reasoning, completion or tool content changes', () => {
    const original = groupZenMessages([response('r'), tool('t')])[0];
    const changed = groupZenMessages([{ ...response('r'), reasoning: 'New reasoning' } as ResponseMessage, tool('t')])[0];
    const finished = groupZenMessages([{ ...response('r'), finished: false } as ResponseMessage, tool('t')])[0];
    expect(isZenGroupMessage(original)).toBe(true);
    expect(areMessagesEqual(original, changed)).toBe(false);
    expect(areMessagesEqual(original, finished)).toBe(false);
    expect(areMessagesEqual(original, groupZenMessages([response('r'), tool('t', '{"result":1}')])[0])).toBe(false);
    expect(areMessagesEqual(original, { ...original })).toBe(true);
  });

  it('retains assistant navigation previews after grouping', () => {
    const turns = createMessageMapTurns(groupZenMessages([user, response('first'), tool('t'), response('last', 'Final answer')]));
    expect(turns).toMatchObject([{ userIndex: 0, lastAssistantIndex: 1, lastAssistantPreview: 'Final answer' }]);
  });

  it('summarizes activity steps, unique edited files, and active running tool', () => {
    const editA: ToolMessage = {
      id: 'edit-a',
      type: 'tool',
      content: '{}',
      serverName: 'power',
      toolName: 'file_edit',
      args: { filePath: 'src/a.ts' },
      finished: true,
    };
    const editADup: ToolMessage = {
      id: 'edit-a-2',
      type: 'tool',
      content: '{}',
      serverName: 'power',
      toolName: 'file_write',
      args: { filePath: 'src/a.ts' },
      finished: true,
    };
    const runningBash: ToolMessage = {
      id: 'bash-1',
      type: 'tool',
      content: '',
      serverName: 'power',
      toolName: 'bash',
      args: {},
      finished: false,
    };

    expect(summarizeZenActivity([response('reasoning', 'Thinking'), editA, editADup])).toEqual({
      steps: 3,
      editedFiles: 1,
      editedPaths: ['src/a.ts'],
      activeToolName: undefined,
    });
    expect(summarizeZenActivity([editA, runningBash])).toEqual({
      steps: 2,
      editedFiles: 1,
      editedPaths: ['src/a.ts'],
      activeToolName: 'Bash',
    });
  });
});
