import { ChangeEvent, forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { CgSpinner } from 'react-icons/cg';
import { FaFolder } from 'react-icons/fa';
import { HiCheckCircle, HiOutlineFolderOpen } from 'react-icons/hi2';
import { useTranslation } from 'react-i18next';
import { ProjectCheckResult, ProjectData } from '@common/types';
import { compareBaseDirs } from '@common/utils';

import { AutocompletionInput } from '@/components/AutocompletionInput';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { Input } from '@/components/common/Input';
import { Tabs } from '@/components/common/Tabs';
import { ProjectTrustDialog } from '@/components/project/ProjectTrustDialog';
import { useApi } from '@/contexts/ApiContext';
import { showErrorNotification } from '@/utils/notifications';

enum OpenProjectMode {
  Open = 'open',
  Clone = 'clone',
}

const isValidRepositoryUrl = (url: string): boolean => {
  const trimmed = url.trim();
  return /^(?:https?|ssh):\/\/\S+\/\S+$/i.test(trimmed) || (!trimmed.includes('://') && /^(?:[^@\s/:]+@)?[^:\s/]+:\S+$/.test(trimmed));
};

const CLONE_DESTINATION_STORAGE_KEY = 'aider-desk-clone-destination';

export type OnboardingProjectStepRef = {
  openSelectedProject: () => Promise<boolean>;
};

type Props = {
  onProjectOpened: (baseDir: string) => void;
  onBusyChange: (busy: boolean) => void;
  onReadyChange: (ready: boolean) => void;
  onRequestNext: () => void;
  allowAdditionalProject?: boolean;
};

export const OnboardingProjectStep = forwardRef<OnboardingProjectStepRef, Props>(
  ({ onProjectOpened, onBusyChange, onReadyChange, onRequestNext, allowAdditionalProject }, ref) => {
    const { t } = useTranslation();
    const api = useApi();
    const [projects, setProjects] = useState<ProjectData[]>([]);
    const [showAddAnother, setShowAddAnother] = useState(false);
    const [mode, setMode] = useState<OpenProjectMode>(OpenProjectMode.Open);
    const [projectPath, setProjectPath] = useState('');
    const [suggestions, setSuggestions] = useState<string[]>([]);
    const [isValidPath, setIsValidPath] = useState(false);
    const [showSuggestions, setShowSuggestions] = useState(true);
    const [repositoryUrl, setRepositoryUrl] = useState('');
    const [cloneDestination, setCloneDestination] = useState(() => localStorage.getItem(CLONE_DESTINATION_STORAGE_KEY) ?? '');
    const [destinationSuggestions, setDestinationSuggestions] = useState<string[]>([]);
    const [showDestinationSuggestions, setShowDestinationSuggestions] = useState(true);
    const [isCloning, setIsCloning] = useState(false);
    const [cloneError, setCloneError] = useState<string | null>(null);
    const [isChecking, setIsChecking] = useState(false);
    const [checkError, setCheckError] = useState(false);
    const [opening, setOpening] = useState(false);
    const [pendingTrust, setPendingTrust] = useState<{ path: string; inventory: ProjectCheckResult } | null>(null);
    // Bumped on cancel and unmount, so that handlers of the interrupted attempt stop once their pending request settles
    const attemptRef = useRef(0);

    useEffect(
      () => () => {
        attemptRef.current += 1;
      },
      [],
    );

    useEffect(() => {
      let isCancelled = false;
      void api
        .getOpenProjects()
        .then((openProjects) => {
          if (!isCancelled) {
            setProjects(openProjects);
          }
        })
        .catch(() => undefined);
      return () => {
        isCancelled = true;
      };
    }, [api]);

    useEffect(() => {
      const updateSuggestions = async () => {
        if (!projectPath) {
          setSuggestions([]);
          setIsValidPath(false);
          return;
        }
        if (showSuggestions) {
          const paths = await api.getFilePathSuggestions(projectPath, true);
          setSuggestions(paths.filter((path) => !projects.some((project) => project.baseDir === path)));
        } else {
          setSuggestions([]);
        }
        const isValid = await api.isProjectPath(projectPath);
        setIsValidPath(isValid);
      };

      void updateSuggestions();
    }, [projectPath, showSuggestions, projects, api]);

    useEffect(() => {
      const updateDestinationSuggestions = async () => {
        if (!cloneDestination || !showDestinationSuggestions) {
          setDestinationSuggestions([]);
          return;
        }
        setDestinationSuggestions(await api.getFilePathSuggestions(cloneDestination, true));
      };

      void updateDestinationSuggestions();
    }, [cloneDestination, showDestinationSuggestions, api]);

    const isProjectAlreadyOpen = projects.some((project) => project.baseDir === projectPath);
    const isRepoUrlValid = isValidRepositoryUrl(repositoryUrl);
    const activeProject = projects.find((project) => project.active) ?? projects[0];
    const canOpenSelectedProject = !!projectPath.trim() && isValidPath && !isProjectAlreadyOpen;
    const isReadyToProceed = !!activeProject || canOpenSelectedProject;

    useEffect(() => {
      onReadyChange(isReadyToProceed);
    }, [isReadyToProceed, onReadyChange]);

    const openProject = useCallback(
      async (baseDir: string): Promise<boolean> => {
        onBusyChange(true);
        setOpening(true);
        try {
          const updatedProjects = await api.addOpenProject(baseDir);
          const project = updatedProjects.find((p) => compareBaseDirs(p.baseDir, baseDir));
          if (!project) {
            throw new Error('Project was not opened');
          }
          await api.startProject(project.baseDir);
          setProjects(updatedProjects);
          setShowAddAnother(false);
          setProjectPath('');
          onProjectOpened(project.baseDir);
          return true;
        } catch {
          showErrorNotification(t('onboarding.project.openFailed'));
          return false;
        } finally {
          onBusyChange(false);
          setOpening(false);
        }
      },
      [api, onBusyChange, onProjectOpened, t],
    );

    const requestOpenProject = useCallback(
      async (baseDir: string, attempt: number): Promise<boolean> => {
        if (isChecking || attempt !== attemptRef.current) {
          return false;
        }
        setIsChecking(true);
        setCheckError(false);
        onBusyChange(true);
        try {
          const inventory = await api.checkProject(baseDir);
          if (attempt !== attemptRef.current) {
            return false;
          }
          if (inventory.agents.length || inventory.mcpServers.length || inventory.extensions.length) {
            setPendingTrust({ path: baseDir, inventory });
            return false;
          }
          return await openProject(baseDir);
        } catch {
          if (attempt === attemptRef.current) {
            setCheckError(true);
          }
          return false;
        } finally {
          setIsChecking(false);
          onBusyChange(false);
        }
      },
      [api, isChecking, onBusyChange, openProject],
    );

    const handleSelectProject = useCallback(async () => {
      try {
        const result = await api.showOpenDialog({
          properties: ['openDirectory'],
        });

        if (!result.canceled && result.filePaths.length > 0) {
          setShowSuggestions(false);
          setProjectPath(result.filePaths[0]);
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Error selecting project:', error);
      }
    }, [api]);

    const handleSelectCloneDestination = useCallback(async () => {
      try {
        const result = await api.showOpenDialog({
          properties: ['openDirectory'],
        });

        if (!result.canceled && result.filePaths.length > 0) {
          setShowDestinationSuggestions(false);
          localStorage.setItem(CLONE_DESTINATION_STORAGE_KEY, result.filePaths[0]);
          setCloneDestination(result.filePaths[0]);
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Error selecting clone destination:', error);
      }
    }, [api]);

    const handleProjectPathChange = (value: string, isFromSuggestion: boolean) => {
      setShowSuggestions(!isFromSuggestion);
      setProjectPath(value);
    };

    const handleCloneDestinationChange = (value: string, isFromSuggestion: boolean) => {
      setShowDestinationSuggestions(!isFromSuggestion);
      if (value.trim()) {
        localStorage.setItem(CLONE_DESTINATION_STORAGE_KEY, value);
      } else {
        localStorage.removeItem(CLONE_DESTINATION_STORAGE_KEY);
      }
      setCloneDestination(value);
    };

    const handleRepositoryUrlChange = (e: ChangeEvent<HTMLInputElement>) => {
      setRepositoryUrl(e.target.value);
    };

    const handleModeChange = (tabId: string) => {
      setMode(tabId as OpenProjectMode);
    };

    const handleCloneProject = async () => {
      if (!isRepoUrlValid || isCloning) {
        return;
      }
      const attempt = ++attemptRef.current;
      setIsCloning(true);
      setCloneError(null);
      onBusyChange(true);
      try {
        const clonedPath = await api.cloneProject(repositoryUrl.trim(), cloneDestination.trim() || undefined);
        if (attempt === attemptRef.current) {
          setIsCloning(false);
          await requestOpenProject(clonedPath, attempt);
        }
      } catch (error) {
        if (attempt === attemptRef.current) {
          setCloneError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        setIsCloning(false);
        onBusyChange(false);
      }
    };

    const handleCancelClone = () => {
      attemptRef.current += 1;
      setIsCloning(false);
      onBusyChange(false);
      api.cancelCloneProject().catch((error) => {
        // eslint-disable-next-line no-console
        console.error('Failed to cancel cloning:', error);
      });
    };

    const openSelectedProject = useCallback(async (): Promise<boolean> => {
      if (!canOpenSelectedProject) {
        return true;
      }
      if (isChecking) {
        return false;
      }
      const attempt = ++attemptRef.current;
      return requestOpenProject(projectPath, attempt);
    }, [canOpenSelectedProject, isChecking, projectPath, requestOpenProject]);

    useImperativeHandle(ref, () => ({ openSelectedProject }), [openSelectedProject]);

    const handleTrust = () => {
      if (pendingTrust) {
        const targetPath = pendingTrust.path;
        setPendingTrust(null);
        void openProject(targetPath);
      }
    };

    const handleCancelTrust = () => {
      setPendingTrust(null);
    };

    const handleShowAddAnother = () => {
      setShowAddAnother(true);
    };

    const tabs = [
      { id: OpenProjectMode.Open, label: t('dialogs.openLocalProject') },
      { id: OpenProjectMode.Clone, label: t('dialogs.cloneFromGit') },
    ];

    const isCloneDisabled = !isRepoUrlValid || isCloning || isChecking;
    const showPicker = !activeProject || showAddAnother;

    return (
      <div className="space-y-4">
        {activeProject && (
          <div className="flex items-center justify-between gap-4 p-4 rounded-lg bg-success-subtle border border-success-emphasis">
            <div className="flex items-center gap-3 min-w-0">
              <HiCheckCircle className="w-6 h-6 text-success flex-shrink-0" />
              <p className="text-sm text-success-light truncate">{t('onboarding.project.ready', { path: activeProject.baseDir })}</p>
            </div>
            {allowAdditionalProject && !showAddAnother && (
              <Button variant="outline" size="sm" className="gap-2 flex-shrink-0" onClick={handleShowAddAnother} disabled={opening}>
                <HiOutlineFolderOpen className="w-4 h-4" />
                {t('common.openProject')}
              </Button>
            )}
          </div>
        )}

        {showPicker && (
          <>
            {!activeProject && <p className="text-sm text-text-tertiary">{t('onboarding.project.description')}</p>}

            <div className="p-5 rounded-lg bg-bg-secondary border border-border-default space-y-4">
              {checkError && (
                <div role="alert" className="text-error text-sm">
                  {t('projectTrust.checkFailed')}
                </div>
              )}

              <Tabs tabs={tabs} activeTabId={mode} onTabChange={handleModeChange} />

              {mode === OpenProjectMode.Open && (
                <div className="space-y-3">
                  <AutocompletionInput
                    value={projectPath}
                    suggestions={suggestions}
                    onChange={handleProjectPathChange}
                    placeholder={t('dialogs.projectPathPlaceholder')}
                    inputClassName="pr-10 p-2 rounded"
                    rightElement={
                      api.isOpenDialogSupported() && (
                        <IconButton
                          onClick={handleSelectProject}
                          className="p-1.5 rounded-md hover:bg-bg-tertiary-strong transition-colors"
                          tooltip={t('dialogs.browseFoldersTooltip')}
                          icon={<FaFolder className="w-4 h-4" />}
                          data-testid="browse-folder-button"
                        />
                      )
                    }
                    onSubmit={onRequestNext}
                  />

                  {isProjectAlreadyOpen && <div className="text-error text-2xs px-1">{t('dialogs.projectAlreadyOpenWarning')}</div>}
                  {!isValidPath && projectPath.length > 0 && <div className="text-error text-2xs px-1">{t('dialogs.cantOpenProject')}</div>}
                </div>
              )}

              {mode === OpenProjectMode.Clone && (
                <div className="space-y-3">
                  {isCloning ? (
                    <div className="flex items-center justify-between gap-4 py-4 px-2">
                      <div className="flex items-center gap-3">
                        <CgSpinner className="w-5 h-5 animate-spin text-text-secondary" />
                        <span className="text-sm text-text-primary">{t('dialogs.cloningProject')}</span>
                      </div>
                      <Button variant="outline" size="sm" onClick={handleCancelClone}>
                        {t('common.cancel')}
                      </Button>
                    </div>
                  ) : (
                    <>
                      <Input
                        label={t('dialogs.repositoryUrlLabel')}
                        value={repositoryUrl}
                        onChange={handleRepositoryUrlChange}
                        placeholder={t('dialogs.repositoryUrlPlaceholder')}
                        className="bg-bg-primary-light-strong border border-bg-tertiary-strong focus:border-border-default focus:ring-1 focus:ring-border-default"
                        data-testid="repository-url-input"
                      />
                      <AutocompletionInput
                        label={t('dialogs.cloneDestinationLabel')}
                        value={cloneDestination}
                        suggestions={destinationSuggestions}
                        onChange={handleCloneDestinationChange}
                        placeholder={t('dialogs.cloneDestinationPlaceholder')}
                        inputClassName="p-2 rounded"
                        rightElement={
                          api.isOpenDialogSupported() && (
                            <IconButton
                              onClick={handleSelectCloneDestination}
                              className="p-1.5 rounded-md hover:bg-bg-tertiary-strong transition-colors"
                              tooltip={t('dialogs.browseFoldersTooltip')}
                              icon={<FaFolder className="w-4 h-4" />}
                            />
                          )
                        }
                      />

                      {cloneError && (
                        <div className="text-error text-2xs px-1 break-words" data-testid="clone-error">
                          {t('dialogs.cloneProjectFailed')}
                          {cloneError ? `: ${cloneError}` : ''}
                        </div>
                      )}

                      <div className="flex justify-end">
                        <Button onClick={handleCloneProject} disabled={isCloneDisabled}>
                          {isChecking ? t('common.loading') : t('common.clone')}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {pendingTrust && (
          <ProjectTrustDialog projectPath={pendingTrust.path} inventory={pendingTrust.inventory} onTrust={handleTrust} onCancel={handleCancelTrust} />
        )}
      </div>
    );
  },
);

OnboardingProjectStep.displayName = 'OnboardingProjectStep';
