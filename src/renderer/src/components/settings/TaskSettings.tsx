import { useCallback } from 'react';
import { Mode, SettingsData, Model, WorkingMode } from '@common/types';
import { useTranslation } from 'react-i18next';
import { AiFillFolderOpen } from 'react-icons/ai';
import { IoGitBranch } from 'react-icons/io5';
import { getProviderModelId } from '@common/agent';

import { Checkbox } from '../common/Checkbox';
import { Section } from '../common/Section';
import { InfoIcon } from '../common/InfoIcon';
import { Select, Option } from '../common/Select';
import { ModelSelectorWrapper } from '../common/ModelSelectorWrapper';
import { ItemConfig, ItemSelector } from '../common/ItemSelector';
import { ChipListInput } from '../common/ChipListInput';

import { ContextManagementSection } from './ContextManagementSection';

import { useModes } from '@/hooks/useModes';
import { Input } from '@/components/common/Input';

const WORKING_MODE_ITEMS: ItemConfig<WorkingMode>[] = [
  {
    value: 'local',
    icon: AiFillFolderOpen,
    labelKey: 'workingMode.local',
    tooltipKey: 'workingModeTooltip.local',
  },
  {
    value: 'worktree',
    icon: IoGitBranch,
    labelKey: 'workingMode.worktree',
    tooltipKey: 'workingModeTooltip.worktree',
  },
];

type Props = {
  settings: SettingsData;
  setSettings: (settings: SettingsData) => void;
};

export const TaskSettings = ({ settings, setSettings }: Props) => {
  const { t } = useTranslation();

  const handleSmartTaskStateChange = (checked: boolean) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        smartTaskState: checked,
      },
    });
  };

  const handleAutoGenerateTaskNameChange = (checked: boolean) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        autoGenerateTaskName: checked,
      },
    });
  };

  const handleShowTaskStateActionsChange = (checked: boolean) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        showTaskStateActions: checked,
      },
    });
  };

  const handleAddSymlinkFolder = (folder: string) => {
    const currentFolders = settings.taskSettings.worktreeSymlinkFolders || [];
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        worktreeSymlinkFolders: [...currentFolders, folder],
      },
    });
  };

  const handleRemoveSymlinkFolder = (folder: string) => {
    const currentFolders = settings.taskSettings.worktreeSymlinkFolders || [];
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        worktreeSymlinkFolders: currentFolders.filter((f) => f !== folder),
      },
    });
  };

  const handleWorktreePostCreateCommandChange = (command: string) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        worktreePostCreateCommand: command,
      },
    });
  };

  const handleTaskNameModelChange = (model: Model | null) => {
    const modelId = model ? getProviderModelId(model) : null;
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        taskNameModel: modelId,
      },
    });
  };

  const handleTaskStateModelChange = (model: Model | null) => {
    const modelId = model ? getProviderModelId(model) : null;
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        taskStateModel: modelId,
      },
    });
  };

  const handleCommitMessageModelChange = (model: Model | null) => {
    const modelId = model ? getProviderModelId(model) : null;
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        commitMessageModel: modelId,
      },
    });
  };

  const modes = useModes();
  const taskModeOptions: Option[] = modes.map((mode) => ({ value: mode.value, label: t(mode.labelKey) }));
  const defaultTaskModeOptions: Option[] = [{ label: t('settings.tasks.defaultTaskModeLast'), value: 'last' }, ...taskModeOptions];

  const handleDefaultTaskModeChange = (mode: string) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        defaultTaskMode: mode as Mode | 'last',
      },
    });
  };

  const handleDefaultProjectModeChange = (mode: string) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        defaultProjectMode: mode as Mode,
      },
    });
  };

  const handleDefaultWorkingModeChange = useCallback(
    (mode: WorkingMode) => {
      setSettings({
        ...settings,
        taskSettings: {
          ...settings.taskSettings,
          defaultWorkingMode: mode,
        },
      });
    },
    [settings, setSettings],
  );

  const handleWorktreeBranchPrefixChange = (value: string) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        worktreeBranchPrefix: value,
      },
    });
  };

  const handleRenameBranchOnNameGenerationChange = (checked: boolean) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        renameBranchOnNameGeneration: checked,
      },
    });
  };

  return (
    <div className="space-y-6 flex flex-col">
      <Section title={t('settings.tasks.title')} className="px-4 py-5">
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-start gap-1">
              <Checkbox
                id="smart-task-state"
                checked={settings.taskSettings.smartTaskState}
                onChange={handleSmartTaskStateChange}
                label={t('settings.tasks.smartTaskState')}
              />
              <InfoIcon tooltip={t('settings.tasks.smartTaskStateTooltip')} />
            </div>
            {settings.taskSettings.smartTaskState && (
              <div className="flex items-center gap-1">
                <div className="w-64 p-2 bg-bg-secondary-light border-2 border-border-default rounded focus-within:outline-none focus-within:border-border-light">
                  <ModelSelectorWrapper
                    className="w-full justify-between"
                    selectedModelId={settings.taskSettings.taskStateModel || null}
                    onChange={handleTaskStateModelChange}
                    labelOnNull={t('settings.tasks.inheritModel')}
                    skipPreferredModelsUpdate
                  />
                </div>
                <InfoIcon tooltip={t('settings.tasks.taskStateModelTooltip')} />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-start gap-1">
              <Checkbox
                id="auto-generate-task-name"
                checked={settings.taskSettings?.autoGenerateTaskName ?? true}
                onChange={handleAutoGenerateTaskNameChange}
                label={t('settings.tasks.autoGenerateTaskName')}
              />
              <InfoIcon tooltip={t('settings.tasks.autoGenerateTaskNameTooltip')} />
            </div>
            {settings.taskSettings?.autoGenerateTaskName && (
              <div className="flex items-center gap-1">
                <div className="w-64 p-2 bg-bg-secondary-light border-2 border-border-default rounded focus-within:outline-none focus-within:border-border-light">
                  <ModelSelectorWrapper
                    className="w-full justify-between"
                    selectedModelId={settings.taskSettings.taskNameModel || null}
                    onChange={handleTaskNameModelChange}
                    labelOnNull={t('settings.tasks.inheritModel')}
                    skipPreferredModelsUpdate
                  />
                </div>
                <InfoIcon tooltip={t('settings.tasks.taskNameModelTooltip')} />
              </div>
            )}
          </div>

          <div className="flex items-start gap-1">
            <Checkbox
              id="show-task-state-actions"
              checked={settings.taskSettings?.showTaskStateActions ?? true}
              onChange={handleShowTaskStateActionsChange}
              label={t('settings.tasks.showTaskStateActions')}
            />
            <InfoIcon tooltip={t('settings.tasks.showTaskStateActionsTooltip')} />
          </div>

          <div className="flex gap-4">
            <div className="flex-1 min-w-48">
              <div className="flex items-center gap-1 mb-1">
                <label className="text-xs text-text-primary font-medium">{t('settings.tasks.defaultTaskMode')}</label>
                <InfoIcon tooltip={t('settings.tasks.defaultTaskModeTooltip')} />
              </div>
              <Select
                className="w-56"
                options={defaultTaskModeOptions}
                value={settings.taskSettings.defaultTaskMode ?? 'last'}
                onChange={handleDefaultTaskModeChange}
                size="sm"
              />
            </div>
            <div className="flex-1 min-w-48">
              <div className="flex items-center gap-1 mb-1">
                <label className="text-xs text-text-primary font-medium">{t('settings.tasks.defaultProjectMode')}</label>
                <InfoIcon tooltip={t('settings.tasks.defaultProjectModeTooltip')} />
              </div>
              <Select
                className="w-56"
                options={taskModeOptions}
                value={settings.taskSettings.defaultProjectMode ?? 'agent'}
                onChange={handleDefaultProjectModeChange}
                size="sm"
              />
            </div>
          </div>
        </div>
      </Section>

      <Section title={t('settings.tasks.auxiliaryModelsTitle')}>
        <div className="px-4 py-3 pt-4">
          <div className="text-2xs text-text-muted mb-4">{t('settings.tasks.auxiliaryModelsDescription')}</div>
          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <label className="text-xs text-text-primary font-medium">{t('settings.tasks.commitMessageModel')}</label>
              <InfoIcon tooltip={t('settings.tasks.commitMessageModelTooltip')} />
            </div>
            <div className="w-64 p-2 bg-bg-secondary-light border-2 border-border-default rounded focus-within:outline-none focus-within:border-border-light">
              <ModelSelectorWrapper
                className="w-full justify-between"
                selectedModelId={settings.taskSettings.commitMessageModel || null}
                onChange={handleCommitMessageModelChange}
                labelOnNull={t('settings.tasks.inheritModel')}
                skipPreferredModelsUpdate
              />
            </div>
          </div>
        </div>
      </Section>

      <ContextManagementSection settings={settings} setSettings={setSettings} />

      <Section id="worktree" title={t('settings.tasks.worktree')}>
        <div className="px-4 py-3 pt-4 space-y-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <label className="text-xs text-text-primary font-medium">{t('settings.tasks.defaultWorkingMode')}</label>
                <InfoIcon tooltip={t('settings.tasks.defaultWorkingModeTooltip')} />
              </div>
              <ItemSelector
                items={WORKING_MODE_ITEMS}
                selectedValue={settings.taskSettings.defaultWorkingMode || 'local'}
                onChange={handleDefaultWorkingModeChange}
                minWidth={120}
              />
            </div>

            <div className="flex flex-col gap-1 items-start">
              <Input
                value={settings.taskSettings.worktreeBranchPrefix ?? 'aider-desk/task/'}
                label={
                  <div className="flex items-center gap-1">
                    <label className="text-xs text-text-primary font-medium">{t('settings.tasks.worktreeBranchPrefix')}</label>
                    <InfoIcon tooltip={t('settings.tasks.worktreeBranchPrefixTooltip')} />
                  </div>
                }
                onChange={(e) => handleWorktreeBranchPrefixChange(e.target.value)}
                placeholder={t('settings.tasks.worktreeBranchPrefixPlaceholder')}
                size="sm"
                wrapperClassName="w-64"
              />
            </div>

            <div className="flex items-start gap-1">
              <Checkbox
                id="rename-branch-on-name-generation"
                checked={settings.taskSettings?.renameBranchOnNameGeneration ?? true}
                onChange={handleRenameBranchOnNameGenerationChange}
                label={t('settings.tasks.renameBranchOnNameGeneration')}
              />
              <InfoIcon tooltip={t('settings.tasks.renameBranchOnNameGenerationTooltip')} />
            </div>

            <div className="mt-2">
              <ChipListInput
                label={
                  <div className="flex items-center gap-1">
                    {t('settings.tasks.worktreeSymlinkFoldersLabel')}
                    <InfoIcon tooltip={t('settings.tasks.worktreeSymlinkFoldersTooltip')} />
                  </div>
                }
                items={settings.taskSettings.worktreeSymlinkFolders || []}
                onAdd={handleAddSymlinkFolder}
                onRemove={handleRemoveSymlinkFolder}
                placeholder={t('settings.tasks.symlinkFolderPlaceholder')}
                addLabel={t('settings.tasks.addSymlinkFolder')}
                removeTooltip={t('settings.tasks.removeSymlinkFolder')}
                emptyLabel={t('settings.tasks.noSymlinkFolders')}
              />
            </div>

            <div className="mt-2">
              <Input
                label={
                  <div className="flex items-center gap-1">
                    <label className="text-xs text-text-primary font-medium">{t('settings.tasks.worktreePostCreateCommandLabel')}</label>
                    <InfoIcon tooltip={t('settings.tasks.worktreePostCreateCommandTooltip')} />
                  </div>
                }
                value={settings.taskSettings.worktreePostCreateCommand || ''}
                onChange={(e) => handleWorktreePostCreateCommandChange(e.target.value)}
                placeholder={t('settings.tasks.worktreePostCreateCommandPlaceholder')}
                size="sm"
              />
            </div>
          </div>
        </div>
      </Section>
    </div>
  );
};
