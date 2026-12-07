import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelModality, ProviderProfile, SettingsData } from '@common/types';

const mockGetEffectiveEnvironmentVariable = vi.fn();

vi.mock('@/utils', () => ({
  getEffectiveEnvironmentVariable: (...args: unknown[]) => mockGetEffectiveEnvironmentVariable(...args),
}));

vi.mock('@/logger');

import { morseProviderStrategy } from '../morse';

const profile = {
  id: 'morse-test',
  provider: { name: 'morse', apiKey: 'test-key' },
} as unknown as ProviderProfile;

const settings = { aider: { environmentVariables: '', options: '' } } as unknown as SettingsData;

describe('morse provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    mockGetEffectiveEnvironmentVariable.mockReset();
  });

  it('maps /v1/models metadata into Model fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'z-ai/glm-5.3-flash-uncensored',
            input_modalities: ['text', 'image'],
            tiers: [
              {
                context_tokens: 1048576,
                max_output_tokens: 131072,
                price: { prompt_micros_per_mtok: 225000, cached_prompt_micros_per_mtok: 75000, completion_micros_per_mtok: 1000000 },
              },
            ],
          },
          { id: 'bare/model' },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await morseProviderStrategy.loadModels!(profile, settings);

    expect(fetchMock).toHaveBeenCalledWith('https://inference.trymorse.ai/v1/models', { headers: { Authorization: 'Bearer test-key' } });
    expect(result.success).toBe(true);
    expect(result.models[0]).toEqual({
      id: 'z-ai/glm-5.3-flash-uncensored',
      providerId: 'morse-test',
      maxInputTokens: 1048576,
      maxOutputTokensLimit: 131072,
      inputCostPerToken: 0.000000225,
      outputCostPerToken: 0.000001,
      cacheReadInputTokenCost: 0.000000075,
      modalities: { input: [ModelModality.Text, ModelModality.Image], output: [ModelModality.Text] },
    });
    expect(result.models[1].maxInputTokens).toBeUndefined();
    expect(result.models[1].inputCostPerToken).toBeUndefined();
    expect(result.models[1].modalities).toBeUndefined();
  });

  it('detects MORSE_API_KEY from the environment', () => {
    mockGetEffectiveEnvironmentVariable.mockReturnValue({ value: 'k', source: 'env' });
    expect(morseProviderStrategy.hasEnvVars(settings)).toBe(true);
    mockGetEffectiveEnvironmentVariable.mockReturnValue(undefined);
    expect(morseProviderStrategy.hasEnvVars(settings)).toBe(false);
  });

  it('maps Aider models through the OpenAI-compatible prefix and Morse base URL', () => {
    const mapping = morseProviderStrategy.getAiderMapping(profile, 'google/gemma-4-26b-a4b-uncensored', settings, '/project');
    expect(mapping).toEqual({
      modelName: 'openai/google/gemma-4-26b-a4b-uncensored',
      environmentVariables: { OPENAI_API_KEY: 'test-key', OPENAI_API_BASE: 'https://inference.trymorse.ai/v1' },
    });
  });
});
