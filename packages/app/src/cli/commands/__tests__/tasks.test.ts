import { describe, expect, it } from 'vitest';

import { filterTasks, formatTasksTable, TaskData } from '../tasks';

const makeTask = (overrides: Partial<TaskData> & { id: string; name: string }): TaskData => ({
  state: 'DONE',
  workingMode: 'local',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

const tasks: TaskData[] = [
  makeTask({ id: '11111111-aaaa-bbbb-cccc-dddddddddddd', name: 'Implement login feature', state: 'IN_PROGRESS', workingMode: 'local', updatedAt: '2026-12-10T10:00:00.000Z' }),
  makeTask({ id: '22222222-aaaa-bbbb-cccc-dddddddddddd', name: 'Refactor utils module', workingMode: 'worktree', updatedAt: '2026-12-09T10:00:00.000Z', parentId: '11111111-aaaa-bbbb-cccc-dddddddddddd' }),
  makeTask({ id: '33333333-aaaa-bbbb-cccc-dddddddddddd', name: 'Fix flaky test', updatedAt: '2026-12-08T10:00:00.000Z', archived: true }),
];

describe('filterTasks', () => {
  it('returns all tasks sorted by updatedAt descending by default', () => {
    const result = filterTasks(tasks, {});
    expect(result.map((t) => t.id.slice(0, 2))).toEqual(['11', '22', '33']);
  });

  it('filters by state', () => {
    const result = filterTasks(tasks, { state: 'IN_PROGRESS' });
    expect(result).toHaveLength(1);
    expect(result[0].id.startsWith('11')).toBe(true);
  });

  it('filters by case-insensitive name query', () => {
    const result = filterTasks(tasks, { nameQuery: 'REFACTOR' });
    expect(result).toHaveLength(1);
    expect(result[0].id.startsWith('22')).toBe(true);
  });

  it('filters by parent ID', () => {
    const result = filterTasks(tasks, { parentId: '11111111-aaaa-bbbb-cccc-dddddddddddd' });
    expect(result).toHaveLength(1);
    expect(result[0].id.startsWith('22')).toBe(true);
  });

  it('filters top-level tasks only', () => {
    const result = filterTasks(tasks, { topLevel: true });
    expect(result).toHaveLength(2);
    expect(result.map((t) => t.id.slice(0, 2))).toEqual(['11', '33']);
  });

  it('filters by archived status', () => {
    expect(filterTasks(tasks, { archived: 'true' })).toHaveLength(1);
    expect(filterTasks(tasks, { archived: 'false' })).toHaveLength(2);
  });

  it('filters by working mode', () => {
    const result = filterTasks(tasks, { workingMode: 'worktree' });
    expect(result).toHaveLength(1);
    expect(result[0].id.startsWith('22')).toBe(true);
  });

  it('applies offset and limit', () => {
    expect(filterTasks(tasks, { offset: 1 }).map((t) => t.id.slice(0, 2))).toEqual(['22', '33']);
    expect(filterTasks(tasks, { limit: 2 }).map((t) => t.id.slice(0, 2))).toEqual(['11', '22']);
    expect(filterTasks(tasks, { offset: 1, limit: 1 }).map((t) => t.id.slice(0, 2))).toEqual(['22']);
  });

  it('combines multiple filters', () => {
    const result = filterTasks(tasks, { topLevel: true, archived: 'false', nameQuery: 'implement' });
    expect(result).toHaveLength(1);
    expect(result[0].id.startsWith('11')).toBe(true);
  });
});

describe('formatTasksTable', () => {
  it('renders header, separator and one row per task', () => {
    const output = formatTasksTable(tasks);
    const lines = output.split('\n');
    expect(lines).toHaveLength(2 + 3);
    expect(lines[0]).toContain('ID');
    expect(lines[0]).toContain('STATE');
    expect(lines[0]).toContain('NAME');
    expect(lines[1]).toMatch(/^-+  -+  -+/);
    expect(lines[2]).toContain('Implement login feature');
    expect(lines[2]).toContain('IN_PROGRE');
    expect(lines[3]).toContain('Refactor utils module');
  });

  it('truncates long task names', () => {
    const output = formatTasksTable([makeTask({ id: '44444444-aaaa-bbbb-cccc-dddddddddddd', name: 'A'.repeat(80) })]);
    expect(output).toContain('...');
  });

  it('renders empty list with just headers', () => {
    const output = formatTasksTable([]);
    const lines = output.split('\n');
    expect(lines).toHaveLength(2);
  });
});
