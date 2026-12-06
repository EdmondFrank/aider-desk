import { SettingsData, ContextCompactionType, Model } from '@common/types';
import { useTranslation } from 'react-i18next';
import { getProviderModelId } from '@common/agent';

import { Section } from '../common/Section';
import { InfoIcon } from '../common/InfoIcon';
import { Slider } from '../common/Slider';
import { ModelSelectorWrapper } from '../common/ModelSelectorWrapper';

import { Input } from '@/components/common/Input';
import { Tooltip } from '@/components/ui/Tooltip';

type Props = {
  settings: SettingsData;
  setSettings: (settings: SettingsData) => void;
};

export const ContextManagementSection = ({ settings, setSettings }: Props) => {
  const { t } = useTranslation();

  const handleCompactingThresholdPercentageChange = (value: number) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        contextCompactingThreshold: {
          ...settings.taskSettings.contextCompactingThreshold,
          percentage: Math.round(value),
        },
      },
    });
  };

  const handleCompactingThresholdTokensChange = (value: string) => {
    if (value.trim() === '') {
      setSettings({
        ...settings,
        taskSettings: {
          ...settings.taskSettings,
          contextCompactingThreshold: {
            ...settings.taskSettings.contextCompactingThreshold,
            tokens: undefined,
          },
        },
      });
      return;
    }
    const numValue = parseInt(value, 10);
    if (isNaN(numValue) || numValue < 0) {
      return;
    }
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        contextCompactingThreshold: {
          ...settings.taskSettings.contextCompactingThreshold,
          tokens: numValue > 0 ? numValue : undefined,
        },
      },
    });
  };

  const handleCompactionTypeChange = (value: ContextCompactionType) => {
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        contextCompactionType: value,
      },
    });
  };

  const handleContextModelChange = (model: Model | null) => {
    const modelKey = settings.taskSettings.contextCompactionType === ContextCompactionType.Handoff ? 'handoffModel' : 'compactionModel';
    setSettings({
      ...settings,
      taskSettings: {
        ...settings.taskSettings,
        [modelKey]: model ? getProviderModelId(model) : null,
      },
    });
  };

  return (
    <Section id="context" title={t('settings.tasks.contextManagement')}>
      <div className="px-4 py-3 pt-4">
        <div className="text-2xs text-text-muted mb-4">{t('settings.tasks.contextCompactingThresholdLowerNote')}</div>

        <div className="flex gap-16 items-start mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <Slider
                min={0}
                max={100}
                step={1}
                value={settings.taskSettings.contextCompactingThreshold.percentage}
                onChange={handleCompactingThresholdPercentageChange}
                showValue={false}
                size="sm"
                className="flex-1"
                label={
                  <div className="flex items-center gap-1 mb-2">
                    <label className="text-xs text-text-primary font-medium">{t('settings.tasks.contextCompactingThreshold')}</label>
                    <InfoIcon tooltip={t('settings.tasks.contextCompactingThresholdTooltip')} />
                  </div>
                }
              />
              <span className="text-xs text-text-primary font-medium text-right">
                {settings.taskSettings.contextCompactingThreshold.percentage === 0
                  ? t('settings.tasks.contextCompactingThresholdOff')
                  : `${settings.taskSettings.contextCompactingThreshold.percentage}%`}
              </span>
            </div>
          </div>

          {settings.taskSettings.contextCompactingThreshold.percentage > 0 && (
            <Input
              type="text"
              inputMode="numeric"
              value={settings.taskSettings.contextCompactingThreshold.tokens || ''}
              placeholder={t('settings.tasks.contextCompactingThresholdTokensNotSet')}
              onChange={(e) => handleCompactingThresholdTokensChange(e.target.value)}
              label={
                <div className="flex items-center gap-1">
                  <label className="text-xs text-text-primary font-medium">{t('settings.tasks.contextCompactingThresholdTokens')}</label>
                  <InfoIcon tooltip={t('settings.tasks.contextCompactingThresholdTokensTooltip')} />
                </div>
              }
              wrapperClassName="flex-1"
            />
          )}
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:gap-16 items-start">
          <div className="flex-1">
            <div className="flex items-center gap-1 mb-2">
              <label className="text-xs text-text-primary font-medium">{t('settings.tasks.contextCompactionType')}</label>
              <InfoIcon tooltip={t('settings.tasks.contextCompactionTypeTooltip')} />
            </div>

            <div className="flex gap-2">
              <Tooltip content={t('settings.tasks.contextCompactionTypeCompactTooltip')}>
                <button
                  onClick={() => handleCompactionTypeChange(ContextCompactionType.Compact)}
                  className={`w-[100px] px-3 py-1.5 text-xs rounded border transition-colors ${
                    settings.taskSettings.contextCompactionType === ContextCompactionType.Compact
                      ? 'bg-bg-primary border-border-light text-text-primary'
                      : 'bg-bg-secondary border-border-default text-text-muted hover:border-border-light hover:text-text-primary'
                  }`}
                >
                  {t('settings.tasks.contextCompactionTypeCompact')}
                </button>
              </Tooltip>
              <Tooltip content={t('settings.tasks.contextCompactionTypeSmartTooltip')}>
                <button
                  onClick={() => handleCompactionTypeChange(ContextCompactionType.Smart)}
                  className={`w-[100px] px-3 py-1.5 text-xs rounded border transition-colors ${
                    settings.taskSettings.contextCompactionType === ContextCompactionType.Smart
                      ? 'bg-bg-primary border-border-light text-text-primary'
                      : 'bg-bg-secondary border-border-default text-text-muted hover:border-border-light hover:text-text-primary'
                  }`}
                >
                  {t('settings.tasks.contextCompactionTypeSmart')}
                </button>
              </Tooltip>
              <Tooltip content={t('settings.tasks.contextCompactionTypeHandoffTooltip')}>
                <button
                  onClick={() => handleCompactionTypeChange(ContextCompactionType.Handoff)}
                  className={`w-[100px] px-3 py-1.5 text-xs rounded border transition-colors ${
                    settings.taskSettings.contextCompactionType === ContextCompactionType.Handoff
                      ? 'bg-bg-primary border-border-light text-text-primary'
                      : 'bg-bg-secondary border-border-default text-text-muted hover:border-border-light hover:text-text-primary'
                  }`}
                >
                  {t('settings.tasks.contextCompactionTypeHandoff')}
                </button>
              </Tooltip>
            </div>
          </div>
          {settings.taskSettings.contextCompactionType !== ContextCompactionType.Smart && (
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-1">
                <label className="text-xs text-text-primary font-medium">
                  {t(
                    settings.taskSettings.contextCompactionType === ContextCompactionType.Handoff
                      ? 'settings.tasks.handoffModel'
                      : 'settings.tasks.compactionModel',
                  )}
                </label>
                <InfoIcon tooltip={t('settings.tasks.contextModelTooltip')} />
              </div>
              <div className="w-64 p-2 bg-bg-secondary-light border-2 border-border-default rounded focus-within:outline-none focus-within:border-border-light">
                <ModelSelectorWrapper
                  className="w-full justify-between"
                  selectedModelId={
                    (settings.taskSettings.contextCompactionType === ContextCompactionType.Handoff
                      ? settings.taskSettings.handoffModel
                      : settings.taskSettings.compactionModel) || null
                  }
                  onChange={handleContextModelChange}
                  labelOnNull={t('settings.tasks.useCurrentTaskModel')}
                  skipPreferredModelsUpdate
                  usePortal
                  popupPlacement="top"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
};
