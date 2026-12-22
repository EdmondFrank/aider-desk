import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApplicationAPI } from '@common/api';
import type { LoadingMessage, UserMessage } from '@common/types';

import { createMockApi } from '@/__tests__/mocks/api';
import { useApi } from '@/contexts/ApiContext';
import { useTaskMessageHandlers } from '@/hooks/useTaskMessageHandlers';
import { setMessages, unloadTask, updateTaskState, useTaskStore } from '@/stores/taskStore';

vi.mock('@/contexts/ApiContext', () => ({ useApi: vi.fn() }));

const baseDir = '/project';
const taskId = 'task-1';

const getMessages = () => useTaskStore.getState().taskMessagesMap.get(taskId);

describe('useTaskMessageHandlers', () => {
  afterEach(() => unloadTask(taskId));

  it('updates the optimistic row in place even when the server rewrites its text', async () => {
    const api: ApplicationAPI = createMockApi();
    vi.mocked(useApi).mockReturnValue(api);
    renderHook(() => useTaskMessageHandlers(baseDir, taskId));
    const handleUserMessage = vi.mocked(api.addUserMessageListener).mock.calls[0][2];
    updateTaskState(taskId, { loaded: true });
    const optimistic: UserMessage = { id: 'skill-prompt', type: 'user', content: '/skill:review', isOptimistic: true };
    const loading: LoadingMessage = { id: 'loading', type: 'loading', content: 'Thinking' };

    act(() => {
      setMessages(taskId, () => [optimistic, loading]);
      handleUserMessage({ baseDir, taskId, type: 'user', id: 'other-prompt', content: 'Another prompt' });
    });
    await waitFor(() => expect(getMessages()?.map((message) => message.id)).toEqual(['skill-prompt', 'other-prompt', 'loading']));
    expect(getMessages()?.[0]).toBe(optimistic);

    act(() => {
      handleUserMessage({ baseDir, taskId, type: 'user', id: 'skill-prompt', content: 'Execute review skill', timestamp: 100 });
    });
    await waitFor(() => expect(getMessages()?.[0]).toMatchObject({ id: 'skill-prompt', content: 'Execute review skill', timestamp: 100 }));
    expect(getMessages()?.map((message) => message.id)).toEqual(['skill-prompt', 'other-prompt', 'loading']);
    expect(getMessages()?.[0]).not.toHaveProperty('isOptimistic');
  });
});
