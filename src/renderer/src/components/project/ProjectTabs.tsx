import { ProjectData, ProjectTabGroup, ProjectTabGroupAction, ProjectTabGroupActionType, DEFAULT_PROJECT_TAB_GROUP_COLOR } from '@common/types';
import { compareBaseDirs, getProjectTabBlocks } from '@common/utils';
import { MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TabGroup, TabList, Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { clsx } from 'clsx';
import { CgSpinner } from 'react-icons/cg';
import { MdAdd, MdChevronLeft, MdChevronRight, MdClose } from 'react-icons/md';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, arrayMove, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { useTranslation } from 'react-i18next';
import { HiChevronDown, HiCheck } from 'react-icons/hi2';

import type { DragEndEvent } from '@dnd-kit/core';

import { MenuOption } from '@/contexts/ContextMenuContext';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useProjectProcessingState } from '@/stores/projectStore';
import { useResponsive } from '@/hooks/useResponsive';
import { useOS } from '@/hooks/useOS';
import { ExtensionComponentWrapper } from '@/components/extensions/ExtensionComponentWrapper';
import { ProjectTabGroupHeader } from '@/components/project/ProjectTabGroupHeader';
import { ProjectTabGroupDialog } from '@/components/project/ProjectTabGroupDialog';
import { ProjectTabContent } from '@/components/project/ProjectTabContent';
import { SortableProjectTab } from '@/components/project/SortableProjectTab';

type GroupEditor = { projectDir: string } | { group: ProjectTabGroup };

type Props = {
  openProjects: ProjectData[];
  activeProject: string | undefined;
  availability?: ReadonlyMap<string, boolean>;
  onAddProject: () => void;
  onSetActiveProject: (baseDir: string) => void;
  onCloseProject: (baseDir: string) => void;
  onCloseOtherProjects: (baseDir: string) => void;
  onCloseAllProjects: () => void;
  onReorderProjects: (projects: ProjectData[]) => void;
  groups: ProjectTabGroup[];
  onUpdateGroups: (action: ProjectTabGroupAction) => Promise<boolean>;
};

export const ProjectTabs = ({
  openProjects,
  activeProject,
  availability,
  onAddProject,
  onSetActiveProject,
  onCloseOtherProjects,
  onCloseProject,
  onCloseAllProjects,
  onReorderProjects,
  groups,
  onUpdateGroups,
}: Props) => {
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [showLeftScrollButton, setShowLeftScrollButton] = useState(false);
  const [showRightScrollButton, setShowRightScrollButton] = useState(false);
  const [groupEditor, setGroupEditor] = useState<GroupEditor | null>(null);
  const [groupUpdatePending, setGroupUpdatePending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [mobileProjectToClose, setMobileProjectToClose] = useState<string | null>(null);
  const { isMobile } = useResponsive();
  const os = useOS();
  const { t } = useTranslation();

  const isProjectActive = useCallback(
    (project: ProjectData) => !!activeProject && compareBaseDirs(project.baseDir, activeProject, os ?? undefined),
    [activeProject, os],
  );
  const extensionProjectDir = activeProject && (!availability || availability.get(activeProject)) ? activeProject : undefined;
  const blocks = useMemo(() => getProjectTabBlocks(openProjects, groups), [openProjects, groups]);
  const visibleBlocks = useMemo(
    () => blocks.map(({ group, projects }) => ({ group, projects: group?.collapsed ? projects.filter(isProjectActive) : projects })),
    [blocks, isProjectActive],
  );
  const visibleProjects = useMemo(() => visibleBlocks.flatMap(({ projects }) => projects), [visibleBlocks]);
  const visibleProjectIds = useMemo(() => visibleProjects.map(({ baseDir }) => baseDir), [visibleProjects]);

  const handleGroupAction = async (action: ProjectTabGroupAction, closeEditor = false) => {
    if (groupUpdatePending) {
      return;
    }
    setGroupUpdatePending(true);
    try {
      const updated = await onUpdateGroups(action);
      if (updated && closeEditor) {
        setGroupEditor(null);
      }
    } finally {
      setGroupUpdatePending(false);
    }
  };

  const handleCloseEditor = () => {
    if (!groupUpdatePending) {
      setGroupEditor(null);
    }
  };

  const handleSaveGroup = (name: string, color: string) => {
    if (groupEditor) {
      const action: ProjectTabGroupAction =
        'group' in groupEditor
          ? { type: ProjectTabGroupActionType.Edit, groupId: groupEditor.group.id, name, color }
          : { type: ProjectTabGroupActionType.Create, projectDir: groupEditor.projectDir, name, color };
      void handleGroupAction(action, true);
    }
  };

  const getGroupMenuOptions = (projectDir: string, currentGroup?: ProjectTabGroup): MenuOption[] => {
    const options: MenuOption[] = [{ label: t('projectTabs.groups.create'), action: () => setGroupEditor({ projectDir }), disabled: groupUpdatePending }];
    for (const { group } of blocks) {
      if (group && group.id !== currentGroup?.id) {
        options.push({
          label: t('projectTabs.groups.moveTo', { name: group.name }),
          action: () => void handleGroupAction({ type: ProjectTabGroupActionType.Move, projectDir, groupId: group.id }),
          disabled: groupUpdatePending,
        });
      }
    }
    if (currentGroup) {
      options.push({
        label: t('projectTabs.groups.remove'),
        action: () => void handleGroupAction({ type: ProjectTabGroupActionType.Move, projectDir, groupId: null }),
        disabled: groupUpdatePending,
      });
    }
    return options;
  };

  const handleConfirmMobileClose = () => {
    if (mobileProjectToClose) {
      onCloseProject(mobileProjectToClose);
    }
    setMobileProjectToClose(null);
  };

  const handleCancelMobileClose = () => {
    setMobileProjectToClose(null);
  };

  const checkScrollButtonsVisibility = () => {
    const container = tabsContainerRef.current;
    if (container) {
      const { scrollWidth, clientWidth, scrollLeft } = container;
      setShowLeftScrollButton(scrollLeft > 0);
      setShowRightScrollButton(scrollLeft + clientWidth < scrollWidth);
    }
  };

  const handleScroll = () => {
    checkScrollButtonsVisibility();
  };

  const handleScrollLeft = () => {
    if (tabsContainerRef.current) {
      tabsContainerRef.current.scrollBy({ left: -200, behavior: 'smooth' });
    }
  };

  const handleScrollRight = () => {
    if (tabsContainerRef.current) {
      tabsContainerRef.current.scrollBy({ left: 200, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    checkScrollButtonsVisibility();

    const container = tabsContainerRef.current;
    if (!container) {
      return;
    }
    const resizeObserver = new ResizeObserver(checkScrollButtonsVisibility);
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
    };
  }, [openProjects, activeProject, groups]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        delay: 300,
        distance: 0,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragStart = () => setDragging(true);
  const handleDragCancel = () => setDragging(false);
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!groupUpdatePending && over && active.id !== over.id) {
      const from = blocks.findIndex(({ projects }) => projects.some(({ baseDir }) => baseDir === active.id));
      const to = blocks.findIndex(({ group, projects }) => group?.id === over.id || projects.some(({ baseDir }) => baseDir === over.id));
      if (from !== -1 && to !== -1) {
        if (from !== to) {
          onReorderProjects(arrayMove(blocks, from, to).flatMap(({ projects }) => projects));
        } else {
          const { projects } = blocks[from];
          const oldIndex = projects.findIndex(({ baseDir }) => baseDir === active.id);
          const newIndex = projects.findIndex(({ baseDir }) => baseDir === over.id);
          if (newIndex !== -1) {
            onReorderProjects(blocks.flatMap((block, index) => (index === from ? arrayMove(projects, oldIndex, newIndex) : block.projects)));
          }
        }
      }
    }

    event.activatorEvent.preventDefault();
    event.activatorEvent.stopPropagation();
    setTimeout(() => {
      setDragging(false);
    }, 0);
  };

  const handleSelectTab = (index: number) => {
    if (visibleProjects[index] && !dragging) {
      onSetActiveProject(visibleProjects[index].baseDir);
    }
  };

  const renderProjectTab = (project: ProjectData, group?: ProjectTabGroup) => (
    <SortableProjectTab
      key={project.baseDir}
      project={project}
      isActive={isProjectActive(project)}
      unavailable={availability?.get(project.baseDir) === false}
      onCloseProject={onCloseProject}
      onCloseOtherProjects={onCloseOtherProjects}
      onCloseAllProjects={onCloseAllProjects}
      openProjectsNumber={openProjects.length}
      groupMenuOptions={getGroupMenuOptions(project.baseDir, group)}
    />
  );

  if (isMobile) {
    const selectedProject = openProjects.find(isProjectActive);

    return (
      <div className="flex items-center gap-2 px-2 py-2 min-w-0 flex-1">
        {activeProject && (
          <Listbox value={activeProject} onChange={onSetActiveProject}>
            <div className="relative flex-1 min-w-0">
              <ListboxButton className="flex w-full items-center justify-between gap-2 px-2 py-1 text-sm text-text-primary focus:outline-none">
                {selectedProject && (
                  <ProjectTabContent baseDir={selectedProject.baseDir} isActive unavailable={availability?.get(selectedProject.baseDir) === false} />
                )}
                <HiChevronDown className="h-4 w-4 flex-shrink-0 text-text-muted" aria-hidden="true" />
              </ListboxButton>
              <ListboxOptions className="absolute left-0 top-full z-50 mt-2 max-h-60 max-w-[300px] overflow-auto rounded-sm bg-bg-primary py-1 shadow-lg ring-1 ring-border-default focus:outline-none">
                {openProjects.map((project) => (
                  <MobileTabItem
                    key={project.baseDir}
                    project={project}
                    unavailable={availability?.get(project.baseDir) === false}
                    onRequestClose={setMobileProjectToClose}
                  />
                ))}
              </ListboxOptions>
            </div>
          </Listbox>
        )}
        <button
          className="flex-shrink-0 rounded-md px-3 py-2 text-text-muted hover:text-text-secondary hover:bg-bg-secondary-light transition-colors duration-200"
          onClick={onAddProject}
        >
          <MdAdd className="h-5 w-5" />
        </button>
        <ExtensionComponentWrapper placement="header-left" projectDir={extensionProjectDir} />
        {mobileProjectToClose && (
          <ConfirmDialog
            title={t('projectTabs.confirmCloseTitle')}
            onConfirm={handleConfirmMobileClose}
            onCancel={handleCancelMobileClose}
            confirmButtonText={t('contextMenu.close')}
            closeOnEscape
          >
            <p className="text-sm">{t('projectTabs.confirmCloseMessage', { project: mobileProjectToClose.split(/[\\/]/).pop() })}</p>
          </ConfirmDialog>
        )}
      </div>
    );
  }

  return (
    <TabGroup className="overflow-x-hidden flex-1" selectedIndex={visibleProjects.findIndex(isProjectActive)} onChange={handleSelectTab}>
      <TabList className="flex items-center relative overflow-hidden">
        {showLeftScrollButton && (
          <button
            className="absolute left-0 z-10 h-full flex items-center px-2 bg-bg-primary-light hover:bg-bg-secondary transition-colors duration-200"
            onClick={handleScrollLeft}
          >
            <MdChevronLeft className="h-5 w-5 text-text-muted-light" />
          </button>
        )}
        <div ref={tabsContainerRef} className="flex items-center overflow-hidden scroll-smooth scrollbar-none" onScroll={handleScroll}>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={visibleProjectIds} strategy={horizontalListSortingStrategy}>
              {visibleBlocks.map(({ group, projects }) => {
                if (!group) {
                  return renderProjectTab(projects[0]);
                }
                const handleToggle = () =>
                  void handleGroupAction({ type: ProjectTabGroupActionType.SetCollapsed, groupId: group.id, collapsed: !group.collapsed });
                const handleEdit = () => setGroupEditor({ group });
                const handleUngroup = () => void handleGroupAction({ type: ProjectTabGroupActionType.Ungroup, groupId: group.id });
                return (
                  <div key={group.id} className="relative flex h-9 shrink-0 items-center">
                    <ProjectTabGroupHeader group={group} onToggle={handleToggle} onEdit={handleEdit} onUngroup={handleUngroup} disabled={groupUpdatePending} />
                    {projects.map((project) => renderProjectTab(project, group))}
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-0.5" style={{ backgroundColor: group.color }} />
                  </div>
                );
              })}
            </SortableContext>
          </DndContext>
          {showRightScrollButton && <div className="flex-shrink-0 w-[52px]" />}
        </div>
        {showRightScrollButton && (
          <button
            className="absolute right-[52px] z-10 h-full flex items-center px-2 bg-bg-primary-light hover:bg-bg-secondary transition-colors duration-200"
            onClick={handleScrollRight}
          >
            <MdChevronRight className="h-5 w-5 text-text-muted-light" />
          </button>
        )}
        <button
          className="px-4 py-2 text-text-muted-light hover:text-text-secondary hover:bg-bg-secondary transition-colors duration-200 flex items-center justify-center"
          onClick={onAddProject}
        >
          <MdAdd className="h-5 w-5" />
        </button>
        <ExtensionComponentWrapper placement="header-left" projectDir={extensionProjectDir} />
      </TabList>
      {groupEditor && (
        <ProjectTabGroupDialog
          key={'group' in groupEditor ? groupEditor.group.id : groupEditor.projectDir}
          initialName={'group' in groupEditor ? groupEditor.group.name : (groupEditor.projectDir.split(/[\\/]/).pop() || '').slice(0, 64)}
          initialColor={'group' in groupEditor ? groupEditor.group.color : DEFAULT_PROJECT_TAB_GROUP_COLOR}
          editing={'group' in groupEditor}
          pending={groupUpdatePending}
          onSave={handleSaveGroup}
          onCancel={handleCloseEditor}
        />
      )}
    </TabGroup>
  );
};

type MobileTabItemProps = {
  project: ProjectData;
  unavailable: boolean;
  onRequestClose: (baseDir: string) => void;
};

const MobileTabItem = ({ project, unavailable, onRequestClose }: MobileTabItemProps) => {
  const isProcessing = useProjectProcessingState(project.baseDir);

  const handleCloseClick = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onRequestClose(project.baseDir);
  };

  return (
    <ListboxOption
      value={project.baseDir}
      className={({ focus, selected }) =>
        clsx(
          'relative cursor-pointer select-none py-2 pl-9 pr-2 text-sm transition-colors',
          focus ? 'bg-bg-secondary-light text-text-primary' : 'text-text-muted',
          selected && 'text-text-primary font-medium',
        )
      }
    >
      {({ selected }) => (
        <>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <ProjectTabContent baseDir={project.baseDir} isActive={selected} unavailable={unavailable} />
            </div>
            {isProcessing ? (
              <CgSpinner className="h-3 w-3 animate-spin text-text-primary flex-shrink-0" />
            ) : (
              <button
                className="flex flex-shrink-0 items-center justify-center rounded-full p-1 hover:bg-bg-tertiary-strong transition-colors duration-200"
                onClick={handleCloseClick}
              >
                <MdClose className="h-3.5 w-3.5 opacity-60 hover:opacity-100 transition-opacity duration-200" />
              </button>
            )}
          </div>
          {selected && (
            <span className="absolute inset-y-0 left-0 flex items-center pl-2 text-text-tertiary">
              <HiCheck className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
        </>
      )}
    </ListboxOption>
  );
};
