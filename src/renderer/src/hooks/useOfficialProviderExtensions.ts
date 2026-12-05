import { useEffect, useRef, useState } from 'react';
import { AvailableExtension } from '@common/types';
import { AIDER_DESK_EXTENSIONS_REPO_URL } from '@common/extensions';
import { useTranslation } from 'react-i18next';

import { useApi } from '@/contexts/ApiContext';
import { ExtensionSource, getExtensionSource } from '@/utils/extension-source';
import { showErrorNotification, showSuccessNotification } from '@/utils/notifications';

export const useOfficialProviderExtensions = () => {
  const api = useApi();
  const { t } = useTranslation();
  const [providerExtensions, setProviderExtensions] = useState<AvailableExtension[]>([]);
  const [installedExtensionIds, setInstalledExtensionIds] = useState<Set<string>>(new Set());
  const [installingExtensionIds, setInstallingExtensionIds] = useState<Set<string>>(new Set());
  const isInstallingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [available, installed] = await Promise.all([api.getAvailableExtensions([AIDER_DESK_EXTENSIONS_REPO_URL]), api.getInstalledExtensions()]);
        if (cancelled) {
          return;
        }

        setInstalledExtensionIds(new Set(installed.map((extension) => extension.id)));
        setProviderExtensions(
          available.filter(
            (extension) => extension.capabilities?.includes('providers') && getExtensionSource(extension.repositoryUrl) === ExtensionSource.Official,
          ),
        );
      } catch (error) {
        // official extension providers are optional - log but don't block onboarding
        // eslint-disable-next-line no-console
        console.warn('[useOfficialProviderExtensions] Failed to load official provider extensions:', error);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [api]);

  const availableProviderExtensions = providerExtensions.filter((extension) => !installedExtensionIds.has(extension.id));

  const installExtension = async (extension: AvailableExtension) => {
    if (isInstallingRef.current) {
      return;
    }

    isInstallingRef.current = true;
    setInstallingExtensionIds(new Set([extension.id]));
    try {
      const result = await api.installExtension(extension.id, extension.repositoryUrl);
      if (result.success) {
        showSuccessNotification(t('onboarding.providers.extensionInstalled', { name: extension.name }));
        setInstalledExtensionIds((prev) => new Set(prev).add(extension.id));
      } else if (result.error === 'npm-not-found') {
        showErrorNotification(t('settings.extensions.errors.npmNotFound'), false);
      } else {
        showErrorNotification(t('onboarding.providers.extensionInstallFailed', { name: extension.name }));
      }
    } catch {
      showErrorNotification(t('onboarding.providers.extensionInstallFailed', { name: extension.name }));
    } finally {
      isInstallingRef.current = false;
      setInstallingExtensionIds(new Set());
    }
  };

  return {
    providerExtensions: availableProviderExtensions,
    installingExtensionIds,
    installExtension,
  };
};
