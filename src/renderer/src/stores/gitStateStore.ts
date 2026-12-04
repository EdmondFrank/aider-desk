import { useShallow } from 'zustand/react/shallow';
import { createWithEqualityFn } from 'zustand/traditional';
import { shallow } from 'zustand/vanilla/shallow';
import { devtools } from 'zustand/middleware';
import { ApplicationAPI } from '@common/api';
import { BranchInfo, GitSyncCommits, TaskGitStatus } from '@common/types';

import { showErrorNotification } from '@/utils/notifications';

interface GitStateEntry {
  branches: BranchInfo[];
  syncCommits: GitSyncCommits;
  mainBranchName: string | null;
  loading: boolean;
  syncLoading: boolean;
}

interface GitStateStore {
  gitStateMap: Map<string, GitStateEntry>;
  gitStatusMap: Map<string, TaskGitStatus | null>;

  writeGitState: (taskDir: string, patch: Partial<GitStateEntry>) => void;
  clearGitState: (taskDir: string) => void;
  setGitStatus: (taskDir: string, status: TaskGitStatus | null) => void;
  clearGitStatus: (taskDir: string) => void;
}

const GIT_STATE_REFRESH_INTERVAL_MS = 30_000;

const EMPTY_GIT_STATE_ENTRY: GitStateEntry = {
  branches: [],
  syncCommits: { outgoing: { count: 0, commits: [] }, incoming: { count: 0, commits: [] } },
  mainBranchName: null,
  loading: false,
  syncLoading: false,
};

const EMPTY_BRANCHES: BranchInfo[] = [];
const EMPTY_SYNC_COMMITS: GitSyncCommits = { outgoing: { count: 0, commits: [] }, incoming: { count: 0, commits: [] } };

const DEVTOOLS_OPTIONS = {
  name: 'GitStateStore',
  enabled: import.meta.env.DEV,
  serialize: {
    options: {
      map: true,
      set: true,
    },
  },
};

export const useGitStateStore = createWithEqualityFn<GitStateStore>()(
  devtools(
    (set) => ({
      gitStateMap: new Map(),
      gitStatusMap: new Map(),

      writeGitState: (taskDir, patch) =>
        set((state) => {
          const newMap = new Map(state.gitStateMap);
          newMap.set(taskDir, { ...EMPTY_GIT_STATE_ENTRY, ...state.gitStateMap.get(taskDir), ...patch });
          return { gitStateMap: newMap };
        }),

      clearGitState: (taskDir) =>
        set((state) => {
          if (!state.gitStateMap.has(taskDir)) {
            return state;
          }
          const newMap = new Map(state.gitStateMap);
          newMap.delete(taskDir);
          return { gitStateMap: newMap };
        }),

      setGitStatus: (taskDir, status) =>
        set((state) => {
          const newMap = new Map(state.gitStatusMap);
          newMap.set(taskDir, status);
          return { gitStatusMap: newMap };
        }),

      clearGitStatus: (taskDir) =>
        set((state) => {
          if (!state.gitStatusMap.has(taskDir)) {
            return state;
          }
          const newMap = new Map(state.gitStatusMap);
          newMap.delete(taskDir);
          return { gitStatusMap: newMap };
        }),
    }),
    DEVTOOLS_OPTIONS,
  ),
  shallow,
);

interface GitMeta {
  api: ApplicationAPI;
  baseDir: string;
  apiTaskId: string;
  hasWorktree: boolean;
  worktreeBaseBranch?: string;
  currentBranch?: string;
  valid: boolean;
  epoch: number;
  branchesLoaded: boolean;
  mainBranchLoaded: boolean;
  lastSyncAt: number | null;
  branchesRequest: Promise<void> | null;
  mainBranchRequest: Promise<void> | null;
  syncRequest: Promise<void> | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  generation: number;
  pollingStarted: boolean;
  stopPolling: (() => void) | null;
}

interface GitSubscriber {
  taskId: string;
  active: boolean;
}

// Non-reactive bookkeeping: subscribers and in-flight request/polling machinery per task dir
const gitSubscribersMap = new Map<string, Map<number, GitSubscriber>>();
const statusSubscribersMap = new Map<string, Map<number, string>>();
const taskDirByTaskIdMap = new Map<string, string>();
const metaMap = new Map<string, GitMeta>();
const statusRequestMap = new Map<string, Promise<void>>();
let subscriberCounter = 0;

const getMeta = (taskDir: string) => metaMap.get(taskDir);

const electApiTaskId = (taskDir: string): string | undefined => {
  const subs = gitSubscribersMap.get(taskDir);
  if (!subs || subs.size === 0) {
    return undefined;
  }
  const first = subs.values().next().value;
  return first?.taskId;
};

const writeGitState = (taskDir: string, patch: Partial<GitStateEntry>) => useGitStateStore.getState().writeGitState(taskDir, patch);

const startPolling = (taskDir: string) => {
  const meta = getMeta(taskDir);
  if (!meta || meta.pollingStarted) {
    return;
  }
  meta.pollingStarted = true;

  const pause = () => {
    meta.generation += 1;
    if (meta.timer) {
      clearTimeout(meta.timer);
      meta.timer = undefined;
    }
  };
  const resume = () => {
    pause();
    if (document.visibilityState !== 'visible' || !document.hasFocus()) {
      return;
    }

    if (!meta.branchesLoaded) {
      void loadGitBranches(taskDir);
    }
    if (meta.hasWorktree && !meta.mainBranchLoaded) {
      void loadGitMainBranch(taskDir);
    }

    const currentGeneration = meta.generation;
    const poll = async () => {
      if (currentGeneration !== meta.generation || document.visibilityState !== 'visible' || !document.hasFocus()) {
        return;
      }
      await loadGitSyncCommits(taskDir, false);
      if (currentGeneration !== meta.generation) {
        return;
      }
      const age = meta.lastSyncAt === null ? 0 : Date.now() - meta.lastSyncAt;
      meta.timer = setTimeout(poll, Math.max(1, GIT_STATE_REFRESH_INTERVAL_MS - age));
    };
    void poll();
  };
  const handleVisibilityChange = () => {
    resume();
  };

  meta.stopPolling = () => {
    window.removeEventListener('focus', resume);
    window.removeEventListener('blur', pause);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    pause();
    meta.pollingStarted = false;
  };

  window.addEventListener('focus', resume);
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  resume();
};

const stopPolling = (taskDir: string) => {
  metaMap.get(taskDir)?.stopPolling?.();
};

const hasActiveSubscriber = (taskDir: string) => {
  const subs = gitSubscribersMap.get(taskDir);
  if (!subs) {
    return false;
  }
  for (const sub of subs.values()) {
    if (sub.active) {
      return true;
    }
  }
  return false;
};

const isCurrentMeta = (taskDir: string, meta: GitMeta, epoch: number) => metaMap.get(taskDir) === meta && meta.valid && meta.epoch === epoch;

export const loadGitBranches = (taskDir: string, force = false): Promise<void> => {
  const meta = getMeta(taskDir);
  if (!meta) {
    return Promise.resolve();
  }
  if (meta.branchesRequest) {
    return force
      ? meta.branchesRequest.then(() => {
          if (metaMap.get(taskDir) === meta && meta.valid) {
            return loadGitBranches(taskDir);
          }
          return undefined;
        })
      : meta.branchesRequest;
  }

  const epoch = meta.epoch;
  writeGitState(taskDir, { loading: true });
  meta.branchesRequest = (async () => {
    try {
      const list = await meta.api.listGitBranches(meta.baseDir, meta.apiTaskId, true);
      if (isCurrentMeta(taskDir, meta, epoch)) {
        writeGitState(taskDir, { branches: list, loading: false });
        meta.branchesLoaded = true;
      }
    } catch (error) {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        showErrorNotification(error instanceof Error ? error.message : String(error));
        writeGitState(taskDir, { branches: [], loading: false });
      }
    } finally {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        meta.branchesRequest = null;
        writeGitState(taskDir, { loading: false });
      }
    }
  })();
  return meta.branchesRequest;
};

export const loadGitMainBranch = (taskDir: string): Promise<void> => {
  const meta = getMeta(taskDir);
  if (!meta) {
    return Promise.resolve();
  }
  if (!meta.hasWorktree) {
    return Promise.resolve();
  }
  if (meta.mainBranchRequest) {
    return meta.mainBranchRequest;
  }

  const epoch = meta.epoch;
  meta.mainBranchRequest = (async () => {
    try {
      const list = await meta.api.listBranches(meta.baseDir);
      if (isCurrentMeta(taskDir, meta, epoch)) {
        writeGitState(taskDir, { mainBranchName: list.find((b) => b.isCurrent)?.name || null });
        meta.mainBranchLoaded = true;
      }
    } catch {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        writeGitState(taskDir, { mainBranchName: null });
      }
    } finally {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        meta.mainBranchRequest = null;
      }
    }
  })();
  return meta.mainBranchRequest;
};

export const loadGitSyncCommits = (taskDir: string, force = true): Promise<void> => {
  const meta = getMeta(taskDir);
  if (!meta) {
    return Promise.resolve();
  }
  if (meta.syncRequest) {
    return force
      ? meta.syncRequest.then(() => {
          if (metaMap.get(taskDir) === meta && meta.valid) {
            return loadGitSyncCommits(taskDir);
          }
          return undefined;
        })
      : meta.syncRequest;
  }
  if (!force && meta.lastSyncAt !== null && Date.now() - meta.lastSyncAt < GIT_STATE_REFRESH_INTERVAL_MS) {
    return Promise.resolve();
  }

  const epoch = meta.epoch;
  writeGitState(taskDir, { syncLoading: true });
  meta.syncRequest = (async () => {
    try {
      const result = await meta.api.getSyncCommits(meta.baseDir, meta.apiTaskId, meta.worktreeBaseBranch);
      if (isCurrentMeta(taskDir, meta, epoch)) {
        writeGitState(taskDir, { syncCommits: result });
        meta.lastSyncAt = Date.now();
      }
    } catch {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        writeGitState(taskDir, { syncCommits: { outgoing: { count: 0, commits: [] }, incoming: { count: 0, commits: [] } } });
      }
    } finally {
      if (isCurrentMeta(taskDir, meta, epoch)) {
        meta.syncRequest = null;
        writeGitState(taskDir, { syncLoading: false });
      }
    }
  })();
  return meta.syncRequest;
};

export const invalidateGitState = (taskDir: string) => {
  const meta = getMeta(taskDir);
  if (!meta) {
    return;
  }
  meta.branchesLoaded = false;
  meta.mainBranchLoaded = false;
  meta.lastSyncAt = null;
};

export const resetGitSyncAge = (taskDir: string) => {
  const meta = getMeta(taskDir);
  if (meta) {
    meta.lastSyncAt = null;
  }
};

export const acquireGitState = (
  api: ApplicationAPI,
  baseDir: string,
  taskId: string,
  taskDir: string,
  options: { hasWorktree: boolean; worktreeBaseBranch?: string; currentBranch?: string; isActive?: boolean },
): number => {
  taskDirByTaskIdMap.set(taskId, taskDir);

  const subscriberId = ++subscriberCounter;
  const subs = gitSubscribersMap.get(taskDir) ?? new Map<number, GitSubscriber>();
  subs.set(subscriberId, { taskId, active: Boolean(options.isActive) });
  gitSubscribersMap.set(taskDir, subs);

  const existingMeta = metaMap.get(taskDir);
  if (existingMeta) {
    existingMeta.hasWorktree = options.hasWorktree;
    existingMeta.worktreeBaseBranch = options.worktreeBaseBranch;
    existingMeta.currentBranch = options.currentBranch;
    existingMeta.valid = true;
  } else {
    metaMap.set(taskDir, {
      api,
      baseDir,
      apiTaskId: taskId,
      hasWorktree: options.hasWorktree,
      worktreeBaseBranch: options.worktreeBaseBranch,
      currentBranch: options.currentBranch,
      valid: true,
      epoch: 0,
      branchesLoaded: false,
      mainBranchLoaded: false,
      lastSyncAt: null,
      branchesRequest: null,
      mainBranchRequest: null,
      syncRequest: null,
      timer: undefined,
      generation: 0,
      pollingStarted: false,
      stopPolling: null,
    });
  }

  const apiTaskId = electApiTaskId(taskDir);
  if (apiTaskId) {
    const meta = getMeta(taskDir);
    if (meta) {
      meta.apiTaskId = apiTaskId;
    }
  }

  if (options.isActive) {
    startPolling(taskDir);
  }

  return subscriberId;
};

export const setGitSubscriberActive = (subscriberId: number, taskDir: string, active: boolean) => {
  const subs = gitSubscribersMap.get(taskDir);
  const sub = subs?.get(subscriberId);
  if (!sub) {
    return;
  }
  sub.active = active;
  if (active) {
    startPolling(taskDir);
  } else if (!hasActiveSubscriber(taskDir)) {
    stopPolling(taskDir);
  }
};

export const updateGitMeta = (taskDir: string, meta: { hasWorktree: boolean; worktreeBaseBranch?: string; currentBranch?: string }) => {
  const existingMeta = getMeta(taskDir);
  if (!existingMeta) {
    return;
  }
  const invalidated =
    existingMeta.hasWorktree !== meta.hasWorktree ||
    existingMeta.worktreeBaseBranch !== meta.worktreeBaseBranch ||
    existingMeta.currentBranch !== meta.currentBranch;
  existingMeta.hasWorktree = meta.hasWorktree;
  existingMeta.worktreeBaseBranch = meta.worktreeBaseBranch;
  existingMeta.currentBranch = meta.currentBranch;

  if (invalidated) {
    // A branch/comparison change invalidates in-flight requests and cached freshness, mirroring a fresh load
    existingMeta.epoch += 1;
    existingMeta.branchesLoaded = false;
    existingMeta.mainBranchLoaded = false;
    existingMeta.lastSyncAt = null;
    existingMeta.branchesRequest = null;
    existingMeta.mainBranchRequest = null;
    existingMeta.syncRequest = null;
  }

  if (hasActiveSubscriber(taskDir) && document.visibilityState === 'visible' && document.hasFocus()) {
    if (invalidated) {
      void loadGitBranches(taskDir);
      void loadGitSyncCommits(taskDir);
    }
    if (meta.hasWorktree && !existingMeta.mainBranchLoaded) {
      void loadGitMainBranch(taskDir);
    }
  }
};

export const releaseGitSubscriber = (taskDir: string, subscriberId: number) => {
  const subs = gitSubscribersMap.get(taskDir);
  if (!subs) {
    return;
  }
  subs.delete(subscriberId);
  if (subs.size === 0) {
    gitSubscribersMap.delete(taskDir);
    stopPolling(taskDir);
    const meta = metaMap.get(taskDir);
    if (meta) {
      meta.valid = false;
      meta.generation += 1;
    }
    metaMap.delete(taskDir);
    useGitStateStore.getState().clearGitState(taskDir);
  } else {
    const apiTaskId = electApiTaskId(taskDir);
    const meta = getMeta(taskDir);
    if (apiTaskId && meta) {
      meta.apiTaskId = apiTaskId;
    }
  }
};

export const releaseTaskGitState = (taskId: string) => {
  const taskDir = taskDirByTaskIdMap.get(taskId);
  if (!taskDir) {
    return;
  }
  taskDirByTaskIdMap.delete(taskId);

  const gitSubs = gitSubscribersMap.get(taskDir);
  if (gitSubs) {
    for (const [subId, sub] of [...gitSubs]) {
      if (sub.taskId === taskId) {
        releaseGitSubscriber(taskDir, subId);
      }
    }
  }

  const statusSubs = statusSubscribersMap.get(taskDir);
  if (statusSubs) {
    for (const [subId, subTaskId] of [...statusSubs]) {
      if (subTaskId === taskId) {
        releaseGitStatus(taskDir, subId);
      }
    }
  }
};

export const acquireGitStatus = (taskId: string, taskDir: string): number => {
  taskDirByTaskIdMap.set(taskId, taskDir);
  const subs = statusSubscribersMap.get(taskDir) ?? new Map<number, string>();
  const subscriberId = ++subscriberCounter;
  subs.set(subscriberId, taskId);
  statusSubscribersMap.set(taskDir, subs);
  return subscriberId;
};

export const releaseGitStatus = (taskDir: string, subscriberId: number) => {
  const subs = statusSubscribersMap.get(taskDir);
  if (!subs) {
    return;
  }
  subs.delete(subscriberId);
  if (subs.size === 0) {
    statusSubscribersMap.delete(taskDir);
    useGitStateStore.getState().clearGitStatus(taskDir);
  }
};

export const fetchTaskGitStatus = (api: ApplicationAPI, baseDir: string, taskId: string, taskDir: string): Promise<void> => {
  const existingRequest = statusRequestMap.get(taskDir);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    try {
      const status = await api.getTaskGitStatus(baseDir, taskId);
      useGitStateStore.getState().setGitStatus(taskDir, status);
    } catch {
      useGitStateStore.getState().setGitStatus(taskDir, null);
    } finally {
      statusRequestMap.delete(taskDir);
    }
  })();
  statusRequestMap.set(taskDir, request);
  return request;
};

export const useGitBranches = (taskDir: string) => useGitStateStore(useShallow((state) => state.gitStateMap.get(taskDir)?.branches ?? EMPTY_BRANCHES));

export const useGitSyncCommits = (taskDir: string) =>
  useGitStateStore(useShallow((state) => state.gitStateMap.get(taskDir)?.syncCommits ?? EMPTY_SYNC_COMMITS));

export const useGitMainBranchName = (taskDir: string) => useGitStateStore((state) => state.gitStateMap.get(taskDir)?.mainBranchName ?? null);

export const useGitLoadingState = (taskDir: string) =>
  useGitStateStore(
    useShallow((state) => {
      const entry = state.gitStateMap.get(taskDir);
      return { loading: entry?.loading ?? false, syncLoading: entry?.syncLoading ?? false };
    }),
  );

export const useGitStatus = (taskDir: string) => useGitStateStore((state) => state.gitStatusMap.get(taskDir) ?? null);

export const setTaskGitStatus = (taskDir: string, status: TaskGitStatus | null) => useGitStateStore.getState().setGitStatus(taskDir, status);
