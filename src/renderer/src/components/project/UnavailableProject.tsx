import { ProjectData } from '@common/types';
import { useTranslation } from 'react-i18next';
import { MdWarningAmber } from 'react-icons/md';

import { Button } from '@/components/common/Button';
import { OpenProjectDialog } from '@/components/project/OpenProjectDialog';
import { useBooleanState } from '@/hooks/useBooleanState';

type Props = {
  baseDir: string;
  openProjects: ProjectData[];
  onRetry: () => void;
  onRelink: (baseDir: string, newBaseDir: string) => void;
  onClose: (baseDir: string) => void;
};

export const UnavailableProject = ({ baseDir, openProjects, onRetry, onRelink, onClose }: Props) => {
  const { t } = useTranslation();
  const [locating, showDialog, hideDialog] = useBooleanState(false);
  const handleRelink = (newBaseDir: string) => onRelink(baseDir, newBaseDir);
  const handleClose = () => onClose(baseDir);

  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 p-6 text-center bg-bg-primary">
      <MdWarningAmber className="size-10 text-warning" />
      <h2 className="text-xl font-medium text-text-primary">{t('projectTabs.unavailable')}</h2>
      <p className="max-w-lg break-all text-sm text-text-muted-light">{baseDir}</p>
      <p className="max-w-lg text-sm text-text-secondary">{t('projectTabs.unavailableHint')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" onClick={showDialog}>
          {t('projectTabs.locateFolder')}
        </Button>
        <Button size="sm" color="tertiary" onClick={onRetry}>
          {t('common.retry')}
        </Button>
        <Button size="sm" color="tertiary" variant="text" onClick={handleClose}>
          {t('projectTabs.confirmCloseTitle')}
        </Button>
      </div>
      {locating && <OpenProjectDialog locateOnly openProjects={openProjects} onAddProject={handleRelink} onClose={hideDialog} />}
    </div>
  );
};
