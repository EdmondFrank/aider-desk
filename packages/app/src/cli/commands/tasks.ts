import { Command } from 'commander';
import readline from 'readline';

import { fetchJSON, handleApiFailure, requireServer, resolveProjectDir, resolveServer } from '../api';

type TaskData = {
  id: string;
  name: string;
  state?: string;
  createdAt?: string;
  updatedAt?: string;
  parentId?: string | null;
  workingMode?: string;
  archived?: boolean;
  pinned?: boolean;
  provider?: string;
  model?: string;
  agentProfileId?: string;
};

type ListTasksOptions = {
  offset?: number;
  limit?: number;
  state?: string;
  nameQuery?: string;
  parentId?: string;
  topLevel?: boolean;
  archived?: string;
  workingMode?: string;
};

export const filterTasks = (tasks: TaskData[], opts: ListTasksOptions): TaskData[] => {
  const offset = Math.max(0, opts.offset ?? 0);
  const normalizedNameQuery = opts.nameQuery?.toLocaleLowerCase();

  let filtered = tasks.filter((t) => {
    return (
      (!opts.state || t.state === opts.state) &&
      (!normalizedNameQuery || t.name.toLocaleLowerCase().includes(normalizedNameQuery)) &&
      (opts.parentId === undefined || t.parentId === opts.parentId) &&
      (!opts.topLevel || t.parentId == null) &&
      (opts.archived === undefined || Boolean(t.archived) === (opts.archived === 'true')) &&
      (!opts.workingMode || t.workingMode === opts.workingMode)
    );
  });

  filtered = filtered.sort((a, b) => {
    const dateA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const dateB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return dateB - dateA;
  });

  if (opts.limit !== undefined) {
    filtered = filtered.slice(offset, offset + Math.max(0, opts.limit));
  } else if (offset > 0) {
    filtered = filtered.slice(offset);
  }

  return filtered;
};

const formatDateTime = (iso?: string): string => {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const truncate = (value: string, max: number): string => {
  return value.length > max ? value.slice(0, max - 3) + '...' : value;
};

export const formatTasksTable = (tasks: TaskData[]): string => {
  const headers = ['ID', 'STATE', 'WORKING MODE', 'NAME', 'UPDATED'];
  const rows = tasks.map((t) => [
    t.id.slice(0, 8),
    (t.state || '-').padEnd(9),
    t.workingMode || '-',
    t.name || '-',
    formatDateTime(t.updatedAt),
  ]);

  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (i === 3 ? Math.min(r[i].length, 40) : r[i].length))));
  const line = (cells: string[]) => cells.map((cell, i) => cell.padEnd(widths[i])).join('  ');
  const table = [line(headers), line(widths.map((w) => '-'.repeat(w)))];
  for (const row of rows) {
    table.push(line(row.map((cell, i) => (i === 3 ? truncate(cell, 40) : cell))));
  }
  return table.join('\n');
};

type TaskDetails = {
  messages?: unknown[];
  files?: { path: string; readOnly?: boolean }[];
  todoItems?: unknown[];
  question?: unknown;
};

const printTaskDetails = (metadata: TaskData | undefined, details: TaskDetails): void => {
  const lines: string[] = [];
  if (metadata) {
    lines.push(`ID:            ${metadata.id}`);
    lines.push(`Name:          ${metadata.name}`);
    lines.push(`State:         ${metadata.state ?? '-'}`);
    lines.push(`Working mode:  ${metadata.workingMode ?? '-'}`);
    if (metadata.parentId) {
      lines.push(`Parent:        ${metadata.parentId}`);
    }
    if (metadata.model) {
      lines.push(`Model:         ${metadata.model}`);
    }
    if (metadata.agentProfileId) {
      lines.push(`Agent profile: ${metadata.agentProfileId}`);
    }
    if (metadata.archived) {
      lines.push(`Archived:      yes`);
    }
    if (metadata.pinned) {
      lines.push(`Pinned:        yes`);
    }
  } else {
    lines.push('(task metadata not found in the tasks list)');
  }
  lines.push(`Messages:      ${details.messages?.length ?? 0}`);
  lines.push(`Todo items:    ${details.todoItems?.length ?? 0}`);
  if (details.question != null) {
    lines.push(`Question:      ${JSON.stringify(details.question)}`);
  }
  const files = details.files ?? [];
  lines.push(`Context files: ${files.length}`);
  for (const file of files) {
    lines.push(`  ${file.readOnly ? '[RO] ' : '[RW] '}${file.path}`);
  }
  process.stdout.write(lines.join('\n') + '\n');
};

const confirmDeletion = async (taskId: string): Promise<boolean> => {
  if (!process.stdin.isTTY) {
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  const answer = await new Promise<string>((resolve) => {
    rl.question(`Permanently delete task ${taskId}? This cannot be undone. (y/N) `, resolve);
  });
  rl.close();
  return answer.trim().toLowerCase() === 'y';
};

const handleFetchError = (err: unknown, host: string, port: number): never => {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('ECONNREFUSED')) {
    process.stderr.write(
      `Error: AiderDesk server is not running on ${host}:${port}. Start it first with 'aiderdesk' or 'aiderdesk start'.\n`,
    );
  } else {
    process.stderr.write(`Error: ${message}\n`);
  }
  process.exit(1);
};

export const registerTasksCommand = (program: Command): void => {
  const tasks = program.command('tasks').description('Manage AiderDesk tasks (list, inspect, search, delete)').addHelpText(
    'after',
    `
Examples:
  aiderdesk tasks list --state IN_PROGRESS
  aiderdesk tasks list --top-level --limit 10
  aiderdesk tasks get a1b2c3d4
  aiderdesk tasks search a1b2c3d4 "refactor +utils"
  aiderdesk tasks delete a1b2c3d4 --yes

All subcommands connect to a running AiderDesk server (see 'aiderdesk start').
Use --project-dir to target a project other than the current directory.`,
  );

  const listCommand = tasks
    .command('list')
    .description('List tasks, sorted by most recently updated first')
    .option('--state <state>', 'filter by task state (e.g. TODO, IN_PROGRESS, DONE)')
    .option('--name-query <query>', 'case-insensitive substring to match in task names')
    .option('--parent-id <id>', 'filter by parent task ID')
    .option('--top-level', 'show only top-level tasks (no parent)')
    .option('--archived <true|false>', 'filter by archived status')
    .option('--working-mode <mode>', 'filter by working mode (local or worktree)')
    .option('--offset <n>', 'number of tasks to skip', parseInt)
    .option('--limit <n>', 'maximum number of tasks to return')
    .option('--json', 'output the filtered tasks as a JSON array')
    .action(async (opts: ListTasksOptions & { json?: boolean }) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      let response: { status: number; data: unknown };
      try {
        response = await fetchJSON(host, port, `/api/project/tasks?projectDir=${encodeURIComponent(projectDir)}`, 'GET');
      } catch (err) {
        handleFetchError(err, host, port);
      }
      if (response.status !== 200) {
        handleApiFailure(response, 'Failed to list tasks');
      }

      const filtered = filterTasks(response.data as TaskData[], opts);
      if (opts.json) {
        process.stdout.write(JSON.stringify(filtered, null, 2) + '\n');
        return;
      }
      if (filtered.length === 0) {
        process.stdout.write('No tasks found.\n');
        return;
      }
      process.stdout.write(formatTasksTable(filtered) + '\n');
    });

  tasks
    .command('get <taskId>')
    .description('Get detailed information about a task (state, context files, message count)')
    .option('--json', 'output full task data as JSON')
    .action(async (taskId: string, opts: { json?: boolean } & Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      let listResponse: { status: number; data: unknown };
      let loadResponse: { status: number; data: unknown };
      try {
        [listResponse, loadResponse] = await Promise.all([
          fetchJSON(host, port, `/api/project/tasks?projectDir=${encodeURIComponent(projectDir)}`, 'GET'),
          fetchJSON(host, port, '/api/project/tasks/load', 'POST', { projectDir, id: taskId }),
        ]);
      } catch (err) {
        handleFetchError(err, host, port);
      }
      if (loadResponse.status !== 200) {
        handleApiFailure(loadResponse, `Failed to load task ${taskId}`);
      }

      if (opts.json) {
        process.stdout.write(JSON.stringify(loadResponse.data, null, 2) + '\n');
        return;
      }

      const metadata = ((listResponse.data as TaskData[]) || []).find((t) => t.id === taskId);
      printTaskDetails(metadata, loadResponse.data as TaskDetails);
    });

  tasks
    .command('search <taskId> <query...>')
    .description('Semantic search within a task conversation history (use + to mark important terms)')
    .option('--max-tokens <n>', 'maximum number of tokens to return (default: 10000)', parseInt)
    .action(async (taskId: string, queryParts: string[], opts: { maxTokens?: number } & Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      const response = await fetchJSON(host, port, '/api/project/tasks/search', 'POST', {
        projectDir,
        taskId,
        query: queryParts.join(' '),
        ...(opts.maxTokens !== undefined && { maxTokens: opts.maxTokens }),
      }).catch((err: unknown) => handleFetchError(err, host, port));
      if (response.status !== 200) {
        handleApiFailure(response, `Failed to search task ${taskId}`);
      }

      const results = (response.data as { results?: unknown }).results;
      process.stdout.write((typeof results === 'string' ? results : JSON.stringify(results ?? response.data)) + '\n');
    });

  tasks
    .command('delete <taskId>')
    .description('Permanently delete a task, including its conversation history')
    .option('--yes', 'skip the confirmation prompt')
    .action(async (taskId: string, opts: { yes?: boolean } & Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      if (!opts.yes && !(await confirmDeletion(taskId))) {
        process.stderr.write('Aborted.\n');
        process.exit(1);
      }

      const response = await fetchJSON(host, port, '/api/project/tasks/delete', 'POST', {
        projectDir,
        id: taskId,
      }).catch((err: unknown) => handleFetchError(err, host, port));
      if (response.status !== 200) {
        handleApiFailure(response, `Failed to delete task ${taskId}`);
      }
      process.stdout.write(`Task ${taskId} deleted.\n`);
    });
};
