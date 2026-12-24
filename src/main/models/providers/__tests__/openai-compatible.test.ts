import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleProvider } from '@common/agent';
import { Model, ProviderProfile, ReasoningEffort, SettingsData } from '@common/types';

const mockCreateOpenAI = vi.fn();
const mockOpenAiResponses = vi.fn();
const mockCreateOpenAICompatible = vi.fn();
const mockCompatibleModel = vi.fn();

vi.mock('@ai-sdk/openai', () => ({
  createOpenAI: (...args: unknown[]) => {
    mockCreateOpenAI(...args);
    return { responses: mockOpenAiResponses };
  },
}));

vi.mock('@ai-sdk/openai-compatible', () => ({
  createOpenAICompatible: (...args: unknown[]) => {
    mockCreateOpenAICompatible(...args);
    return mockCompatibleModel;
  },
}));

vi.mock('@/logger');
vi.mock('@/utils', () => ({
  getEffectiveEnvironmentVariable: vi.fn(),
}));
vi.mock('@/models/utils', () => ({
  syncProviderTlsRule: vi.fn(),
}));

import { openaiCompatibleProviderStrategy } from '../openai-compatible';

const createProfile = (overrides: Partial<OpenAiCompatibleProvider> = {}): ProviderProfile => ({
  id: 'compatible-profile',
  provider: {
    name: 'openai-compatible',
    apiKey: 'test-key',
    baseUrl: 'https://gateway.example/v1',
    ...overrides,
  } as OpenAiCompatibleProvider,
});

const settings = {} as SettingsData;

describe('openai-compatible provider Responses API support', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOpenAiResponses.mockReturnValue('responses-model');
    mockCompatibleModel.mockReturnValue('compatible-model');
  });

  it('uses chat completions by default', async () => {
    const result = await openaiCompatibleProviderStrategy.createLlm(createProfile(), { id: 'model-a', providerId: 'compatible-profile' }, settings, '/project');

    expect(result).toBe('compatible-model');
    expect(mockCreateOpenAICompatible).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: 'test-key',
        baseURL: 'https://gateway.example/v1',
      }),
    );
    expect(mockCreateOpenAI).not.toHaveBeenCalled();
  });

  it('uses the Responses API when enabled', async () => {
    const result = await openaiCompatibleProviderStrategy.createLlm(
      createProfile({ useResponsesApi: true }),
      { id: 'model-a', providerId: 'compatible-profile' },
      settings,
      '/project',
    );

    expect(result).toBe('responses-model');
    expect(mockCreateOpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: 'test-key',
        baseURL: 'https://gateway.example/v1',
      }),
    );
    expect(mockOpenAiResponses).toHaveBeenCalledWith('model-a');
    expect(mockCreateOpenAICompatible).not.toHaveBeenCalled();
  });

  it('respects a per-model useResponsesApi override', async () => {
    const model: Model = { id: 'model-a', providerId: 'compatible-profile', providerOverrides: { useResponsesApi: true } };

    await openaiCompatibleProviderStrategy.createLlm(createProfile(), model, settings, '/project');

    expect(mockOpenAiResponses).toHaveBeenCalledWith('model-a');
    expect(mockCreateOpenAICompatible).not.toHaveBeenCalled();
  });

  it('sends provider options under the openai key in Responses API mode', () => {
    const profile = createProfile({ reasoningEffort: ReasoningEffort.High, useResponsesApi: true });

    const options = openaiCompatibleProviderStrategy.getProviderOptions?.(profile.provider, { id: 'model-a', providerId: profile.id }, undefined);

    expect(options).toEqual({ openai: { reasoningEffort: 'high' } });
  });

  it('sends provider options under the provider name in Chat Completions mode', () => {
    const profile = createProfile({ reasoningEffort: ReasoningEffort.High });

    const options = openaiCompatibleProviderStrategy.getProviderOptions?.(profile.provider, { id: 'model-a', providerId: profile.id }, undefined);

    expect(options).toEqual({ 'openai-compatible': { reasoningEffort: 'high' } });
  });
});
