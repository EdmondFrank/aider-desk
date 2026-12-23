import { ComponentProps } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { ProjectData, ProjectSettingsSchema, ProjectTabGroup, ProjectTabGroupActionType, DEFAULT_PROJECT_TAB_GROUP_COLOR } from '@common/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectTabs } from '../ProjectTabs';

import { render } from '@/__tests__/render';
import { createMockApi } from '@/__tests__/mocks/api';
import { useApi } from '@/contexts/ApiContext';
import { useResponsive } from '@/hooks/useResponsive';
import { ContextMenuProvider } from '@/contexts/ContextMenuContext';

vi.mock('@/contexts/ApiContext', () => ({ useApi: vi.fn() }));
vi.mock('@/hooks/useOS', () => ({ useOS: () => null }));
vi.mock('@/hooks/useResponsive', () => ({ useResponsive: vi.fn() }));
vi.mock('@/components/extensions/ExtensionComponentWrapper', () => ({ ExtensionComponentWrapper: () => null }));

const settings = ProjectSettingsSchema.parse({ mainModel: '', agentProfileId: '', modelEditFormats: {}, currentMode: '' });
const projects: ProjectData[] = ['/frontend', '/backend', '/unrelated'].map((baseDir, index) => ({ baseDir, active: index === 0, settings }));
const group: ProjectTabGroup = { id: 'group', name: 'Work', color: DEFAULT_PROJECT_TAB_GROUP_COLOR, collapsed: true, projectDirs: ['/frontend', '/backend'] };

const renderTabs = (overrides: Partial<ComponentProps<typeof ProjectTabs>> = {}) => {
  const props: ComponentProps<typeof ProjectTabs> = {
    openProjects: projects,
    activeProject: '/frontend',
    groups: [group],
    onAddProject: vi.fn(),
    onSetActiveProject: vi.fn(),
    onCloseProject: vi.fn(),
    onCloseOtherProjects: vi.fn(),
    onCloseAllProjects: vi.fn(),
    onReorderProjects: vi.fn(),
    onUpdateGroups: vi.fn(async () => true),
    ...overrides,
  };
  const renderWithProps = (updatedProps: Partial<ComponentProps<typeof ProjectTabs>> = {}) => (
    <ContextMenuProvider>
      <ProjectTabs {...props} {...updatedProps} />
    </ContextMenuProvider>
  );
  const view = render(renderWithProps());
  return (updatedProps: Partial<ComponentProps<typeof ProjectTabs>>) => view.rerender(renderWithProps(updatedProps));
};

describe('ProjectTabs groups', () => {
  beforeEach(() => {
    vi.mocked(useApi).mockReturnValue(createMockApi());
    vi.mocked(useResponsive).mockReturnValue({ isMobile: false, isTablet: false, isDesktop: true });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('marks unavailable folders without removing their tabs', () => {
    renderTabs({
      availability: new Map([
        ['/frontend', false],
        ['/unrelated', true],
      ]),
    });
    expect(screen.getByTitle('projectTabs.unavailable').closest('[role="tab"]')).toHaveTextContent('frontend');
    expect(screen.getByRole('tab', { name: 'unrelated' })).toBeVisible();
  });

  it('keeps the active tab visible and selects the right tab with the keyboard when siblings are hidden', () => {
    const onSetActiveProject = vi.fn();
    renderTabs({ onSetActiveProject });

    const activeTab = screen.getByRole('tab', { name: 'frontend' });
    expect(activeTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'backend' })).not.toBeInTheDocument();
    act(() => activeTab.focus());
    fireEvent.keyDown(activeTab, { key: 'ArrowRight' });
    expect(onSetActiveProject).toHaveBeenCalledWith('/unrelated');
  });

  it('shows the name in a tooltip and toggles the group with a left click', async () => {
    const onUpdateGroups = vi.fn(async () => true);
    const rerender = renderTabs({ onUpdateGroups });
    const swatch = screen.getByRole('button', { name: 'Work' });
    expect(swatch).not.toHaveTextContent('Work');
    expect(swatch).toHaveAttribute('aria-expanded', 'false');
    act(() => swatch.focus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Work');

    await act(async () => {
      fireEvent.click(swatch);
    });
    expect(onUpdateGroups).toHaveBeenCalledWith({ type: ProjectTabGroupActionType.SetCollapsed, groupId: 'group', collapsed: false });
    expect(screen.queryByRole('button', { name: 'projectTabs.groups.edit' })).not.toBeInTheDocument();
    rerender({ groups: [{ ...group, collapsed: false }] });
    expect(swatch).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('tab', { name: 'backend' })).toBeVisible();

    await act(async () => {
      fireEvent.click(swatch);
    });
    expect(onUpdateGroups).toHaveBeenLastCalledWith({ type: ProjectTabGroupActionType.SetCollapsed, groupId: 'group', collapsed: true });
  });

  it('opens the group actions on right click without toggling the group', async () => {
    const onUpdateGroups = vi.fn(async () => true);
    renderTabs({ onUpdateGroups });
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Work' }), { button: 2 });
    expect(onUpdateGroups).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'projectTabs.groups.expand' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'projectTabs.groups.edit' })).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'projectTabs.groups.ungroup' }));
    });
    expect(onUpdateGroups).toHaveBeenCalledExactlyOnceWith({ type: ProjectTabGroupActionType.Ungroup, groupId: 'group' });
  });

  it('keeps collapsed group members accessible from the mobile picker', async () => {
    vi.mocked(useResponsive).mockReturnValue({ isMobile: true, isTablet: false, isDesktop: false });
    const onSetActiveProject = vi.fn();
    renderTabs({ onSetActiveProject });
    fireEvent.click(screen.getByRole('button', { name: 'frontend' }));
    const backendOption = await screen.findByRole('option', { name: 'backend' });
    await act(async () => {
      fireEvent.click(backendOption);
    });
    expect(onSetActiveProject).toHaveBeenCalledWith('/backend');
  });

  it('creates a group with a name and color from the tab context menu', async () => {
    const onUpdateGroups = vi.fn(async () => true);
    renderTabs({ onUpdateGroups, groups: [] });
    fireEvent.contextMenu(screen.getByRole('tab', { name: 'frontend' }));
    fireEvent.click(screen.getByRole('button', { name: 'projectTabs.groups.create' }));
    fireEvent.change(screen.getByLabelText('projectTabs.groups.name'), { target: { value: 'App' } });
    const colorInput = screen.getByLabelText('projectTabs.groups.color');
    const saveButton = screen.getByRole('button', { name: 'common.save' });
    fireEvent.change(colorInput, { target: { value: '#123' } });
    expect(saveButton).toBeDisabled();
    fireEvent.change(colorInput, { target: { value: '#1a2b3c' } });
    fireEvent.click(saveButton);

    await waitFor(() => expect(screen.queryByLabelText('projectTabs.groups.name')).not.toBeInTheDocument());
    expect(onUpdateGroups).toHaveBeenCalledWith({
      type: ProjectTabGroupActionType.Create,
      projectDir: '/frontend',
      name: 'App',
      color: '#1a2b3c',
    });
  });
});
