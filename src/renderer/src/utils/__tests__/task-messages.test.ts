import { describe, expect, it } from 'vitest';
import { TODO_TOOL_GROUP_NAME } from '@common/tools';
import { Message, ResponseMessage, TaskStateData, ToolMessage } from '@common/types';

import {
  TASK_LOAD_MESSAGES_WINDOW,
  convertTaskStateMessages,
  mergeTaskMessages,
  prependOlderMessages,
  splitTaskMessagesForInitialRender,
} from '@/utils/task-messages';

describe('convertTaskStateMessages', () => {
  it('converts the complete persisted trace into renderer messages', () => {
    const messages: TaskStateData['messages'] = [
      { type: 'user', id: 'user-1', baseDir: '/project', taskId: 'task-1', content: 'Implement it' },
      {
        type: 'response-completed',
        messageId: 'response-1',
        baseDir: '/project',
        taskId: 'task-1',
        content: 'Done',
        reasoning: 'Reasoning',
        reflectedMessage: 'Retrying',
      },
      {
        type: 'tool',
        id: 'tool-1',
        baseDir: '/project',
        taskId: 'task-1',
        serverName: 'built-in',
        toolName: 'shell',
        args: { command: 'pwd' },
        response: '/project',
        finished: true,
      },
    ];

    const result = convertTaskStateMessages(messages);

    expect(result.map((message) => message.type)).toEqual(['user', 'reflected-message', 'response', 'tool']);
    expect(result[2]).toEqual(expect.objectContaining({ id: 'response-1', content: 'Done', reasoning: 'Reasoning' }));
    expect(result[3]).toEqual(expect.objectContaining({ id: 'tool-1', content: '/project', args: { command: 'pwd' } }));
  });

  it('excludes persisted todo tools handled by task state', () => {
    const messages: TaskStateData['messages'] = [
      {
        type: 'tool',
        id: 'todo-1',
        baseDir: '/project',
        taskId: 'task-1',
        serverName: TODO_TOOL_GROUP_NAME,
        toolName: 'get_items',
        finished: true,
      },
    ];

    expect(convertTaskStateMessages(messages)).toEqual([]);
  });
});

describe('persistent log hydration and reconciliation', () => {
  it('preserves backend IDs and structured actions across repeated reconnects', () => {
    const actions = [{ id: 'undoContextChange', data: { checkpointId: 'context.pre-compaction.001.json' } }];
    const snapshot: TaskStateData['messages'] = [
      { id: 'log-1', baseDir: '/project', taskId: 'task-1', level: 'info', message: 'Compacted', actions, timestamp: 10, persistent: true },
    ];
    const first = convertTaskStateMessages(snapshot);
    expect(first[0]).toMatchObject({ id: 'log-1', actions, content: 'Compacted', timestamp: 10, persistent: true });
    const live = [...first, { id: 'transient', type: 'log' as const, level: 'warning' as const, content: 'Transient warning' }];
    let messages = live;
    for (let index = 0; index < 3; index++) {
      messages = mergeTaskMessages(convertTaskStateMessages(snapshot), messages);
    }
    expect(messages.map((message) => message.id)).toEqual(['log-1', 'transient']);
  });
});

describe('prependOlderMessages', () => {
  const older = [
    { type: 'user' as const, id: 'user-1', baseDir: '/project', taskId: 'task-1', content: 'First' },
    { type: 'user' as const, id: 'user-2', baseDir: '/project', taskId: 'task-1', content: 'Second' },
  ];
  const windowed = [
    { type: 'user' as const, id: 'user-3', baseDir: '/project', taskId: 'task-1', content: 'Third' },
    { type: 'log' as const, id: 'log-1', baseDir: '/project', taskId: 'task-1', level: 'info' as const, content: 'Log' },
  ];

  it('prepends older messages before the initially rendered window', () => {
    expect(prependOlderMessages(older, windowed).map((message) => message.id)).toEqual(['user-1', 'user-2', 'user-3', 'log-1']);
  });

  it('keeps the live copy when an older message id collides with an existing message', () => {
    const overlapping = [...older, { type: 'user' as const, id: 'user-2', baseDir: '/project', taskId: 'task-1', content: 'Stale duplicate' }];
    const result = prependOlderMessages(overlapping, windowed);
    expect(result.map((message) => message.id)).toEqual(['user-1', 'user-2', 'user-3', 'log-1']);
    expect(result.find((message) => message.id === 'user-2')).toMatchObject({ content: 'Second' });
  });

  it('returns the current messages unchanged when there are no older messages', () => {
    expect(prependOlderMessages([], windowed)).toEqual(windowed);
  });
});

describe('splitTaskMessagesForInitialRender', () => {
  const user = (id: string, groupId?: string): Message => ({
    type: 'user',
    id,
    content: id,
    ...(groupId ? { promptContext: { id, group: { id: groupId, finished: true } } } : {}),
  });

  it('returns everything when the history fits into the window', () => {
    const messages = [user('user-1'), user('user-2'), user('user-3')];

    expect(splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW)).toEqual({ initialMessages: messages, olderMessages: [] });
  });

  it('splits standalone messages at the window size', () => {
    const messages = Array.from({ length: TASK_LOAD_MESSAGES_WINDOW + 4 }, (_, index) => user(`user-${index + 1}`));
    const { initialMessages, olderMessages } = splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW);

    expect(olderMessages).toHaveLength(4);
    expect(initialMessages).toHaveLength(TASK_LOAD_MESSAGES_WINDOW);
    expect([...olderMessages, ...initialMessages]).toEqual(messages);
  });

  it('moves the window start to the first message of a prompt-context group spanning the boundary', () => {
    const messages = [
      ...Array.from({ length: 7 }, (_, index) => user(`old-${index + 1}`)),
      user('group-1', 'turn-1'),
      user('group-2', 'turn-1'),
      user('group-3', 'turn-1'),
      ...Array.from({ length: TASK_LOAD_MESSAGES_WINDOW - 1 }, (_, index) => user(`tail-${index + 1}`)),
    ];
    const { initialMessages, olderMessages } = splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW);

    expect(initialMessages[0]).toMatchObject({ id: 'group-1' });
    expect(initialMessages.map((message) => message.id)).toEqual([
      'group-1',
      'group-2',
      'group-3',
      ...Array.from({ length: TASK_LOAD_MESSAGES_WINDOW - 1 }, (_, index) => `tail-${index + 1}`),
    ]);
    expect(olderMessages.every((message) => message.promptContext?.group?.id !== 'turn-1')).toBe(true);
    expect([...olderMessages, ...initialMessages]).toEqual(messages);
  });

  it('moves the window start before a response + tool run when the boundary lands inside it', () => {
    const tool = (id: string): ToolMessage => ({ type: 'tool', id, content: id, serverName: 'built-in', toolName: 'shell', args: {}, finished: true });
    const response = (id: string): ResponseMessage => ({ type: 'response', id, content: id, finished: true });
    const messages = [
      ...Array.from({ length: 7 }, (_, index) => user(`old-${index + 1}`)),
      response('response-1'),
      tool('tool-1'),
      tool('tool-2'),
      ...Array.from({ length: TASK_LOAD_MESSAGES_WINDOW - 1 }, (_, index) => user(`tail-${index + 1}`)),
    ];
    const { initialMessages, olderMessages } = splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW);

    expect(initialMessages[0]).toMatchObject({ id: 'response-1' });
    expect(initialMessages.map((message) => message.id)).toEqual([
      'response-1',
      'tool-1',
      'tool-2',
      ...Array.from({ length: TASK_LOAD_MESSAGES_WINDOW - 1 }, (_, index) => `tail-${index + 1}`),
    ]);
    expect([...olderMessages, ...initialMessages]).toEqual(messages);
  });

  it('moves the window start to the first message of a group reached while walking back over a tool run', () => {
    const tool = (id: string, groupId?: string): ToolMessage => ({
      type: 'tool',
      id,
      content: id,
      serverName: 'built-in',
      toolName: 'shell',
      args: {},
      finished: true,
      ...(groupId ? { promptContext: { id, group: { id: groupId, finished: true } } } : {}),
    });
    const messages = [
      ...Array.from({ length: 7 }, (_, index) => user(`old-${index + 1}`)),
      user('group-first', 'turn-1'),
      tool('tool-g', 'turn-1'),
      tool('tool-u'),
      ...Array.from({ length: 8 }, (_, index) => user(`tail-${index + 1}`)),
    ];
    const { initialMessages, olderMessages } = splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW);

    expect(initialMessages[0]).toMatchObject({ id: 'group-first' });
    expect(olderMessages.every((message) => message.promptContext?.group?.id !== 'turn-1')).toBe(true);
    expect([...olderMessages, ...initialMessages]).toEqual(messages);
  });

  it('returns nothing initial when the window size is not positive', () => {
    const messages = [user('user-1'), user('user-2')];

    expect(splitTaskMessagesForInitialRender(messages, 0)).toEqual({ initialMessages: [], olderMessages: messages });
  });

  it('keeps grouped and standalone windows identical before and after prepending older messages', () => {
    const messages = [
      ...Array.from({ length: 8 }, (_, index) => user(`old-${index + 1}`)),
      user('group-1', 'turn-1'),
      user('group-2', 'turn-1'),
      ...Array.from({ length: TASK_LOAD_MESSAGES_WINDOW - 1 }, (_, index) => user(`tail-${index + 1}`)),
    ];
    const { initialMessages, olderMessages } = splitTaskMessagesForInitialRender(messages, TASK_LOAD_MESSAGES_WINDOW);
    const combined = prependOlderMessages(olderMessages, initialMessages);

    expect(combined).toEqual(messages);
  });
});
