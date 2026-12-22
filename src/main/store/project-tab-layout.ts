import {
  DEFAULT_PROJECT_TAB_GROUP_COLOR,
  ProjectData,
  ProjectTabGroup,
  ProjectTabGroupAction,
  ProjectTabGroupActionType,
  ProjectTabGroupColorSchema,
  ProjectTabLayout,
} from '@common/types';
import { getProjectTabBlocks, normalizeBaseDir } from '@common/utils';

const LEGACY_GROUP_COLORS = new Map([
  ['blue', DEFAULT_PROJECT_TAB_GROUP_COLOR],
  ['green', '#22c55e'],
  ['yellow', '#eab308'],
  ['red', '#ef4444'],
  ['purple', '#a855f7'],
]);

export const normalizeProjectTabGroupColor = (color: string): string => {
  const parsed = ProjectTabGroupColorSchema.safeParse(color);
  return parsed.success ? parsed.data : (LEGACY_GROUP_COLORS.get(color) ?? DEFAULT_PROJECT_TAB_GROUP_COLOR);
};

export const pruneProjectTabGroups = (groups: ProjectTabGroup[], projects: ProjectData[]): ProjectTabGroup[] => {
  const openDirs = new Set(projects.map(({ baseDir }) => baseDir));
  return groups
    .map((group) => ({ ...group, projectDirs: group.projectDirs.filter((dir) => openDirs.has(dir)) }))
    .filter((group) => group.projectDirs.length > 0);
};

export const orderProjectTabs = (projects: ProjectData[], groups: ProjectTabGroup[], requestedOrder: string[]): ProjectData[] => {
  const remaining = new Map(projects.map((project) => [normalizeBaseDir(project.baseDir), project]));
  const ordered: ProjectData[] = [];
  for (const dir of requestedOrder) {
    const key = normalizeBaseDir(dir);
    const project = remaining.get(key);
    if (project) {
      ordered.push(project);
      remaining.delete(key);
    }
  }
  ordered.push(...remaining.values());

  return getProjectTabBlocks(ordered, groups).flatMap((block) => block.projects);
};

export const applyProjectTabGroupAction = ({ projects, groups }: ProjectTabLayout, action: ProjectTabGroupAction, newId: () => string): ProjectTabLayout => {
  const projectDir =
    'projectDir' in action ? projects.find(({ baseDir }) => normalizeBaseDir(baseDir) === normalizeBaseDir(action.projectDir))?.baseDir : undefined;
  const targetGroup = 'groupId' in action ? groups.find(({ id }) => id === action.groupId) : undefined;
  const removeMembership = (dir: string) => groups.map((group) => ({ ...group, projectDirs: group.projectDirs.filter((member) => member !== dir) }));
  let requestedOrder = projects.map(({ baseDir }) => baseDir);

  switch (action.type) {
    case ProjectTabGroupActionType.Create:
      if (projectDir) {
        groups = [...removeMembership(projectDir), { id: newId(), name: action.name, color: action.color, collapsed: false, projectDirs: [projectDir] }];
      }
      break;
    case ProjectTabGroupActionType.Move:
      if (projectDir && (targetGroup || action.groupId === null) && !targetGroup?.projectDirs.includes(projectDir)) {
        groups = removeMembership(projectDir);
        if (targetGroup) {
          groups = groups.map((group) => (group.id === targetGroup.id ? { ...group, projectDirs: [...group.projectDirs, projectDir] } : group));
          requestedOrder = requestedOrder.filter((dir) => dir !== projectDir);
          requestedOrder.splice(targetGroup.projectDirs.reduce((lastIndex, dir) => Math.max(lastIndex, requestedOrder.indexOf(dir)), -1) + 1, 0, projectDir);
        }
      }
      break;
    case ProjectTabGroupActionType.Edit:
      groups = groups.map((group) => (group.id === action.groupId ? { ...group, name: action.name, color: action.color } : group));
      break;
    case ProjectTabGroupActionType.SetCollapsed:
      groups = groups.map((group) => (group.id === action.groupId ? { ...group, collapsed: action.collapsed } : group));
      break;
    case ProjectTabGroupActionType.Ungroup:
      groups = groups.filter((group) => group.id !== action.groupId);
      break;
  }

  groups = pruneProjectTabGroups(groups, projects);
  return { groups, projects: orderProjectTabs(projects, groups, requestedOrder) };
};
