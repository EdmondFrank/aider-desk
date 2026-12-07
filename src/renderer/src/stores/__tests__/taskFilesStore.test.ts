import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationAPI } from '@common/api';
import { UpdatedFile } from '@common/types';

import { useTaskFilesStore, fetchTaskUpdatedFiles, releaseTaskFiles, setTaskUpdatedFiles, updateTaskUpdatedFiles } from '../taskFilesStore';

const updatedFiles: UpdatedFile[] = [
  { path: 'src/a.ts', additions: 1, deletions: 0 },
  { path: 'src/b.ts', additions: 0, deletions: 2 },
];

describe('taskFilesStore updated files', () => {
  beforeEach(() => {
    useTaskFilesStore.setState({
      allFilesMap: new Map(),
      autocompletionWordsMap: new Map(),
      updatedFilesMap: new Map(),
      usageMap: new Map(),
      taskDirByTaskIdMap: new Map(),
    });
  });

  it('shares updated files between tasks using the same task dir', () => {
    setTaskUpdatedFiles('task-1', '/dir', updatedFiles);
    setTaskUpdatedFiles('task-2', '/dir', updatedFiles);
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/dir')).toEqual(updatedFiles);

    releaseTaskFiles('task-1');
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/dir')).toEqual(updatedFiles);

    releaseTaskFiles('task-2');
    expect(useTaskFilesStore.getState().updatedFilesMap.has('/dir')).toBe(false);
  });

  it('applies optimistic updates via an updater', () => {
    setTaskUpdatedFiles('task-1', '/dir', updatedFiles);
    updateTaskUpdatedFiles('/dir', (prev) => prev.map((file) => (file.path === 'src/a.ts' ? { ...file, isUntracked: false } : file)));
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/dir')?.[0]).toEqual({ path: 'src/a.ts', additions: 1, deletions: 0, isUntracked: false });

    updateTaskUpdatedFiles('/missing', (prev) => prev);
    expect(useTaskFilesStore.getState().updatedFilesMap.has('/missing')).toBe(false);
  });

  it('evicts updated files when the task dir changes', () => {
    setTaskUpdatedFiles('task-1', '/worktree', updatedFiles);
    setTaskUpdatedFiles('task-1', '/base', updatedFiles);
    expect(useTaskFilesStore.getState().updatedFilesMap.has('/worktree')).toBe(false);
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/base')).toEqual(updatedFiles);
  });

  it('dedupes concurrent fetches and skips fetches when data is already loaded', async () => {
    const api = {
      getUpdatedFiles: vi.fn().mockResolvedValue(updatedFiles),
    } as unknown as ApplicationAPI;

    const first = fetchTaskUpdatedFiles(api, '/base', 'task-1', '/dir');
    const second = fetchTaskUpdatedFiles(api, '/base', 'task-2', '/dir');
    expect(api.getUpdatedFiles).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    await first;
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/dir')).toEqual(updatedFiles);

    await fetchTaskUpdatedFiles(api, '/base', 'task-1', '/dir');
    expect(api.getUpdatedFiles).toHaveBeenCalledTimes(1);

    await fetchTaskUpdatedFiles(api, '/base', 'task-1', '/dir', true);
    expect(api.getUpdatedFiles).toHaveBeenCalledTimes(2);
  });

  it('releases in-flight dedup so a failed fetch can be retried', async () => {
    const api = {
      getUpdatedFiles: vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(updatedFiles),
    } as unknown as ApplicationAPI;

    await fetchTaskUpdatedFiles(api, '/base', 'task-1', '/dir');
    await fetchTaskUpdatedFiles(api, '/base', 'task-1', '/dir');
    expect(api.getUpdatedFiles).toHaveBeenCalledTimes(2);
    expect(useTaskFilesStore.getState().updatedFilesMap.get('/dir')).toEqual(updatedFiles);
  });
});
