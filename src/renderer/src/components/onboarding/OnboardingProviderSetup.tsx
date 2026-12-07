import { useState } from 'react';
import { ProviderProfile } from '@common/types';
import { LlmProviderName } from '@common/agent';
import { useTranslation } from 'react-i18next';

import { ProviderSelection } from '@/components/ModelLibrary/ProviderSelection';
import { ProviderProfileForm } from '@/components/ModelLibrary/ProviderProfileForm';
import { useModelProviders } from '@/contexts/ModelProviderContext';
import { showErrorNotification } from '@/utils/notifications';
import { ProviderHeader } from '@/components/ModelLibrary/ProviderHeader';

const COLLAPSED_PROVIDERS: LlmProviderName[] = ['openai', 'anthropic', 'gemini', 'openrouter', 'opencode-go', 'requesty', 'ollama'];

type Props = {
  onProviderAdded: (provider: string) => void;
  onBusyChange: (busy: boolean) => void;
};

export const OnboardingProviderSetup = ({ onProviderAdded, onBusyChange }: Props) => {
  const { t } = useTranslation();
  const { providers, saveProvider, deleteProvider, errors: providerErrors } = useModelProviders();
  const [configuringProvider, setConfiguringProvider] = useState<LlmProviderName | null>(null);
  const [editingProfile, setEditingProfile] = useState<ProviderProfile | undefined>(undefined);
  const [showProviderSelection, setShowProviderSelection] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleAddProvider = () => {
    setShowProviderSelection(true);
    setEditingProfile(undefined);
  };

  const handleSelectProvider = (provider: LlmProviderName) => {
    setConfiguringProvider(provider);
    setShowProviderSelection(false);
  };

  const handleEditProfile = (profile: ProviderProfile) => {
    setEditingProfile(profile);
    setConfiguringProvider(profile.provider.name);
  };

  const handleDeleteProfile = async (profile: ProviderProfile) => {
    await deleteProvider(profile.id);
  };

  const handleCancelConfigure = () => {
    setConfiguringProvider(null);
    setEditingProfile(undefined);
    setShowProviderSelection(false);
  };

  const handleCancelSave = () => {
    if (!isSaving) {
      handleCancelConfigure();
    }
  };

  const handleSaveProfile = async (profile: ProviderProfile) => {
    if (isSaving) {
      return;
    }

    setIsSaving(true);
    onBusyChange(true);
    try {
      await saveProvider(profile);
      if (!editingProfile) {
        onProviderAdded(profile.provider.name);
      }
      handleCancelConfigure();
    } catch {
      showErrorNotification(t('settings.saveError'));
    } finally {
      setIsSaving(false);
      onBusyChange(false);
    }
  };

  // Show provider configuration form
  if (configuringProvider) {
    return (
      <div className="border border-border-default-dark rounded-md">
        <ProviderProfileForm
          provider={configuringProvider}
          editProfile={editingProfile}
          providers={providers}
          onSave={handleSaveProfile}
          onCancel={handleCancelSave}
        />
      </div>
    );
  }

  // Show provider selection when adding new provider
  if (showProviderSelection || providers.length === 0) {
    return (
      <div className="space-y-6">
        <ProviderSelection
          onSelectProvider={handleSelectProvider}
          onCancel={providers.length === 0 ? undefined : handleCancelConfigure}
          showTitle={providers.length > 0}
          collapsedProviders={COLLAPSED_PROVIDERS}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ProviderHeader
        providers={providers}
        providerErrors={providerErrors}
        selectedProfileIds={[]}
        onToggleSelect={() => {}}
        onAddProvider={handleAddProvider}
        onEditProfile={handleEditProfile}
        onDeleteProfile={handleDeleteProfile}
      />
    </div>
  );
};
