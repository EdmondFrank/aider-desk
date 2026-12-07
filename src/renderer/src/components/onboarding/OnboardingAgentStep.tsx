import { useMemo } from 'react';
import { AgentProfile, Model, SettingsData } from '@common/types';
import { DEFAULT_AGENT_PROFILE, DEFAULT_AGENT_PROFILES, getProviderModelId } from '@common/agent';
import { useTranslation } from 'react-i18next';

import { ContextManagementSection } from '../settings/ContextManagementSection';
import { Section } from '../common/Section';
import { Checkbox } from '../common/Checkbox';
import { InfoIcon } from '../common/InfoIcon';
import { ModelSelectorWrapper } from '../common/ModelSelectorWrapper';

import { ModelSelector } from '@/components/ModelSelector';
import { useModelProviders } from '@/contexts/ModelProviderContext';
import { showErrorNotification } from '@/utils/notifications';

type Props = {
  settings: SettingsData;
  setSettings: (settings: SettingsData) => void;
  agentProfiles: AgentProfile[];
  setAgentProfiles: (profiles: AgentProfile[]) => void;
};

export const OnboardingAgentStep = ({ settings, setSettings, agentProfiles, setAgentProfiles }: Props) => {
  const { t } = useTranslation();
  const { models, providers } = useModelProviders();

  const defaultProfile = agentProfiles.find((profile) => profile.id === DEFAULT_AGENT_PROFILE.id) || DEFAULT_AGENT_PROFILE;
  const currentModelId = `${defaultProfile.provider}/${defaultProfile.model}`;

  const agentModels = useMemo(() => {
    const agentModelsList = [...models];

    if (currentModelId) {
      const existingModel = agentModelsList.find((model) => getProviderModelId(model) === currentModelId);
      if (!existingModel) {
        const [providerId, ...modelNameParts] = currentModelId.split('/');
        const modelId = modelNameParts.join('/');
        if (providerId && modelId) {
          const customModel: Model = {
            id: modelId,
            providerId: providerId,
          };
          agentModelsList.unshift(customModel);
        }
      }
    }
    return agentModelsList;
  }, [currentModelId, models]);

  const handleModelChange = (model: Model | null) => {
    if (!model) {
      return;
    }

    const selectedModelId = getProviderModelId(model);
    const provider = providers.find((p) => p.id === model.providerId);
    if (!provider) {
      showErrorNotification(
        t('modelSelector.providerNotConfigured', {
          provider: model.providerId,
          providers: providers.map((p) => p.id).join(', '),
        }),
      );
      return;
    }

    setAgentProfiles(
      agentProfiles.map((profile) =>
        DEFAULT_AGENT_PROFILES.some((defaultProfileDef) => defaultProfileDef.id === profile.id)
          ? { ...profile, provider: model.providerId, model: model.id }
          : profile,
      ),
    );
    setSettings({
      ...settings,
      preferredModels: [...new Set([selectedModelId, ...settings.preferredModels])],
    });
  };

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

  return (
    <div className="space-y-5 flex flex-col">
      <Section title={t('onboarding.agent.mainModelTitle')}>
        <div className="px-4 py-5">
          <div className="w-full p-2 bg-bg-secondary-light border-2 border-border-default rounded focus-within:outline-none focus-within:border-border-light">
            <ModelSelector
              className="w-full justify-between"
              models={agentModels}
              selectedModelId={currentModelId}
              onChange={handleModelChange}
              preferredModelIds={settings.preferredModels || []}
              removePreferredModel={(modelId: string) =>
                setSettings({
                  ...settings,
                  preferredModels: settings.preferredModels.filter((preferred) => preferred !== modelId),
                })
              }
              providers={providers}
            />
          </div>
        </div>
      </Section>

      <Section title={t('settings.tasks.auxiliaryModelsTitle')}>
        <div className="px-4 py-3 pt-4">
          <div className="text-2xs text-text-muted mb-4">{t('settings.tasks.auxiliaryModelsDescription')}</div>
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
        </div>
      </Section>

      <ContextManagementSection settings={settings} setSettings={setSettings} />
    </div>
  );
};
