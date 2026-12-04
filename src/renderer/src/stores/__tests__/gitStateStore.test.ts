import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationAPI } from '@common/api';
import { BranchInfo, GitSyncCommits, TaskGitStatus } from '@common/types';

import {
  useGitStateStore,
  acquireGitState,
  acquireGitStatus,
  fetchTaskGitStatus,
  loadGitSyncCommits,
  releaseGitStatus,
  releaseGitSubscriber,
  releaseTaskGitState,
  updateGitMeta,
} from '../gitStateStore';

const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const branches: BranchInfo[] = [
  { name: 'main', isCurrent: true, hasWorktree: false, isRemote: false },
  { name: 'feature', isCurrent: false, hasWorktree: false, isRemote: false },
];

const syncCommits: GitSyncCommits = { outgoing: { count: 1, commits: ['hash1 feat: ahead 1'] }, incoming: { count: 0, commits: [] } };

const gitStatus: TaskGitStatus = {
  currentBranch: 'main',
  uncommittedFiles: { count: 0, files: [] },
  rebaseState: { inProgress: false, hasUnmergedPaths: false },
};

describe('gitStateStore', () => {
  beforeEach(() => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    useGitStateStore.setState({ gitStateMap: new Map(), gitStatusMap: new Map() });
  });

  describe('git state lifecycle', () => {
    it('loads branches and sync commits for the shared task dir and clears state when the last subscriber releases', async () => {
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi.fn().mockResolvedValue(syncCommits),
      } as unknown as ApplicationAPI;

      const subscriberId = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: false, isActive: true });
      await vi.waitFor(() => {
        expect(useGitStateStore.getState().gitStateMap.get('/dir')?.branches).toEqual(branches);
        expect(useGitStateStore.getState().gitStateMap.get('/dir')?.syncCommits).toEqual(syncCommits);
      });

      releaseGitSubscriber('/dir', subscriberId);
      expect(useGitStateStore.getState().gitStateMap.has('/dir')).toBe(false);
    });

    it('keeps shared state when one of several subscribers releases', async () => {
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi.fn().mockResolvedValue(syncCommits),
      } as unknown as ApplicationAPI;

      const first = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: false, isActive: true });
      const second = acquireGitState(api, '/base', 'task-2', '/dir', { hasWorktree: false, isActive: false });
      await vi.waitFor(() => expect(api.listGitBranches).toHaveBeenCalledTimes(1));

      releaseGitSubscriber('/dir', first);
      expect(useGitStateStore.getState().gitStateMap.get('/dir')?.branches).toEqual(branches);

      releaseGitSubscriber('/dir', second);
      expect(useGitStateStore.getState().gitStateMap.has('/dir')).toBe(false);
    });

    it('re-elects the api task when the owning subscriber releases', async () => {
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi.fn().mockResolvedValue(syncCommits),
      } as unknown as ApplicationAPI;

      const first = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: false, isActive: true });
      const second = acquireGitState(api, '/base', 'task-2', '/dir', { hasWorktree: false, isActive: false });
      await vi.waitFor(() => expect(api.listGitBranches).toHaveBeenCalledTimes(1));

      releaseGitSubscriber('/dir', first);
      await loadGitSyncCommits('/dir');
      expect(api.getSyncCommits).toHaveBeenLastCalledWith('/base', 'task-2', undefined);
      releaseGitSubscriber('/dir', second);
    });
  });

  describe('meta invalidation', () => {
    it('ignores an in-flight comparison response after the worktree base changes', async () => {
      let resolveOld: (value: GitSyncCommits) => void = () => {};
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi
          .fn()
          .mockImplementationOnce(
            () =>
              new Promise<GitSyncCommits>((resolve) => {
                resolveOld = resolve;
              }),
          )
          .mockResolvedValueOnce(syncCommits),
      } as unknown as ApplicationAPI;

      const subscriberId = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: true, worktreeBaseBranch: 'main', isActive: true });
      await vi.waitFor(() => expect(api.getSyncCommits).toHaveBeenLastCalledWith('/base', 'task-1', 'main'));

      updateGitMeta('/dir', { hasWorktree: true, worktreeBaseBranch: 'other' });
      await vi.waitFor(() => expect(api.getSyncCommits).toHaveBeenLastCalledWith('/base', 'task-1', 'other'));
      await vi.waitFor(() => expect(useGitStateStore.getState().gitStateMap.get('/dir')?.syncCommits).toEqual(syncCommits));

      resolveOld({ outgoing: { count: 99, commits: ['obsolete commit'] }, incoming: { count: 99, commits: [] } });
      await flush();
      expect(useGitStateStore.getState().gitStateMap.get('/dir')?.syncCommits).toEqual(syncCommits);
      releaseGitSubscriber('/dir', subscriberId);
    });

    it('reloads branches and sync data when the current branch changes even if the data is fresh', async () => {
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi.fn().mockResolvedValue(syncCommits),
      } as unknown as ApplicationAPI;

      const subscriberId = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: false, isActive: true });
      await vi.waitFor(() => expect(api.getSyncCommits).toHaveBeenCalledTimes(1));

      updateGitMeta('/dir', { hasWorktree: false, currentBranch: 'main' });
      await vi.waitFor(() => expect(api.listGitBranches).toHaveBeenCalledTimes(2));
      expect(api.getSyncCommits).toHaveBeenCalledTimes(2);
      releaseGitSubscriber('/dir', subscriberId);
    });
  });

  describe('task git status', () => {
    it('shares a single status fetch between subscribers and clears state on last release', async () => {
      const api = {
        getTaskGitStatus: vi.fn().mockResolvedValue(gitStatus),
      } as unknown as ApplicationAPI;

      const first = acquireGitStatus('task-1', '/dir');
      const request = fetchTaskGitStatus(api, '/base', 'task-1', '/dir');
      const second = acquireGitStatus('task-1', '/dir');
      const dedupedRequest = fetchTaskGitStatus(api, '/base', 'task-1', '/dir');

      expect(api.getTaskGitStatus).toHaveBeenCalledTimes(1);
      expect(dedupedRequest).toBe(request);
      await request;
      expect(useGitStateStore.getState().gitStatusMap.get('/dir')).toEqual(gitStatus);

      releaseGitStatus('/dir', first);
      expect(useGitStateStore.getState().gitStatusMap.get('/dir')).toEqual(gitStatus);

      releaseGitStatus('/dir', second);
      expect(useGitStateStore.getState().gitStatusMap.has('/dir')).toBe(false);
    });
  });

  describe('releaseTaskGitState', () => {
    it('releases both git state and status subscribers for the task', async () => {
      const api = {
        listGitBranches: vi.fn().mockResolvedValue(branches),
        listBranches: vi.fn().mockResolvedValue(branches),
        getSyncCommits: vi.fn().mockResolvedValue(syncCommits),
        getTaskGitStatus: vi.fn().mockResolvedValue(gitStatus),
      } as unknown as ApplicationAPI;

      const subscriberId = acquireGitState(api, '/base', 'task-1', '/dir', { hasWorktree: false, isActive: true });
      const statusSubscriberId = acquireGitStatus('task-1', '/dir');
      await fetchTaskGitStatus(api, '/base', 'task-1', '/dir');
      await vi.waitFor(() => expect(useGitStateStore.getState().gitStateMap.has('/dir')).toBe(true));

      releaseTaskGitState('task-1');
      expect(useGitStateStore.getState().gitStateMap.has('/dir')).toBe(false);
      expect(useGitStateStore.getState().gitStatusMap.has('/dir')).toBe(false);

      // releasing again is a no-op
      releaseGitSubscriber('/dir', subscriberId);
      releaseGitStatus('/dir', statusSubscriberId);
    });
  });
});
