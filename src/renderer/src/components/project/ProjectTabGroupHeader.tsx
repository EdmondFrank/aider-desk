import { ProjectTabGroup } from '@common/types';
import { useDroppable } from '@dnd-kit/core';
import { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Tooltip } from '@/components/ui/Tooltip';
import { useContextMenu } from '@/contexts/ContextMenuContext';

type Props = {
  group: ProjectTabGroup;
  onToggle: () => void;
  onEdit: () => void;
  onUngroup: () => void;
  disabled: boolean;
};

export const ProjectTabGroupHeader = ({ group, onToggle, onEdit, onUngroup, disabled }: Props) => {
  const { t } = useTranslation();
  const { showMenu } = useContextMenu();
  const { setNodeRef } = useDroppable({ id: group.id });
  const toggleLabel = t(group.collapsed ? 'projectTabs.groups.expand' : 'projectTabs.groups.collapse', { name: group.name });

  const handleContextMenu = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!disabled) {
      showMenu(event.clientX, event.clientY, [
        { label: toggleLabel, action: onToggle },
        { label: t('projectTabs.groups.edit'), action: onEdit },
        { label: t('projectTabs.groups.ungroup'), action: onUngroup },
      ]);
    }
  };

  return (
    <div ref={setNodeRef} className="mx-1 flex shrink-0 items-center">
      <Tooltip content={group.name} side="bottom">
        <button
          type="button"
          aria-label={group.name}
          aria-expanded={!group.collapsed}
          disabled={disabled}
          data-custom-context-menu
          onClick={onToggle}
          onContextMenu={handleContextMenu}
          className="flex size-7 items-center justify-center rounded hover:bg-bg-tertiary focus-visible:outline focus-visible:outline-current"
        >
          <span aria-hidden="true" className="size-3 rounded-sm ring-1 ring-border-default" style={{ backgroundColor: group.color }} />
        </button>
      </Tooltip>
    </div>
  );
};
