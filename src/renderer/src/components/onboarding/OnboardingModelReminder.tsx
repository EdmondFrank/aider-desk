import { HiXMark } from 'react-icons/hi2';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/common/Button';
import { useModelProviders } from '@/contexts/ModelProviderContext';
import { useSaveSettings, useSettingsStore } from '@/stores/settingsStore';

type Props = {
  onOpenModelLibrary: () => void;
};

export const OnboardingModelReminder = ({ onOpenModelLibrary }: Props) => {
  const { t } = useTranslation();
  const settings = useSettingsStore((state) => state.settings);
  const saveSettings = useSaveSettings();
  const { providers, providersLoading } = useModelProviders();

  const handleDismiss = () => {
    const latestSettings = useSettingsStore.getState().settings;
    if (latestSettings?.onboardingModelReminderPending) {
      void saveSettings({ ...latestSettings, onboardingModelReminderPending: false });
    }
  };

  if (!settings?.onboardingFinished || !settings.onboardingModelReminderPending || providersLoading || providers.some((provider) => !provider.disabled)) {
    return null;
  }

  return (
    <div role="status" className="mx-2 mt-2 flex flex-wrap items-center gap-2 rounded-md border border-info-light-emphasis bg-info-subtle px-3 py-2">
      <span className="flex-1 text-sm font-medium text-text-primary">{t('onboarding.modelReminder.title')}</span>
      <Button size="sm" onClick={onOpenModelLibrary}>
        {t('projectBar.modelLibrary')}
      </Button>
      <Button size="sm" variant="text" onClick={handleDismiss} aria-label={t('onboarding.modelReminder.dismiss')}>
        <HiXMark className="size-4" />
      </Button>
    </div>
  );
};
