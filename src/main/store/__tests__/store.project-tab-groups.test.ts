import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ProjectData, ProjectSettingsSchema, ProjectTabGroupActionSchema, ProjectTabGroupActionType, DEFAULT_PROJECT_TAB_GROUP_COLOR } from '@common/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Store } from '../store';

vi.mock('@/logger', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const settings = ProjectSettingsSchema.parse({ mainModel: '', agentProfileId: '', modelEditFormats: {}, currentMode: '' });
const projects: ProjectData[] = ['/frontend', '/unrelated', '/backend'].map((baseDir, index) => ({ baseDir, active: index === 0, settings }));

describe('Store project tab groups', () => {
  let directory: string;
  let store: Store;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'aiderdesk-tab-groups-'));
    store = new Store();
    await store.init(directory);
    store.setOpenProjects(projects);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  const createGroup = () =>
    store.updateProjectTabGroups({
      type: ProjectTabGroupActionType.Create,
      name: 'Work',
      color: DEFAULT_PROJECT_TAB_GROUP_COLOR,
      projectDir: '/frontend',
    }).groups[0].id;

  it('restores group name, color, collapse, membership and contiguous order in a fresh store', async () => {
    expect(store.getProjectTabGroups()).toEqual([]);
    const groupId = createGroup();
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Move, groupId, projectDir: '/backend' });
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Edit, groupId, name: 'App', color: '#48a65f' });
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.SetCollapsed, groupId, collapsed: true });

    const restored = new Store();
    await restored.init(directory);
    expect(restored.getProjectTabGroups()).toEqual([{ id: groupId, name: 'App', color: '#48a65f', collapsed: true, projectDirs: ['/frontend', '/backend'] }]);
    expect(restored.getOpenProjects()).toEqual([projects[0], projects[2], projects[1]]);
  });

  it('relinks a project in place with its settings, selection and group intact', async () => {
    const groupId = createGroup();
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Move, groupId, projectDir: '/backend' });
    const layout = store.relinkProject('/frontend', '/moved');
    expect(layout.projects).toEqual([{ ...projects[0], baseDir: '/moved' }, projects[2], projects[1]]);
    expect(layout.groups[0]).toMatchObject({ id: groupId, projectDirs: ['/moved', '/backend'] });

    const restored = new Store();
    await restored.init(directory);
    expect(restored.getOpenProjects()).toEqual(layout.projects);
    expect(restored.getProjectTabGroups()).toEqual(layout.groups);
  });

  it('rejects stale and duplicate relinks without changing the layout', () => {
    createGroup();
    expect(() => store.relinkProject('/closed', '/moved')).toThrow();
    expect(() => store.relinkProject('/frontend', '/backend/')).toThrow();
    expect(store.getOpenProjects()).toEqual(projects);
    expect(store.getProjectTabGroups()[0].projectDirs).toEqual(['/frontend']);
  });

  it('maps legacy group colors to their original hex swatches', async () => {
    const { default: Conf } = await import('conf');
    const config = new Conf({ cwd: directory });
    config.set('projectTabGroups', [{ id: 'legacy', name: 'Work', color: 'purple', collapsed: true, projectDirs: ['/frontend'] }]);

    expect(store.getProjectTabGroups()[0].color).toBe('#a855f7');
  });

  it('validates colors on group create and edit requests', () => {
    const action = { type: ProjectTabGroupActionType.Edit, groupId: 'group', name: 'Work', color: '#A1b2c3' };
    expect(ProjectTabGroupActionSchema.safeParse(action).success).toBe(true);
    expect(ProjectTabGroupActionSchema.safeParse({ ...action, color: 'url(example)' }).success).toBe(false);
  });

  it('does not drop projects on stale or duplicate reorder and ignores a vanished group target', () => {
    const groupId = createGroup();
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Move, groupId, projectDir: '/backend' });
    const ordered = store.updateOpenProjectsOrder(['/backend', '/backend', '/missing', '/unrelated']);
    expect(ordered).toEqual([projects[2], projects[0], projects[1]]);

    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Move, groupId: 'stale-id', projectDir: '/backend' });
    expect(store.getProjectTabGroups()[0].projectDirs).toEqual(['/frontend', '/backend']);
  });

  it('ungroups without closing tabs and prunes membership so reopened projects start ungrouped', () => {
    const groupId = createGroup();
    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Move, groupId, projectDir: '/backend' });
    store.setOpenProjects([projects[1], projects[2]]);
    store.setOpenProjects([projects[1], projects[2], projects[0]]);
    expect(store.getProjectTabGroups()[0].projectDirs).toEqual(['/backend']);

    store.updateProjectTabGroups({ type: ProjectTabGroupActionType.Ungroup, groupId });
    expect(store.getProjectTabGroups()).toEqual([]);
    expect(store.getOpenProjects()).toHaveLength(3);

    createGroup();
    store.setOpenProjects([projects[1], projects[2]]);
    expect(store.getProjectTabGroups()).toEqual([]);
  });
});
