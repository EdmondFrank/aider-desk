import { ProjectData } from '@common/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LoadingOverlay } from '@/components/common/LoadingOverlay';
import { ProjectView } from '@/components/project/ProjectView';
import { UnavailableProject } from '@/components/project/UnavailableProject';
import { useApi } from '@/contexts/ApiContext';
import { ProjectSettingsProvider } from '@/contexts/ProjectSettingsContext';

type Props = {
  baseDir: string;
  active: boolean;
  initialTaskId?: string;
  openProjects: ProjectData[];
  available?: boolean;
  onAvailabilityChange: (baseDir: string, available?: boolean) => void;
  onRelink: (baseDir: string, newBaseDir: string) => void;
  onClose: (baseDir: string) => void;
};

export const ProjectPanel = ({ baseDir, active, initialTaskId, openProjects, available, onAvailabilityChange, onRelink, onClose }: Props) => {
  const api = useApi();
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const valid = await api.isProjectPath(baseDir).catch(() => false);
      if (!cancelled) {
        onAvailabilityChange(baseDir, valid);
      }
    };
    void check();
    return () => {
      cancelled = true;
      onAvailabilityChange(baseDir);
    };
  }, [api, baseDir, onAvailabilityChange, attempt]);

  const handleRetry = () => setAttempt((current) => current + 1);

  if (available === undefined) {
    return active ? <LoadingOverlay message={t('common.loadingProject')} /> : null;
  }
  if (!available) {
    return active ? <UnavailableProject baseDir={baseDir} openProjects={openProjects} onRetry={handleRetry} onRelink={onRelink} onClose={onClose} /> : null;
  }

  return (
    <ProjectSettingsProvider baseDir={baseDir}>
      <div className="absolute inset-0" style={{ zIndex: active ? 1 : 0 }}>
        <ProjectView projectDir={baseDir} isProjectActive={active} initialTaskId={active ? initialTaskId : undefined} />
      </div>
    </ProjectSettingsProvider>
  );
};
