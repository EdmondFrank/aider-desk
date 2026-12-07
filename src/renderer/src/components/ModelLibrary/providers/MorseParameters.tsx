import { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MorseProvider } from '@common/agent';

import { Input } from '@/components/common/Input';
import { useEffectiveEnvironmentVariable } from '@/hooks/useEffectiveEnvironmentVariable';

type Props = {
  provider: MorseProvider;
  onChange: (updated: MorseProvider) => void;
};

export const MorseParameters = ({ provider, onChange }: Props) => {
  const { t } = useTranslation();

  const { apiKey } = provider;

  const { environmentVariable: morseKeyEnv } = useEffectiveEnvironmentVariable('MORSE_API_KEY');

  const handleApiKeyChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...provider, apiKey: e.target.value });
  };

  return (
    <div className="space-y-4">
      <div className="!mt-0 !mb-5">
        <a href="https://console.trymorse.ai/" target="_blank" rel="noopener noreferrer" className="text-sm text-info-light hover:underline">
          {t('morse.getApiKeyLink')}
        </a>
      </div>
      <Input
        label={t('morse.apiKey')}
        type="password"
        value={apiKey}
        onChange={handleApiKeyChange}
        placeholder={
          morseKeyEnv
            ? t('settings.agent.envVarFoundPlaceholder', {
                source: morseKeyEnv.source,
              })
            : t('settings.agent.envVarPlaceholder', {
                envVar: 'MORSE_API_KEY',
              })
        }
      />
    </div>
  );
};
