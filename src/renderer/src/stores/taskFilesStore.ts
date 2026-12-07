import { useShallow } from 'zustand/react/shallow';
import { createWithEqualityFn } from 'zustand/traditional';
import { shallow } from 'zustand/vanilla/shallow';
import { devtools } from 'zustand/middleware';
import { ApplicationAPI } from '@common/api';
import { UpdatedFile } from '@common/types';

interface TaskFilesStore {
  allFilesMap: Map<string, string[]>;
  autocompletionWordsMap: Map<string, string[]>;
  updatedFilesMap: Map<string, UpdatedFile[]>;
  usageMap: Map<string, Set<string>>;
  taskDirByTaskIdMap: Map<string, string>;

  setAllFiles: (taskId: string, taskDir: string, allFiles: string[]) => void;
  setAutocompletionWords: (taskId: string, taskDir: string, autocompletionWords: string[]) => void;
  setUpdatedFiles: (taskId: string, taskDir: string, updatedFiles: UpdatedFile[]) => void;
  updateUpdatedFiles: (taskDir: string, updateFiles: (prev: UpdatedFile[]) => UpdatedFile[]) => void;
  releaseTaskFiles: (taskId: string) => void;
}

const EMPTY_ALL_FILES: string[] = [];
const EMPTY_AUTOCOMPLETION_WORDS: string[] = [];
const EMPTY_UPDATED_FILES: UpdatedFile[] = [];

const DEVTOOLS_OPTIONS = {
  name: 'TaskFilesStore',
  enabled: import.meta.env.DEV,
  serialize: {
    options: {
      map: true,
      set: true,
    },
  },
};

const updateTaskDirTracking = (
  state: TaskFilesStore,
  taskId: string,
  newTaskDir: string,
): Pick<TaskFilesStore, 'allFilesMap' | 'autocompletionWordsMap' | 'updatedFilesMap' | 'usageMap' | 'taskDirByTaskIdMap'> => {
  const taskDirByTaskIdMap = new Map(state.taskDirByTaskIdMap);
  const usageMap = new Map(state.usageMap);
  const allFilesMap = new Map(state.allFilesMap);
  const autocompletionWordsMap = new Map(state.autocompletionWordsMap);
  const updatedFilesMap = new Map(state.updatedFilesMap);

  const oldTaskDir = taskDirByTaskIdMap.get(taskId);
  if (oldTaskDir && oldTaskDir !== newTaskDir) {
    taskDirByTaskIdMap.delete(taskId);
    const oldUsers = usageMap.get(oldTaskDir);
    if (oldUsers) {
      const updatedOldUsers = new Set(oldUsers);
      updatedOldUsers.delete(taskId);
      if (updatedOldUsers.size === 0) {
        usageMap.delete(oldTaskDir);
        allFilesMap.delete(oldTaskDir);
        autocompletionWordsMap.delete(oldTaskDir);
        updatedFilesMap.delete(oldTaskDir);
      } else {
        usageMap.set(oldTaskDir, updatedOldUsers);
      }
    }
  }

  taskDirByTaskIdMap.set(taskId, newTaskDir);
  const currentUsers = usageMap.get(newTaskDir);
  if (!currentUsers) {
    usageMap.set(newTaskDir, new Set([taskId]));
  } else if (!currentUsers.has(taskId)) {
    usageMap.set(newTaskDir, new Set(currentUsers).add(taskId));
  }

  return { taskDirByTaskIdMap, usageMap, allFilesMap, autocompletionWordsMap, updatedFilesMap };
};

export const useTaskFilesStore = createWithEqualityFn<TaskFilesStore>()(
  devtools(
    (set) => ({
      allFilesMap: new Map(),
      autocompletionWordsMap: new Map(),
      updatedFilesMap: new Map(),
      usageMap: new Map(),
      taskDirByTaskIdMap: new Map(),

      setAllFiles: (taskId, taskDir, allFiles) =>
        set((state) => {
          const tracking = updateTaskDirTracking(state, taskId, taskDir);
          const newAllFilesMap = new Map(tracking.allFilesMap);
          newAllFilesMap.set(taskDir, allFiles);
          return {
            ...tracking,
            allFilesMap: newAllFilesMap,
          };
        }),

      setAutocompletionWords: (taskId, taskDir, autocompletionWords) =>
        set((state) => {
          const tracking = updateTaskDirTracking(state, taskId, taskDir);
          const newAutocompletionWordsMap = new Map(tracking.autocompletionWordsMap);
          newAutocompletionWordsMap.set(taskDir, autocompletionWords);
          return {
            ...tracking,
            autocompletionWordsMap: newAutocompletionWordsMap,
          };
        }),

      setUpdatedFiles: (taskId, taskDir, updatedFiles) =>
        set((state) => {
          const tracking = updateTaskDirTracking(state, taskId, taskDir);
          const newUpdatedFilesMap = new Map(tracking.updatedFilesMap);
          newUpdatedFilesMap.set(taskDir, updatedFiles);
          return {
            ...tracking,
            updatedFilesMap: newUpdatedFilesMap,
          };
        }),

      updateUpdatedFiles: (taskDir, updateFiles) =>
        set((state) => {
          const current = state.updatedFilesMap.get(taskDir);
          if (!current) {
            return state;
          }
          const newUpdatedFilesMap = new Map(state.updatedFilesMap);
          newUpdatedFilesMap.set(taskDir, updateFiles(current));
          return {
            ...state,
            updatedFilesMap: newUpdatedFilesMap,
          };
        }),

      releaseTaskFiles: (taskId) =>
        set((state) => {
          const taskDir = state.taskDirByTaskIdMap.get(taskId);
          if (!taskDir) {
            return state;
          }

          const taskDirByTaskIdMap = new Map(state.taskDirByTaskIdMap);
          taskDirByTaskIdMap.delete(taskId);

          const users = state.usageMap.get(taskDir);
          if (!users) {
            return { ...state, taskDirByTaskIdMap };
          }

          const updatedUsers = new Set(users);
          updatedUsers.delete(taskId);
          if (updatedUsers.size > 0) {
            return {
              ...state,
              taskDirByTaskIdMap,
              usageMap: new Map(state.usageMap).set(taskDir, updatedUsers),
            };
          }

          const usageMap = new Map(state.usageMap);
          usageMap.delete(taskDir);
          const allFilesMap = new Map(state.allFilesMap);
          allFilesMap.delete(taskDir);
          const autocompletionWordsMap = new Map(state.autocompletionWordsMap);
          autocompletionWordsMap.delete(taskDir);
          const updatedFilesMap = new Map(state.updatedFilesMap);
          updatedFilesMap.delete(taskDir);
          return {
            ...state,
            taskDirByTaskIdMap,
            usageMap,
            allFilesMap,
            autocompletionWordsMap,
            updatedFilesMap,
          };
        }),
    }),
    DEVTOOLS_OPTIONS,
  ),
  shallow,
);

export const setTaskAllFiles = (taskId: string, taskDir: string, allFiles: string[]) => useTaskFilesStore.getState().setAllFiles(taskId, taskDir, allFiles);

export const setTaskAutocompletionWords = (taskId: string, taskDir: string, autocompletionWords: string[]) =>
  useTaskFilesStore.getState().setAutocompletionWords(taskId, taskDir, autocompletionWords);

export const setTaskUpdatedFiles = (taskId: string, taskDir: string, updatedFiles: UpdatedFile[]) =>
  useTaskFilesStore.getState().setUpdatedFiles(taskId, taskDir, updatedFiles);

export const updateTaskUpdatedFiles = (taskDir: string, updateFiles: (prev: UpdatedFile[]) => UpdatedFile[]) =>
  useTaskFilesStore.getState().updateUpdatedFiles(taskDir, updateFiles);

export const releaseTaskFiles = (taskId: string) => useTaskFilesStore.getState().releaseTaskFiles(taskId);

export const useTaskAllFiles = (taskDir: string | undefined) =>
  useTaskFilesStore(useShallow((state) => (taskDir ? state.allFilesMap.get(taskDir) : undefined) ?? EMPTY_ALL_FILES));

export const useTaskAllFilesByTaskId = (taskId: string | undefined) =>
  useTaskFilesStore(
    useShallow((state) => {
      const taskDir = taskId ? state.taskDirByTaskIdMap.get(taskId) : undefined;
      return (taskDir ? state.allFilesMap.get(taskDir) : undefined) ?? EMPTY_ALL_FILES;
    }),
  );

export const useTaskAutocompletionWords = (taskDir: string | undefined) =>
  useTaskFilesStore(useShallow((state) => (taskDir ? state.autocompletionWordsMap.get(taskDir) : undefined) ?? EMPTY_AUTOCOMPLETION_WORDS));

export const useTaskUpdatedFiles = (taskDir: string | undefined) =>
  useTaskFilesStore(useShallow((state) => (taskDir ? state.updatedFilesMap.get(taskDir) : undefined) ?? EMPTY_UPDATED_FILES));

const updatedFilesRequestMap = new Map<string, Promise<void>>();

export const fetchTaskUpdatedFiles = (api: ApplicationAPI, baseDir: string, taskId: string, taskDir: string, force = false): Promise<void> => {
  const existingRequest = updatedFilesRequestMap.get(taskDir);
  if (existingRequest) {
    return existingRequest;
  }
  if (!force && useTaskFilesStore.getState().updatedFilesMap.has(taskDir)) {
    return Promise.resolve();
  }

  const request = (async () => {
    try {
      const files = await api.getUpdatedFiles(baseDir, taskId);
      useTaskFilesStore.getState().setUpdatedFiles(taskId, taskDir, files);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch updated files:', error);
    } finally {
      updatedFilesRequestMap.delete(taskDir);
    }
  })();
  updatedFilesRequestMap.set(taskDir, request);
  return request;
};
