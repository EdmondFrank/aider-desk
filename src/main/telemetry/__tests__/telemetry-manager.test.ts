import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DEFAULT_AGENT_PROFILE } from '@common/agent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TelemetryManager } from '../telemetry-manager';

import type { ModelManager } from '@/models/model-manager';

import { Store } from '@/store';

const { shutdownOpenTelemetry, shutdownPostHog, identify, capture, config } = vi.hoisted(() => ({
  shutdownOpenTelemetry: vi.fn<() => Promise<void>>(),
  shutdownPostHog: vi.fn<() => Promise<void>>(),
  identify: vi.fn(),
  capture: vi.fn(),
  config: { publicApiKey: '' },
}));

vi.mock('../open-telemetry', () => ({ shutdownOpenTelemetry }));
vi.mock('posthog-node', () => ({
  PostHog: vi.fn(
    class {
      shutdown = shutdownPostHog;
      identify = identify;
      capture = capture;
    },
  ),
}));
vi.mock('@/constants', () => ({
  get POSTHOG_PUBLIC_API_KEY() {
    return config.publicApiKey;
  },
  POSTHOG_HOST: 'https://us.i.posthog.com',
  APP_TYPE: 'test',
  PRODUCT_TELEMETRY_DISTINCT_ID: 'product',
  isLiteFork: () => false,
}));
vi.mock('@/app', () => ({ getElectronApp: vi.fn(), getAppVersion: vi.fn(() => 'test-version') }));
vi.mock('@/utils', () => ({ getDefaultProjectSettings: vi.fn() }));
vi.mock('@/logger', () => ({ default: { info: vi.fn(), error: vi.fn() } }));

const createManager = () => new TelemetryManager({ getUserId: () => 'test-user' } as Store, {} as ModelManager);

describe('TelemetryManager tracing cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.publicApiKey = '';
    shutdownOpenTelemetry.mockResolvedValue(undefined);
    shutdownPostHog.mockResolvedValue(undefined);
  });

  it('flushes tracing when product analytics is not configured', async () => {
    const manager = createManager();
    await manager.init();

    await manager.destroy();

    expect(shutdownOpenTelemetry).toHaveBeenCalledOnce();
    expect(shutdownPostHog).not.toHaveBeenCalled();
  });

  it('flushes tracing even if product analytics shutdown fails', async () => {
    config.publicApiKey = 'product-key';
    const manager = createManager();
    await manager.init();
    const error = new Error('PostHog shutdown failed');
    shutdownPostHog.mockRejectedValue(error);

    await expect(manager.destroy()).rejects.toThrow(error);

    expect(shutdownOpenTelemetry).toHaveBeenCalledOnce();
  });

  it('does not initialize tracing when destroyed before initialization', async () => {
    await createManager().destroy();

    expect(shutdownOpenTelemetry).not.toHaveBeenCalled();
  });

  it('waits for trace flushing before destruction finishes', async () => {
    let finish!: () => void;
    shutdownOpenTelemetry.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const manager = createManager();
    await manager.init();
    const finished = vi.fn();

    const pending = manager.destroy().then(finished);
    await vi.waitFor(() => expect(shutdownOpenTelemetry).toHaveBeenCalledOnce());
    expect(finished).not.toHaveBeenCalled();
    finish();
    await pending;
    expect(finished).toHaveBeenCalledOnce();
  });
});

describe('TelemetryManager onboarding and activation', () => {
  const appProperties = { os: process.platform, appVersion: 'test-version' };
  let dataDir: string;
  let now: number;

  const boot = async () => {
    const store = new Store();
    await store.init(dataDir);
    vi.spyOn(store, 'getSettings').mockReturnValue({ ...store.getSettings(), telemetryEnabled: true });
    const modelManager = { getProviders: () => [{ id: 'private-provider-id', provider: { name: 'anthropic' } }] } as ModelManager;
    const manager = new TelemetryManager(store, modelManager);
    await manager.init();
    const distinctId = store.getUserId();
    return { manager, store, distinctId };
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    config.publicApiKey = 'product-key';
    shutdownPostHog.mockResolvedValue(undefined);
    shutdownOpenTelemetry.mockResolvedValue(undefined);
    dataDir = await mkdtemp(join(tmpdir(), 'aiderdesk-activation-'));
    now = 100_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dataDir, { recursive: true, force: true });
  });

  it('records each milestone once across independent stores and managers', async () => {
    const first = await boot();
    now += 10_000;
    first.manager.captureFirstProjectAdded();
    first.manager.captureFirstProviderConfigured('anthropic');
    first.manager.captureProjectOpened(1);
    await first.manager.destroy();

    const second = await boot();
    now += 5_000;
    const profile = { ...DEFAULT_AGENT_PROFILE, provider: 'private-provider-id', model: 'test-model' };
    second.manager.captureAgentRun(profile);
    await second.manager.destroy();

    const third = await boot();
    third.manager.captureFirstProjectAdded();
    third.manager.captureFirstProviderConfigured('openai');
    third.manager.captureAgentRun(profile);
    await third.manager.destroy();

    const events = capture.mock.calls.map(([event]) => event);
    expect(first.distinctId).toBe(third.distinctId);
    expect(events.filter(({ event }) => event === 'project-first-added')).toEqual([
      { distinctId: first.distinctId, event: 'project-first-added', properties: { ...appProperties, timeSinceFirstLaunchSeconds: 10 } },
    ]);
    expect(events.filter(({ event }) => event === 'provider-configured')).toEqual([
      { distinctId: first.distinctId, event: 'provider-configured', properties: { ...appProperties, provider: 'anthropic' } },
    ]);
    expect(events.filter(({ event }) => event === 'agent-first-run')).toEqual([
      {
        distinctId: first.distinctId,
        event: 'agent-first-run',
        properties: { ...appProperties, timeSinceFirstLaunchSeconds: 15, timeSinceProjectAddedSeconds: 5, provider: 'anthropic', model: 'test-model' },
      },
    ]);
    expect(events.filter(({ event }) => event === 'agent-run')).toHaveLength(2);
    expect(events).toContainEqual({ distinctId: first.distinctId, event: 'project-opened', properties: { ...appProperties, count: 1 } });
    expect(events).toContainEqual({
      distinctId: first.distinctId,
      event: 'agent-run',
      properties: expect.objectContaining(appProperties),
    });
  });

  it('records only the allowed wizard properties and does not report a finished wizard as abandoned', async () => {
    const { manager, distinctId } = await boot();
    manager.trackOnboarding({ type: 'start' });
    manager.trackOnboarding({ type: 'start' });
    manager.trackOnboarding({ type: 'path', path: 'aider' });
    manager.trackOnboarding({ type: 'step', step: 6, direction: 'back' });
    manager.trackOnboarding({ type: 'providerAdded', provider: '/private/path' });
    manager.trackOnboarding({ type: 'providerAdded', provider: 'anthropic', verified: true, apiKey: 'not collected' });
    manager.trackOnboarding({ type: 'providerSkipped' });
    now += 12_500;
    manager.captureOnboardingFinished('aider');
    await manager.destroy();

    expect(capture.mock.calls.map(([{ event, properties }]) => [event, properties])).toEqual([
      ['onboarding-started', appProperties],
      ['onboarding-path-selected', { path: 'aider' }],
      ['onboarding-step-completed', { step: 6, stepName: 'openProject', direction: 'back' }],
      ['onboarding-provider-added', { provider: 'anthropic', verified: true }],
      ['onboarding-provider-skipped', undefined],
      ['onboarding-step-completed', { step: 7, stepName: 'finish', direction: 'forward' }],
      ['onboarding-finished', { path: 'aider', providerConfigured: true, durationSeconds: 12 }],
    ]);
    expect(capture.mock.calls.every(([event]) => event.distinctId === distinctId)).toBe(true);
  });

  it('reports the current wizard step exactly once before flushing PostHog', async () => {
    const { manager, distinctId } = await boot();
    manager.trackOnboarding({ type: 'start' });
    manager.trackOnboarding({ type: 'step', step: 1, direction: 'forward' });
    manager.trackOnboarding({ type: 'step', step: 2, direction: 'forward' });
    await manager.destroy();
    await manager.destroy();

    expect(capture.mock.calls.map(([event]) => event).filter(({ event }) => event === 'onboarding-abandoned')).toEqual([
      { distinctId, event: 'onboarding-abandoned', properties: { lastStep: 3 } },
    ]);
    expect(capture.mock.invocationCallOrder.at(-1)).toBeLessThan(shutdownPostHog.mock.invocationCallOrder[0]);
  });

  it('sends wizard events even while opted out, but not other events, and does not replay milestones after opt-in', async () => {
    const { manager, store } = await boot();
    const defaults = store.getSettings();
    vi.spyOn(store, 'getSettings').mockReturnValue({ ...defaults, telemetryEnabled: false });
    manager.trackOnboarding({ type: 'start' });
    manager.trackOnboarding({ type: 'providerSkipped' });
    manager.captureFirstProjectAdded();
    manager.captureFirstProviderConfigured('anthropic');
    manager.captureAgentRun(DEFAULT_AGENT_PROFILE);
    await manager.destroy();
    expect(capture.mock.calls.map(([{ event }]) => event)).toEqual(['onboarding-started', 'onboarding-provider-skipped', 'onboarding-abandoned']);

    const restarted = await boot();
    restarted.manager.captureFirstProjectAdded();
    restarted.manager.captureFirstProviderConfigured('anthropic');
    restarted.manager.captureAgentRun(DEFAULT_AGENT_PROFILE);
    await restarted.manager.destroy();
    expect(capture.mock.calls.filter(([{ event }]) => !event.startsWith('onboarding-')).map(([{ event }]) => event)).toEqual(['agent-run']);
  });
});
