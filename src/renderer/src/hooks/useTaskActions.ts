import { useCallback, useMemo } from 'react';
import { Message } from '@common/types';

import { cancelPendingOlderMessages, clearSession, registerPendingOlderMessages, setMessages, updateTaskState, useTaskStore } from '@/stores/taskStore';
import {
  TASK_LOAD_MESSAGES_WINDOW,
  convertTaskStateMessages,
  mergeTaskMessages,
  prependOlderMessages,
  splitTaskMessagesForInitialRender,
} from '@/utils/task-messages';
import { setTaskAllFiles } from '@/stores/taskFilesStore';
import { useProjectStore } from '@/stores/projectStore';
import { getTaskDir } from '@/utils/task-utils';
import { useApi } from '@/contexts/ApiContext';

type UseTaskActionsParams = {
  baseDir: string;
};

const loadGenerationMap = new Map<string, number>();

// Runs the callback once the current frame has been painted: two rAFs make sure
// the store's own rAF-batched message update was committed and rendered, the
// trailing macrotask keeps the merge off the frame that shows the first window.
const scheduleAfterPaint = (callback: () => void): (() => void) => {
  let cancelled = false;
  let frame = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      timeout = setTimeout(() => {
        if (!cancelled) {
          callback();
        }
      }, 0);
    });
  });

  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  };
};

const loadTaskIntoStore = async (api: ReturnType<typeof useApi>, baseDir: string, taskId: string) => {
  cancelPendingOlderMessages(taskId);
  const generation = (loadGenerationMap.get(taskId) ?? 0) + 1;
  loadGenerationMap.set(taskId, generation);

  try {
    updateTaskState(taskId, { loading: true });

    const { messages: stateMessages, files, todoItems, question, queuedPrompts } = await api.loadTask(baseDir, taskId);

    if (loadGenerationMap.get(taskId) !== generation) {
      return;
    }

    const messages = convertTaskStateMessages(stateMessages);
    const alreadyLoaded = useTaskStore.getState().taskStateMap.get(taskId)?.loaded;

    let olderMessages: Message[] = [];
    setMessages(taskId, (existingMessages) => {
      // Merge the buffered live messages into the full snapshot first, so events that arrived
      // while the task was unloaded (e.g. a run by another agent) keep their context order
      // instead of being appended after the initial render window.
      const merged = mergeTaskMessages(messages, existingMessages);
      if (alreadyLoaded) {
        return merged;
      }
      const split = splitTaskMessagesForInitialRender(merged, TASK_LOAD_MESSAGES_WINDOW);
      olderMessages = split.olderMessages;
      return split.initialMessages;
    });
    updateTaskState(taskId, {
      loading: false,
      loaded: true,
      contextFiles: files,
      todoItems: todoItems || [],
      question,
      queuedPrompts,
      lastActiveAt: new Date(),
    });

    if (olderMessages.length > 0) {
      registerPendingOlderMessages(
        taskId,
        scheduleAfterPaint(() => {
          cancelPendingOlderMessages(taskId);
          if (!useTaskStore.getState().taskStateMap.get(taskId)?.loaded) {
            return;
          }
          setMessages(taskId, (existingMessages) => prependOlderMessages(olderMessages, existingMessages));
        }),
      );
    }
  } catch (error) {
    if (loadGenerationMap.get(taskId) === generation) {
      updateTaskState(taskId, { loading: false });
    }
    // eslint-disable-next-line no-console
    console.error('Failed to load task:', error);
  }
};

export const useTaskActions = ({ baseDir }: UseTaskActionsParams) => {
  const api = useApi();

  const loadTask = useCallback(
    async (taskId: string) => {
      await loadTaskIntoStore(api, baseDir, taskId);
    },
    [api, baseDir],
  );

  const resetTask = useCallback(
    (taskId: string) => {
      api.resetTask(baseDir, taskId);
      clearSession(taskId);
      setMessages(taskId, () => []);
    },
    [api, baseDir],
  );

  const restartAiderConnector = useCallback(
    (taskId: string) => {
      api.restartAiderConnector(baseDir, taskId);
    },
    [api, baseDir],
  );

  const answerQuestion = useCallback(
    (taskId: string, answer: string) => {
      api.answerQuestion(baseDir, taskId, answer);
      updateTaskState(taskId, { question: null });
    },
    [api, baseDir],
  );

  const interruptResponse = useCallback(
    (taskId: string, interruptId?: string) => {
      api.interruptResponse(baseDir, taskId, interruptId);
      updateTaskState(taskId, {
        question: null,
      });
    },
    [api, baseDir],
  );

  const updateTaskAgentProfile = useCallback(
    (taskId: string, agentProfileId: string, provider: string, model: string) => {
      void api.updateTask(baseDir, taskId, {
        agentProfileId,
        provider,
        model,
      });
    },
    [api, baseDir],
  );

  const refreshAllFiles = useCallback(
    async (taskId: string, useGit = true) => {
      const refreshedFiles = await api.getAllFiles(baseDir, taskId, useGit);
      const tasks = useProjectStore.getState().projectTasksMap.get(baseDir) || [];
      const task = tasks.find((t) => t.id === taskId);
      const taskDir = task ? getTaskDir(task) : baseDir;
      setTaskAllFiles(taskId, taskDir, refreshedFiles);
    },
    [api, baseDir],
  );

  const refreshContextFiles = useCallback(
    async (taskId: string) => {
      await api.refreshContextFiles(baseDir, taskId);
    },
    [api, baseDir],
  );

  return useMemo(
    () => ({
      loadTask,
      clearSession,
      resetTask,
      restartAiderConnector,
      answerQuestion,
      interruptResponse,
      updateTaskAgentProfile,
      refreshAllFiles,
      refreshContextFiles,
    }),
    [loadTask, resetTask, restartAiderConnector, answerQuestion, interruptResponse, updateTaskAgentProfile, refreshAllFiles, refreshContextFiles],
  );
};
