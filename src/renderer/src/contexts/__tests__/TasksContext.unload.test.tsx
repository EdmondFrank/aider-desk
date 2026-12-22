import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BranchInfo, DefaultTaskState, TaskData, TaskGitStatus } from '@common/types';

import { TasksProvider } from '../TasksContext';

import { createMockApi } from '@/__tests__/mocks/api';
import { useApi } from '@/contexts/ApiContext';
import { cleanupProcessingResponseMessage } from '@/hooks/useTaskResponseHandlers';
import { setTaskGitStatus, useGitStateStore } from '@/stores/gitStateStore';
import { clearProjectTasks, setProjectTasks } from '@/stores/projectStore';
import { updateTaskState, useTaskStore } from '@/stores/taskStore';
import { getTaskDir } from '@/utils/task-utils';

vi.mock('@/contexts/ApiContext', () => ({ useApi: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: () => 'Thinking...' }) }));

const baseDir = '/project';
const branches: BranchInfo[] = [{ name: 'main', isCurrent: true, hasWorktree: false, isRemote: false }];
const gitStatus: TaskGitStatus = {
  currentBranch: 'main',
  uncommittedFiles: { count: 0, files: [] },
  rebaseState: { inProgress: false, hasUnmergedPaths: false },
};

const createTask = (id: string, taskBaseDir: string): TaskData => ({
  id,
  baseDir: taskBaseDir,
  name: id,
  state: DefaultTaskState.ReadyForReview,
  mainModel: '',
  aiderTotalCost: 0,
  agentTotalCost: 0,
});

const idleDate = () => new Date(Date.now() - 31 * 60 * 1000);

const mountProvider = (tasks: TaskData[]) =>
  render(
    <TasksProvider baseDir={baseDir} tasks={tasks} activeTaskId={null}>
      <div />
    </TasksProvider>,
  );

describe('TasksProvider inactivity unload', () => {
  const api = createMockApi();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    vi.mocked(useApi).mockReturnValue(api);
    useTaskStore.setState({ taskStateMap: new Map(), taskMessagesMap: new Map() });
    useGitStateStore.setState({ gitStateMap: new Map(), gitStatusMap: new Map() });
    clearProjectTasks(baseDir);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    clearProjectTasks(baseDir);
    cleanupProcessingResponseMessage('task-1');
    cleanupProcessingResponseMessage('foreign-task');
  });

  const runInactivityCheck = () => act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));

  it('unloads an idle task but keeps its git state in the shared store', async () => {
    const task = createTask('task-1', baseDir);
    setProjectTasks(baseDir, [task]);
    updateTaskState(task.id, { loaded: true, lastActiveAt: idleDate() });
    const taskDir = getTaskDir(task);
    useGitStateStore.getState().writeGitState(taskDir, { branches });
    setTaskGitStatus(taskDir, gitStatus);

    mountProvider([task]);
    await runInactivityCheck();

    expect(useTaskStore.getState().taskStateMap.get(task.id)?.loaded).toBe(false);
    expect(useGitStateStore.getState().gitStateMap.get(taskDir)?.branches).toEqual(branches);
    expect(useGitStateStore.getState().gitStatusMap.get(taskDir)).toEqual(gitStatus);
  });

  it('does not unload tasks belonging to another open project', async () => {
    const localTask = createTask('task-1', baseDir);
    const foreignTask = createTask('foreign-task', '/other-project');
    setProjectTasks(baseDir, [localTask]);
    updateTaskState(localTask.id, { loaded: true, lastActiveAt: idleDate() });
    updateTaskState(foreignTask.id, { loaded: true, lastActiveAt: idleDate() });

    mountProvider([localTask, foreignTask]);
    await runInactivityCheck();

    expect(useTaskStore.getState().taskStateMap.get(localTask.id)?.loaded).toBe(false);
    expect(useTaskStore.getState().taskStateMap.get(foreignTask.id)?.loaded).toBe(true);
  });
});
