import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRole, type ContextMessage } from '@common/types';

import { ContextManager } from '../context-manager';

const createMessage = (id: string, content: string): ContextMessage => ({
  id,
  role: 'user',
  content,
  timestamp: Date.now(),
});

describe('ContextManager - unload', () => {
  let projectDir: string;
  let task: {
    getProjectDir: () => string;
    getTaskDir: () => string;
    sendContextInfoUpdated: ReturnType<typeof vi.fn>;
  };
  let contextPath: string;

  beforeEach(async () => {
    projectDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aider-desk-context-unload-'));
    task = {
      getProjectDir: () => projectDir,
      getTaskDir: () => projectDir,
      sendContextInfoUpdated: vi.fn(),
    };
    contextPath = path.join(projectDir, '.aider-desk', 'tasks', 'task-1', 'context.json');
  });

  afterEach(async () => {
    await fs.rm(projectDir, { recursive: true, force: true });
  });

  it('drops in-memory messages and reloads them from disk on next access', async () => {
    const messages = [createMessage('message-1', 'Saved message')];
    await fs.mkdir(path.dirname(contextPath), { recursive: true });
    await fs.writeFile(contextPath, JSON.stringify({ version: 2, contextMessages: messages, contextFiles: [] }), 'utf8');

    const manager = new ContextManager(task as never, 'task-1');
    await manager.load();
    expect(manager.getMessageCount()).toBe(1);

    await manager.unload();
    expect(manager.getMessageCount()).toBe(0);

    await expect(manager.getContextMessages()).resolves.toEqual(messages);
    expect(manager.getMessageCount()).toBe(1);
  });

  it('flushes a pending autosave before dropping messages', async () => {
    const manager = new ContextManager(task as never, 'task-1');
    await manager.load();
    manager.enableAutosave();
    manager.addContextMessage(MessageRole.User, 'Pending message');

    await manager.unload();

    expect(manager.getMessageCount()).toBe(0);
    const saved = JSON.parse(await fs.readFile(contextPath, 'utf8')) as { contextMessages: ContextMessage[] };
    expect(saved.contextMessages.map((message) => message.content)).toEqual(['Pending message']);
  });
});
