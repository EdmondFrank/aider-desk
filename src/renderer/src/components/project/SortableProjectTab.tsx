import { ProjectData } from '@common/types';
import { CSS } from '@dnd-kit/utilities';
import { MouseEvent, useState } from 'react';
import { Tab } from '@headlessui/react';
import { useSortable } from '@dnd-kit/sortable';
import { useTranslation } from 'react-i18next';

import { MenuOption, useContextMenu } from '@/contexts/ContextMenuContext';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useProjectProcessingState } from '@/stores/projectStore';
import { getProjectTabClassName, ProjectTabContent } from '@/components/project/ProjectTabContent';
import { useApi } from '@/contexts/ApiContext';

type Props = {
  project: ProjectData;
  isActive: boolean;
  unavailable?: boolean;
  onCloseProject: (baseDir: string) => void;
  onCloseOtherProjects: (baseDir: string) => void;
  onCloseAllProjects: () => void;
  openProjectsNumber: number;
  groupMenuOptions: MenuOption[];
};

export const SortableProjectTab = ({
  project,
  isActive,
  unavailable,
  onCloseProject,
  onCloseOtherProjects,
  onCloseAllProjects,
  openProjectsNumber,
  groupMenuOptions,
}: Props) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: project.baseDir });
  const { showMenu } = useContextMenu();
  const { t } = useTranslation();
  const api = useApi();
  const isProcessing = useProjectProcessingState(project.baseDir);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const handleRequestClose = () => {
    setShowCloseConfirm(true);
  };

  const handleConfirmClose = () => {
    setShowCloseConfirm(false);
    onCloseProject(project.baseDir);
  };

  const handleCancelClose = () => {
    setShowCloseConfirm(false);
  };

  const handleRightClick = (event: MouseEvent) => {
    event.preventDefault();

    const options: MenuOption[] = [
      {
        label: t('contextMenu.openProjectFolder'),
        action: () => {
          void api.openPath(project.baseDir);
        },
      },
      {
        label: t('contextMenu.openInNewWindow'),
        action: () => {
          void api.openProjectInNewWindow(project.baseDir);
        },
      },
      {
        label: t('contextMenu.close'),
        action: handleRequestClose,
      },
    ];

    if (openProjectsNumber > 1) {
      options.push(
        {
          label: t('contextMenu.closeOtherTabs'),
          action: () => onCloseOtherProjects(project.baseDir),
        },
        {
          label: t('contextMenu.closeAllTabs'),
          action: () => onCloseAllProjects(),
        },
      );
    }

    options.push(...groupMenuOptions);
    showMenu(event.clientX, event.clientY, options, event.target as Element);
  };

  const style = {
    transform: CSS.Transform.toString({
      x: transform ? transform.x : 0,
      y: transform ? transform.y : 0,
      scaleX: 1,
      scaleY: 1,
    }),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="touch-none">
      <Tab onContextMenu={handleRightClick} className={({ selected }) => getProjectTabClassName(selected, isProcessing)}>
        <ProjectTabContent baseDir={project.baseDir} isActive={isActive} unavailable={unavailable} isProcessing={isProcessing} onClose={handleRequestClose} />
      </Tab>
      {showCloseConfirm && (
        <ConfirmDialog
          title={t('projectTabs.confirmCloseTitle')}
          onConfirm={handleConfirmClose}
          onCancel={handleCancelClose}
          confirmButtonText={t('contextMenu.close')}
          closeOnEscape
        >
          <p className="text-sm">{t('projectTabs.confirmCloseMessage', { project: project.baseDir.split(/[\\/]/).pop() })}</p>
        </ConfirmDialog>
      )}
    </div>
  );
};
