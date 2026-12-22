import { Command } from 'commander';

import { fetchJSON, handleApiFailure, requireServer, resolveProjectDir, resolveServer } from '../api';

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

export const registerTaskControlCommands = (program: Command): void => {
  program
    .command('interrupt <taskId>')
    .description('Send an interrupt signal to a currently running task')
    .action(async (taskId: string, opts: Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      const response = await fetchJSON(host, port, '/api/project/interrupt', 'POST', {
        projectDir,
        taskId,
      }).catch((err: unknown) => handleFetchError(err, host, port));
      if (response.status !== 200) {
        handleApiFailure(response, `Failed to interrupt task ${taskId}`);
      }
      process.stdout.write(`Interrupt signal sent to task ${taskId}.\n`);
    });

  program
    .command('answer <taskId> <answer...>')
    .description('Answer a question asked by a task (e.g. when running in the background)')
    .action(async (taskId: string, answerParts: string[], opts: Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      const response = await fetchJSON(host, port, '/api/project/answer-question', 'POST', {
        projectDir,
        taskId,
        answer: answerParts.join(' '),
      }).catch((err: unknown) => handleFetchError(err, host, port));
      if (response.status !== 200) {
        handleApiFailure(response, `Failed to answer task ${taskId}`);
      }
      process.stdout.write(`Answer submitted to task ${taskId}.\n`);
    });
};

export const registerContextCommand = (program: Command): void => {
  const context = program
    .command('context')
    .description('Manage task context files (list, add, drop)')
    .addHelpText(
      'after',
      `
Examples:
  aiderdesk context list a1b2c3d4
  aiderdesk context add a1b2c3d4 src/index.ts src/utils.ts
  aiderdesk context add a1b2c3d4 --read-only docs/architecture.md
  aiderdesk context drop a1b2c3d4 src/index.ts`,
    );

  context
    .command('list <taskId>')
    .description('List context files of a task, with their read-only status')
    .option('--json', 'output the context files as a JSON array')
    .action(async (taskId: string, opts: { json?: boolean } & Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      const response = await fetchJSON(host, port, '/api/get-context-files', 'POST', {
        projectDir,
        taskId,
      }).catch((err: unknown) => handleFetchError(err, host, port));
      if (response.status !== 200) {
        handleApiFailure(response, `Failed to get context files for task ${taskId}`);
      }

      const files = (response.data as { files?: { path: string; readOnly?: boolean }[] }).files || [];
      if (opts.json) {
        process.stdout.write(JSON.stringify(files, null, 2) + '\n');
        return;
      }
      if (files.length === 0) {
        process.stdout.write('No context files.\n');
        return;
      }
      process.stdout.write(files.map((f) => `${f.readOnly ? '[RO]' : '[RW]'} ${f.path}`).join('\n') + '\n');
    });

  context
    .command('add <taskId> <path...>')
    .description('Add files to the task context (paths are relative to the project directory)')
    .option('--read-only', 'add the files as read-only context')
    .action(async (taskId: string, paths: string[], opts: { readOnly?: boolean } & Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      for (const path of paths) {
        const response = await fetchJSON(host, port, '/api/add-context-file', 'POST', {
          projectDir,
          taskId,
          path,
          readOnly: opts.readOnly ?? false,
        }).catch((err: unknown) => handleFetchError(err, host, port));
        if (response.status !== 200) {
          handleApiFailure(response, `Failed to add ${path} to task ${taskId} context`);
        }
        process.stdout.write(`Added ${opts.readOnly ? '(read-only) ' : ''}${path} to context.\n`);
      }
    });

  context
    .command('drop <taskId> <path...>')
    .description('Remove files from the task context')
    .action(async (taskId: string, paths: string[], opts: Record<string, unknown>) => {
      const { host, port } = resolveServer(opts);
      await requireServer(host, port);
      const projectDir = resolveProjectDir(opts);

      for (const path of paths) {
        const response = await fetchJSON(host, port, '/api/drop-context-file', 'POST', {
          projectDir,
          taskId,
          path,
        }).catch((err: unknown) => handleFetchError(err, host, port));
        if (response.status !== 200) {
          handleApiFailure(response, `Failed to drop ${path} from task ${taskId} context`);
        }
        process.stdout.write(`Dropped ${path} from context.\n`);
      }
    });
};
