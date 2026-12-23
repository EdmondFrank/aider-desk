import { mkdtemp, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectManager } from '../project-manager';

import type { Project } from '../project';

import { Task } from '@/task';
import { AIDER_DESK_TASKS_DIR } from '@/constants';

vi.mock('@/logger');
vi.mock('@/file-watcher-manager', () => ({ FileWatcherManager: vi.fn() }));
vi.mock('@/custom-commands', () => ({
  CustomCommandManager: vi.fn(
    class {
      start = vi.fn();
    },
  ),
}));
vi.mock('@/project/migrations', () => ({ migrateSessionsToTasks: vi.fn() }));
vi.mock('@/task', () => ({
  INTERNAL_TASK_ID: 'internal',
  Task: vi.fn(
    class {
      task: { id: string };
      durabilityManager = { clear: vi.fn() };
      constructor(
        private project: Project,
        public taskId: string,
      ) {
        this.task = { id: taskId };
      }
      waitForTaskDataLoad = async () => mkdir(join(this.project.baseDir, AIDER_DESK_TASKS_DIR, this.taskId), { recursive: true });
      resetContext = vi.fn();
    },
  ),
}));

describe('ProjectManager project availability', () => {
  let directory: string;
  let manager: ProjectManager;
  const watchProject = vi.fn(async (baseDir: string) => mkdir(join(baseDir, '.aider-desk', 'prompts'), { recursive: true }));

  beforeEach(async () => {
    vi.clearAllMocks();
    directory = await mkdtemp(join(tmpdir(), 'aiderdesk-project-manager-'));
    manager = Object.assign(Object.create(ProjectManager.prototype), {
      projects: [],
      promptsManager: { watchProject },
      agentProfileManager: { initializeForProject: vi.fn() },
      mcpConfigManager: { initializeForProject: vi.fn() },
      extensionManager: { reloadProjectExtensions: vi.fn(), dispatchEvent: vi.fn().mockResolvedValue({}) },
      eventManager: { sendInputHistoryUpdated: vi.fn(), sendProjectStarted: vi.fn() },
      dataManager: { cleanupAgentExecutions: vi.fn() },
    });
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('does not construct or recreate a moved project during startup or lazy access and can retry', async () => {
    const original = join(directory, 'original');
    const moved = join(directory, 'moved');
    await mkdir(original);
    await rename(original, moved);

    await expect(manager.startProject(original)).resolves.toBe(false);
    expect(() => manager.getProject(original)).toThrow();
    expect(Task).not.toHaveBeenCalled();
    expect(watchProject).not.toHaveBeenCalled();
    expect(manager.getOpenProject(original)).toBeUndefined();
    await expect(stat(original)).rejects.toMatchObject({ code: 'ENOENT' });

    await rename(moved, original);
    await expect(manager.startProject(original)).resolves.toBe(true);
    expect(watchProject).toHaveBeenCalledExactlyOnceWith(original);
    expect((await stat(join(original, AIDER_DESK_TASKS_DIR, 'internal'))).isDirectory()).toBe(true);
  });

  it('skips non-directories without preventing other projects from starting', async () => {
    const file = join(directory, 'file');
    await writeFile(file, '');
    await expect(Promise.all([manager.startProject(file), manager.startProject(directory)])).resolves.toEqual([false, true]);
    expect(() => manager.getProject(file)).toThrow();
    expect(watchProject).toHaveBeenCalledExactlyOnceWith(directory);
  });

  it('retries failed initialization instead of treating a cached project as started', async () => {
    watchProject.mockRejectedValueOnce(new Error('Cannot start watcher'));
    await expect(manager.startProject(directory)).rejects.toThrow('Cannot start watcher');
    expect(manager.getOpenProject(directory)?.isStarted()).toBe(false);
    await expect(manager.startProject(directory)).resolves.toBe(true);
    expect(watchProject).toHaveBeenCalledTimes(2);
    expect(manager.getOpenProject(directory)?.isStarted()).toBe(true);
  });

  it('does not recreate a running project moved before task creation, duplication or forking', async () => {
    const original = join(directory, 'original');
    await mkdir(original);
    await manager.startProject(original);
    const project = manager.getProject(original);
    await rename(original, join(directory, 'moved'));

    await expect(project.createNewTask()).rejects.toThrow('Project directory unavailable');
    await expect(project.duplicateTask('internal')).rejects.toThrow('Project directory unavailable');
    await expect(project.forkTask('internal', 'message')).rejects.toThrow('Project directory unavailable');
    await expect(project.forkTaskFromCheckpoint('internal', 'checkpoint')).rejects.toThrow('Project directory unavailable');
    expect(Task).toHaveBeenCalledOnce();
    await expect(stat(original)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
