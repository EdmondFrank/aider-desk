import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResponseMessage, TaskStateData, UserMessageData } from '@common/types';

import { createMockApi } from '@/__tests__/mocks/api';
import { useApi } from '@/contexts/ApiContext';
import { useTaskActions } from '@/hooks/useTaskActions';
import { setMessages, unloadTask, useTaskStore } from '@/stores/taskStore';

vi.mock('@/contexts/ApiContext', () => ({ useApi: vi.fn() }));

const baseDir = '/progressive-loading';
const taskId = 'task-1';

const createUserMessages = (prefix: string, count: number): UserMessageData[] =>
  Array.from({ length: count }, (_, index) => ({
    type: 'user' as const,
    id: `${prefix}-${index + 1}`,
    baseDir,
    taskId,
    content: `${prefix} message ${index + 1}`,
  }));

const createTaskState = (messages: TaskStateData['messages']): TaskStateData => ({
  messages,
  files: [],
  todoItems: [],
  queuedPrompts: [],
  question: null,
  workingMode: 'local',
});

const messages = () => useTaskStore.getState().taskMessagesMap.get(taskId) || [];

// fork: the lite profile coalesces message updates into a 32 ms window instead of the next
// animation frame, so the first flush lands one coalescing tick after the load.
const MESSAGE_FLUSH_TICK_MS = 40;

describe('useTaskActions progressive message loading', () => {
  const api = createMockApi();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.mocked(useApi).mockReturnValue(api);
    unloadTask(taskId);
  });

  afterEach(() => {
    unloadTask(taskId);
    vi.useRealTimers();
  });

  const loadTask = async () => {
    const { result } = renderHook(() => useTaskActions({ baseDir }));
    await act(async () => {
      await result.current.loadTask(taskId);
    });
    return result;
  };

  it('renders the initial window first and merges older messages after paint', async () => {
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 30)));
    await loadTask();

    expect(messages()).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages()).toHaveLength(10);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(messages()).toHaveLength(30);
    expect(messages().map((message) => message.id)).toEqual(createUserMessages('msg', 30).map((message) => message.id));
  });

  it('keeps reloaded history in order and preserves a response streamed during the reload', async () => {
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 25)));
    const result = await loadTask();
    act(() => {
      vi.advanceTimersByTime(100);
    });

    const snapshot = createUserMessages('msg', 30);
    const streamedResponse: ResponseMessage = { id: 'streamed-response', type: 'response', content: 'Still streaming', finished: false };
    api.loadTask.mockImplementationOnce(async () => {
      setMessages(taskId, (current) => [...current, streamedResponse]);
      return createTaskState(snapshot);
    });
    await act(async () => {
      await result.current.loadTask(taskId);
    });

    const expectedIds = [...snapshot.map((message) => message.id), streamedResponse.id];
    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages().map((message) => message.id)).toEqual(expectedIds);
    expect(messages().at(-1)).toEqual(streamedResponse);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(messages().map((message) => message.id)).toEqual(expectedIds);
  });

  it('does not prepend older messages after clearSession', async () => {
    const { result } = renderHook(() => useTaskActions({ baseDir }));
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 30)));
    await act(async () => {
      await result.current.loadTask(taskId);
    });
    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages()).toHaveLength(10);

    act(() => {
      result.current.resetTask(taskId);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(messages()).toHaveLength(0);
  });

  it('does not prepend older messages after unloadTask', async () => {
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 30)));
    await loadTask();
    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages()).toHaveLength(10);

    act(() => {
      unloadTask(taskId);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(useTaskStore.getState().taskMessagesMap.has(taskId)).toBe(false);
  });

  it('discards a superseded load and only renders the latest one', async () => {
    let resolveFirst: ((state: TaskStateData) => void) | undefined;
    api.loadTask.mockImplementationOnce(
      () =>
        new Promise<TaskStateData>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('new', 30)));

    const { result } = renderHook(() => useTaskActions({ baseDir }));
    let firstLoad: Promise<void> | undefined;
    act(() => {
      firstLoad = result.current.loadTask(taskId);
    });
    await act(async () => {
      await result.current.loadTask(taskId);
    });
    await act(async () => {
      resolveFirst?.(createTaskState(createUserMessages('old', 30)));
      await firstLoad;
    });

    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages()).toHaveLength(10);
    expect(messages().every((message) => message.id.startsWith('new-'))).toBe(true);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(messages()).toHaveLength(30);
    expect(messages().every((message) => message.id.startsWith('new-'))).toBe(true);
  });

  it('loads everything directly when history fits the window', async () => {
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 5)));
    await loadTask();

    act(() => {
      vi.advanceTimersByTime(MESSAGE_FLUSH_TICK_MS);
    });
    expect(messages()).toHaveLength(5);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(messages()).toHaveLength(5);
  });

  it('drops message updates for a task that has never been opened', async () => {
    const unopenedTaskId = 'never-opened-task';
    unloadTask(unopenedTaskId);

    act(() => {
      setMessages(unopenedTaskId, (current) => [
        ...current,
        { type: 'user', id: 'unopened-1', baseDir, taskId: unopenedTaskId, content: 'background run message' } as UserMessageData,
      ]);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(useTaskStore.getState().taskMessagesMap.has(unopenedTaskId)).toBe(false);
    expect(useTaskStore.getState().taskStateMap.get(unopenedTaskId)?.loaded ?? false).toBe(false);
  });

  it('keeps reopened history in context order instead of appending it after the window', async () => {
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 5)));
    await loadTask();
    act(() => {
      vi.advanceTimersByTime(100);
    });

    act(() => {
      unloadTask(taskId);
    });

    // simulate a live event arriving while the task is unloaded
    act(() => {
      setMessages(taskId, (current) => [...current, { type: 'user', id: 'msg-6', baseDir, taskId, content: 'message 6' } as UserMessageData]);
    });

    // on reopen the persisted snapshot already contains msg-6
    api.loadTask.mockResolvedValue(createTaskState(createUserMessages('msg', 6)));
    await loadTask();
    act(() => {
      vi.advanceTimersByTime(16);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(messages().map((message) => message.id)).toEqual(createUserMessages('msg', 6).map((message) => message.id));
  });
});
