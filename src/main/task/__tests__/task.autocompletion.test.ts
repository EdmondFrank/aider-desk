import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue('{}'),
    stat: vi.fn().mockRejectedValue(new Error('File not found')),
    readdir: vi.fn().mockResolvedValue([]),
    rm: vi.fn().mockResolvedValue(undefined),
  },
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue('{}'),
  stat: vi.fn().mockRejectedValue(new Error('File not found')),
  readdir: vi.fn().mockResolvedValue([]),
  rm: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/utils', () => ({
  fileExists: vi.fn().mockResolvedValue(false),
  isDirectory: vi.fn().mockResolvedValue(false),
  filterIgnoredFiles: vi.fn().mockResolvedValue([]),
  isFileIgnored: vi.fn().mockResolvedValue(false),
  withLock: vi.fn((_lock: unknown, fn: () => Promise<void>) => fn()),
  execWithShellPath: vi.fn(),
  getEnvironmentVariablesForAider: vi.fn().mockReturnValue({}),
}));

vi.mock('@/utils/file-system', () => ({
  getAllFiles: vi.fn().mockResolvedValue(['src/in-project.ts']),
  isValidProjectFile: vi.fn().mockReturnValue(true),
}));

vi.mock('@/constants', () => ({
  PROBE_BINARY_PATH: '/probe',
  AIDER_DESK_TASKS_DIR: '.aider-desk/tasks',
  AIDER_DESK_DIR: '.aider-desk',
  AIDER_DESK_TODOS_FILE: 'todos.json',
  AIDER_DESK_RULES_DIR: 'rules',
  AIDER_DESK_PROJECT_RULES_DIR: '.aider-desk/rules',
  AIDER_DESK_GLOBAL_RULES_DIR: '/home/.aider-desk/rules',
  AIDER_DESK_COMMANDS_DIR: '.aider-desk/commands',
  AIDER_DESK_PROMPTS_DIR: '.aider-desk/prompts',
  AIDER_DESK_BUILTIN_PROMPTS_DIR: '/resources/prompts',
  AIDER_DESK_GLOBAL_PROMPTS_DIR: '/home/.aider-desk/prompts',
  AIDER_DESK_AGENTS_DIR: '.aider-desk/agents',
  AIDER_DESK_TMP_DIR: '.aider-desk/tmp',
  AIDER_DESK_WATCH_FILES_LOCK: '.aider-desk/watch-files.lock',
  WORKTREE_BRANCH_PREFIX: 'aider-desk/task/',
  AIDER_DESK_MEMORY_FILE: '/data/memory.db',
  LOGS_DIR: '/logs',
}));

vi.mock('@/agent', () => ({
  Agent: class {
    run = vi.fn();
    dispose = vi.fn();
  },
  McpManager: class {},
  AgentProfileManager: class {},
}));

vi.mock('@/task/aider-manager', () => ({
  AiderManager: class {
    start = vi.fn();
    stop = vi.fn();
    dispose = vi.fn();
    sendUpdateAiderModels = vi.fn();
  },
}));

vi.mock('@/prompts', () => ({
  PromptsManager: class {},
}));

vi.mock('@/data-manager', () => ({
  DataManager: class {},
}));

vi.mock('@/telemetry', () => ({
  TelemetryManager: class {},
}));

vi.mock('@/models', () => ({
  ModelManager: class {},
}));

vi.mock('@/events', () => ({
  EventManager: class {
    sendTaskUpdated = vi.fn();
    sendTaskCreated = vi.fn();
    sendTaskDeleted = vi.fn();
    sendTaskInitialized = vi.fn();
    sendContextFilesUpdated = vi.fn();
    sendContextInfoUpdated = vi.fn();
    sendUpdateAutocompletion = vi.fn();
  },
}));

vi.mock('@/memory/memory-manager', () => ({
  MemoryManager: class {},
}));

vi.mock('@/git', () => ({
  GitManager: class {},
}));

vi.mock('@/custom-commands', () => ({
  CustomCommandManager: class {},
}));

vi.mock('@/skills/skill-manager', () => ({
  SkillManager: class {
    getSkills = vi.fn().mockResolvedValue([]);
  },
}));

vi.mock('@/store', () => ({
  Store: class {},
}));

vi.mock('uuid', () => ({
  v4: vi.fn(() => 'test-uuid'),
}));

import { Task } from '../task';

describe('Task - autocompletion data', () => {
  const baseDir = '/test/project';
  const taskId = 'test-task-id';

  const OUTSIDE_FILE = '/outside/project/file.ts';
  const IN_PROJECT_FILE = 'src/in-project.ts';

  const createTask = () => {
    const mockProject = {
      baseDir,
      getProjectSettings: vi.fn(() => ({
        mainModel: 'default-model',
        agentProfileId: 'default-profile',
        modelEditFormats: {},
        currentMode: 'agent',
        autonomyModeLocked: false,
      })),
      isWorktreeSharedWithOtherTasks: vi.fn(() => false),
    };

    const mockStore = {
      getSettings: vi.fn(() => ({
        language: 'en',
        renderMarkdown: true,
        aider: { autoCommits: true, cachingEnabled: true, watchFiles: true },
        promptBehavior: { requireCommandConfirmation: {} },
      })),
      getProjectSettings: vi.fn(() => ({ currentMode: 'agent' })),
    };

    const mockEventManager = {
      sendTaskUpdated: vi.fn(),
      sendTaskCreated: vi.fn(),
      sendTaskDeleted: vi.fn(),
      sendTaskInitialized: vi.fn(),
      sendContextFilesUpdated: vi.fn(),
      sendContextInfoUpdated: vi.fn(),
      sendUpdateAutocompletion: vi.fn(),
      sendSkillsUpdated: vi.fn(),
    };

    const task = new Task(
      mockProject as any,
      taskId,
      mockStore as any,
      {} as any,
      {} as any,
      {} as any,
      { getProfile: vi.fn(() => null) } as any,
      {} as any,
      {} as any,
      mockEventManager as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { isInitialized: vi.fn(() => false), dispatchEvent: vi.fn().mockImplementation((_event: string, payload: unknown) => Promise.resolve(payload)) } as any,
      {} as any,
    );

    (task as any).contextManager = {
      getContextFilesEnsureLoaded: vi.fn().mockResolvedValue([]),
      addContextFile: vi.fn().mockResolvedValue([]),
      dropContextFile: vi.fn().mockReturnValue([]),
      toConnectorMessages: vi.fn().mockReturnValue([]),
    };

    return task;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('includes outside-project context files in the autocompletion file list', async () => {
    const task = createTask();
    (task as any).contextManager.getContextFilesEnsureLoaded.mockResolvedValue([{ path: IN_PROJECT_FILE }, { path: OUTSIDE_FILE }]);

    await task.updateAutocompletionData();

    const eventManager = (task as any).eventManager;
    expect(eventManager.sendUpdateAutocompletion).toHaveBeenCalledWith(baseDir, taskId, undefined, [IN_PROJECT_FILE, OUTSIDE_FILE]);
  });

  it('does not duplicate in-project context files in the autocompletion file list', async () => {
    const task = createTask();
    (task as any).contextManager.getContextFilesEnsureLoaded.mockResolvedValue([{ path: IN_PROJECT_FILE }]);

    await task.updateAutocompletionData();

    const eventManager = (task as any).eventManager;
    expect(eventManager.sendUpdateAutocompletion).toHaveBeenCalledWith(baseDir, taskId, undefined, [IN_PROJECT_FILE]);
  });

  it('resends autocompletion data when the outside context files change', async () => {
    const task = createTask();
    (task as any).contextManager.getContextFilesEnsureLoaded.mockResolvedValue([{ path: OUTSIDE_FILE }]);

    await task.updateAutocompletionData();
    await task.updateAutocompletionData();

    const eventManager = (task as any).eventManager;
    expect(eventManager.sendUpdateAutocompletion).toHaveBeenCalledTimes(1);

    (task as any).contextManager.getContextFilesEnsureLoaded.mockResolvedValue([{ path: OUTSIDE_FILE }, { path: '/another/outside.md' }]);
    await task.updateAutocompletionData();

    expect(eventManager.sendUpdateAutocompletion).toHaveBeenCalledTimes(2);
  });

  it('updates autocompletion data when a file is added to the context', async () => {
    const task = createTask();
    (task as any).contextManager.addContextFile.mockResolvedValue([{ path: OUTSIDE_FILE, readOnly: false }]);
    vi.spyOn(task as any, 'updateContextInfo').mockResolvedValue(undefined);
    vi.spyOn(task as any, 'sendContextFilesUpdated').mockResolvedValue(undefined);

    await task.addFiles({ path: OUTSIDE_FILE });

    expect((task as any).contextManager.addContextFile).toHaveBeenCalledWith({ path: OUTSIDE_FILE });
    expect((task as any).eventManager.sendUpdateAutocompletion).toHaveBeenCalled();
  });

  it('updates autocompletion data when a file is dropped from the context', async () => {
    const task = createTask();
    (task as any).contextManager.dropContextFile.mockReturnValue([{ path: OUTSIDE_FILE, readOnly: false }]);
    vi.spyOn(task as any, 'updateContextInfo').mockResolvedValue(undefined);
    vi.spyOn(task as any, 'sendContextFilesUpdated').mockResolvedValue(undefined);

    await task.dropFile(OUTSIDE_FILE);

    expect((task as any).contextManager.dropContextFile).toHaveBeenCalledWith(OUTSIDE_FILE);
    expect((task as any).eventManager.sendUpdateAutocompletion).toHaveBeenCalled();
  });
});
