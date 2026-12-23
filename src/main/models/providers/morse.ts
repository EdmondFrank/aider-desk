import { Model, ModelModality, ProviderProfile, SettingsData } from '@common/types';
import { isMorseProvider, MorseProvider } from '@common/agent';

import { getDefaultModelInfo, getDefaultUsageReport } from './default';

import type { LanguageModel } from 'ai';

import { AIDER_DESK_TITLE, AIDER_DESK_WEBSITE } from '@/constants';
import { AiderModelMapping, LlmProviderStrategy, LoadModelsResponse } from '@/models';
import logger from '@/logger';
import { getEffectiveEnvironmentVariable } from '@/utils';

const MORSE_BASE_URL = 'https://inference.trymorse.ai/v1';

interface MorsePrice {
  prompt_micros_per_mtok?: number;
  cached_prompt_micros_per_mtok?: number;
  completion_micros_per_mtok?: number;
}

interface MorseTier {
  context_tokens?: number;
  max_output_tokens?: number;
  price?: MorsePrice;
}

interface MorseModel {
  id: string;
  input_modalities?: string[];
  tiers?: MorseTier[];
}

interface MorseModelsResponse {
  data?: MorseModel[];
}

// Prices are in micro-dollars per million tokens; convert them to dollars per token
const parsePrice = (microsPerMillionTokens: number | undefined): number | undefined => {
  if (typeof microsPerMillionTokens !== 'number' || !Number.isFinite(microsPerMillionTokens) || microsPerMillionTokens <= 0) {
    return undefined;
  }
  return microsPerMillionTokens / 1e12;
};

const MODALITY_MAP: Record<string, ModelModality> = {
  text: ModelModality.Text,
  image: ModelModality.Image,
  audio: ModelModality.Audio,
  video: ModelModality.Video,
  pdf: ModelModality.Pdf,
};

const parseModalities = (values: string[] | undefined): ModelModality[] =>
  (values ?? []).map((value) => MODALITY_MAP[value]).filter((value): value is ModelModality => value !== undefined);

const toModel = (model: MorseModel, profileId: string): Model => {
  const tier = model.tiers?.[0];
  const input = parseModalities(model.input_modalities);

  return {
    id: model.id,
    providerId: profileId,
    maxInputTokens: tier?.context_tokens,
    maxOutputTokensLimit: tier?.max_output_tokens,
    inputCostPerToken: parsePrice(tier?.price?.prompt_micros_per_mtok),
    outputCostPerToken: parsePrice(tier?.price?.completion_micros_per_mtok),
    cacheReadInputTokenCost: parsePrice(tier?.price?.cached_prompt_micros_per_mtok),
    modalities: input.length > 0 ? { input, output: [ModelModality.Text] } : undefined,
  } satisfies Model;
};

const loadMorseModels = async (profile: ProviderProfile, settings: SettingsData): Promise<LoadModelsResponse> => {
  if (!isMorseProvider(profile.provider)) {
    return { models: [], success: false };
  }

  const provider = profile.provider as MorseProvider;
  const apiKey = provider.apiKey || '';

  const apiKeyEnv = getEffectiveEnvironmentVariable('MORSE_API_KEY', settings);

  const effectiveApiKey = apiKey || apiKeyEnv?.value;

  if (!effectiveApiKey) {
    return { models: [], success: false };
  }

  try {
    const response = await fetch(`${MORSE_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${effectiveApiKey}` },
    });
    if (!response.ok) {
      const errorMsg = `Morse models API response failed: ${response.status} ${response.statusText} ${await response.text()}`;
      logger.debug(errorMsg);
      return { models: [], success: false, error: errorMsg };
    }

    const data = (await response.json()) as MorseModelsResponse;
    const models = data.data?.map((model) => toModel(model, profile.id)) || [];

    logger.info(`Loaded ${models.length} Morse models for profile ${profile.id}`);
    return { models, success: true };
  } catch (error) {
    const errorMsg = typeof error === 'string' ? error : error instanceof Error ? error.message : 'Unknown error loading Morse models';
    logger.warn('Failed to fetch Morse models via API:', error);
    return { models: [], success: false, error: errorMsg };
  }
};

const hasMorseEnvVars = (settings: SettingsData): boolean => {
  return !!getEffectiveEnvironmentVariable('MORSE_API_KEY', settings)?.value;
};

const getMorseAiderMapping = (provider: ProviderProfile, modelId: string, settings: SettingsData, projectDir: string): AiderModelMapping => {
  const morseProvider = provider.provider as MorseProvider;
  const envVars: Record<string, string> = {};

  if (morseProvider.apiKey) {
    envVars.OPENAI_API_KEY = morseProvider.apiKey;
  } else {
    const effectiveVar = getEffectiveEnvironmentVariable('MORSE_API_KEY', settings, projectDir);
    if (effectiveVar) {
      envVars.OPENAI_API_KEY = effectiveVar.value;
    }
  }

  envVars.OPENAI_API_BASE = MORSE_BASE_URL;

  return {
    modelName: `openai/${modelId}`,
    environmentVariables: envVars,
  };
};

const createMorseLlm = async (profile: ProviderProfile, model: Model, settings: SettingsData, projectDir: string): Promise<LanguageModel> => {
  const provider = profile.provider as MorseProvider;
  let apiKey = provider.apiKey;

  if (!apiKey) {
    const effectiveVar = getEffectiveEnvironmentVariable('MORSE_API_KEY', settings, projectDir);
    if (effectiveVar) {
      apiKey = effectiveVar.value;
      logger.debug(`Loaded MORSE_API_KEY from ${effectiveVar.source}`);
    }
  }

  if (!apiKey) {
    throw new Error(`API key is required for ${provider.name}. Check Providers settings or Aider environment variables (MORSE_API_KEY).`);
  }

  const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
  const compatibleProvider = createOpenAICompatible({
    name: provider.name,
    apiKey,
    baseURL: MORSE_BASE_URL,
    headers: {
      ...profile.headers,
      'HTTP-Referer': AIDER_DESK_WEBSITE,
      'X-Title': AIDER_DESK_TITLE,
    },
  });
  return compatibleProvider(model.id);
};

export const morseProviderStrategy: LlmProviderStrategy = {
  createLlm: createMorseLlm,
  getUsageReport: getDefaultUsageReport,

  loadModels: loadMorseModels,
  hasEnvVars: hasMorseEnvVars,
  getAiderMapping: getMorseAiderMapping,
  getModelInfo: getDefaultModelInfo,
};
