import { PostHog } from 'posthog-node';
import { AgentProfile, AIDER_MODES, Mode, SettingsData, TaskData } from '@common/types';
import { extractProviderModel } from '@common/utils';
import { AVAILABLE_PROVIDERS } from '@common/agent';
import { ONBOARDING_STEP_NAMES, OnboardingPath } from '@common/onboarding';
import { z } from 'zod';

import type { Task } from '@/task/task';
import type { ModelManager } from '@/models/model-manager';

import { Store } from '@/store';
import logger from '@/logger';
import { POSTHOG_PUBLIC_API_KEY, POSTHOG_HOST, APP_TYPE, PRODUCT_TELEMETRY_DISTINCT_ID } from '@/constants';
import { getAppVersion } from '@/app';

const onboardingActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('step'), step: z.number().int().min(1).max(ONBOARDING_STEP_NAMES.length), direction: z.enum(['forward', 'back']) }),
  z.object({ type: z.literal('path'), path: z.enum(['aider', 'agent']) }),
  z.object({ type: z.literal('providerAdded'), provider: z.enum(AVAILABLE_PROVIDERS), verified: z.boolean().optional() }),
  z.object({ type: z.literal('providerSkipped') }),
]);

const appProperties = () => ({ os: process.platform, appVersion: getAppVersion() });
const elapsedSeconds = (from: number, to: number) => Math.max(0, Math.floor((to - from) / 1000));

export class TelemetryManager {
  private readonly store: Store;
  private readonly distinctId: string;
  private client?: PostHog;
  private onboarding?: { startedAt: number; lastStep: number };
  private openTelemetry?: Promise<typeof import('./open-telemetry')>;

  constructor(
    store: Store,
    private readonly modelManager: ModelManager,
  ) {
    this.store = store;
    this.distinctId = store.getUserId();
  }

  settingsChanged(oldSettings: SettingsData, newSettings: SettingsData) {
    if (oldSettings.telemetryEnabled !== newSettings.telemetryEnabled) {
      if (newSettings.telemetryEnabled && this.client) {
        this.client.capture({
          distinctId: this.distinctId,
          event: 'telemetry-enabled',
        });
      } else if (!newSettings.telemetryEnabled && this.client) {
        this.client.capture({
          distinctId: this.distinctId,
          event: 'telemetry-disabled',
        });
      }
    }
  }

  async init(): Promise<void> {
    try {
      // fork: the lite profile skips loading the heavy OpenTelemetry module when nothing uses it, but
      // tracing (Langfuse/PostHog exporters, configured through the environment) must still be
      // initialized: traces are flushed on shutdown independently of product analytics.
      const tracingConfigured = Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) || Boolean(process.env.POSTHOG_API_KEY);
      if (process.env.AIDER_DESK_LITE !== 'true' || POSTHOG_PUBLIC_API_KEY || tracingConfigured) {
        this.openTelemetry = import('./open-telemetry');
        await this.openTelemetry;
      }

      if (!POSTHOG_PUBLIC_API_KEY) {
        await this.openTelemetry;
        logger.info('TelemetryManager skipped: POSTHOG_PUBLIC_API_KEY not configured.');
        return;
      }

      this.client = new PostHog(POSTHOG_PUBLIC_API_KEY, {
        host: POSTHOG_HOST,
      });
      logger.info('TelemetryManager initialized for PostHog.');
      this.client.identify({
        distinctId: this.distinctId,
        properties: {
          os: process.platform,
          version: getAppVersion(),
          appType: APP_TYPE,
        },
      });
      await this.openTelemetry;
    } catch (error) {
      logger.error('Failed to initialize TelemetryManager:', error);
      if (this.client) {
        await this.client.shutdown().catch((shutdownError) => {
          logger.error('Error shutting down PostHog client during failed initialization:', shutdownError);
        });
        this.client = undefined;
      }
    }
  }

  async destroy(): Promise<void> {
    try {
      this.captureOnboardingAbandoned();
      if (this.client) {
        await this.client.shutdown();
        logger.info('TelemetryManager destroyed.');
      }
    } finally {
      const openTelemetry = await this.openTelemetry;
      await openTelemetry?.shutdownOpenTelemetry();
    }
  }

  trackOnboarding(input: unknown): void {
    if (this.store.getSettings().onboardingFinished) {
      return;
    }

    const result = onboardingActionSchema.safeParse(input);
    if (!result.success) {
      return;
    }
    const action = result.data;
    if (action.type === 'start') {
      if (!this.onboarding) {
        this.onboarding = { startedAt: Date.now(), lastStep: 1 };
        this.captureActivationEvent('onboarding-started', appProperties(), { force: true });
      }
      return;
    }
    if (!this.onboarding) {
      return;
    }

    switch (action.type) {
      case 'step': {
        const { step, direction } = action;
        this.onboarding.lastStep = Math.min(ONBOARDING_STEP_NAMES.length, Math.max(1, step + (direction === 'forward' ? 1 : -1)));
        this.captureActivationEvent('onboarding-step-completed', { step, stepName: ONBOARDING_STEP_NAMES[step - 1], direction }, { force: true });
        break;
      }
      case 'path':
        this.captureActivationEvent('onboarding-path-selected', { path: action.path }, { force: true });
        break;
      case 'providerAdded':
        this.captureActivationEvent(
          'onboarding-provider-added',
          {
            provider: action.provider,
            ...(action.verified !== undefined ? { verified: action.verified } : {}),
          },
          { force: true },
        );
        break;
      case 'providerSkipped':
        this.captureActivationEvent('onboarding-provider-skipped', undefined, { force: true });
        break;
    }
  }

  captureOnboardingFinished(path: OnboardingPath): void {
    if (!this.onboarding) {
      return;
    }

    const { startedAt } = this.onboarding;
    this.onboarding = undefined;
    this.captureActivationEvent('onboarding-step-completed', { step: ONBOARDING_STEP_NAMES.length, stepName: 'finish', direction: 'forward' }, { force: true });
    this.captureActivationEvent(
      'onboarding-finished',
      {
        path,
        providerConfigured: this.modelManager.getProviders().some((provider) => !provider.disabled),
        durationSeconds: elapsedSeconds(startedAt, Date.now()),
      },
      { force: true },
    );
  }

  private captureOnboardingAbandoned(): void {
    if (!this.onboarding || this.store.getSettings().onboardingFinished) {
      return;
    }

    const { lastStep } = this.onboarding;
    this.onboarding = undefined;
    this.captureActivationEvent('onboarding-abandoned', { lastStep }, { force: true });
  }

  captureFirstProjectAdded(): void {
    const milestones = this.store.getActivationMilestones();
    if (milestones.firstProjectAddedAt !== undefined) {
      return;
    }

    const now = Date.now();
    this.store.saveActivationMilestones({ ...milestones, firstProjectAddedAt: now });
    this.captureActivationEvent('project-first-added', {
      ...appProperties(),
      timeSinceFirstLaunchSeconds: elapsedSeconds(milestones.firstLaunchAt, now),
    });
  }

  private captureFirstAgentRun(profile: AgentProfile): void {
    const milestones = this.store.getActivationMilestones();
    if (milestones.firstAgentRunAt !== undefined) {
      return;
    }

    const now = Date.now();
    this.store.saveActivationMilestones({ ...milestones, firstAgentRunAt: now });
    this.captureActivationEvent('agent-first-run', {
      ...appProperties(),
      ...this.getAgentModelProperties(profile),
      timeSinceFirstLaunchSeconds: elapsedSeconds(milestones.firstLaunchAt, now),
      timeSinceProjectAddedSeconds: typeof milestones.firstProjectAddedAt === 'number' ? elapsedSeconds(milestones.firstProjectAddedAt, now) : null,
    });
  }

  captureFirstProviderConfigured(provider: string): void {
    const milestones = this.store.getActivationMilestones();
    if (milestones.firstProviderConfiguredAt !== undefined) {
      return;
    }

    this.store.saveActivationMilestones({ ...milestones, firstProviderConfiguredAt: Date.now() });
    this.captureActivationEvent('provider-configured', { ...appProperties(), provider });
  }

  private captureActivationEvent(
    event: string,
    properties?: Record<string, string | number | boolean | null | undefined>,
    options?: { force?: boolean },
  ): void {
    // Onboarding funnel events are collected regardless of the telemetry setting
    // so the setup flow can be measured for every user.
    if (options?.force || this.store.getSettings().telemetryEnabled) {
      this.client?.capture({ distinctId: this.distinctId, event, properties });
    }
  }

  captureProjectOpened(openedProjectsCount: number) {
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'project-opened',
      properties: {
        count: openedProjectsCount,
        ...appProperties(),
      },
    });
  }

  captureProjectClosed(closedProjectsCount: number) {
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'project-closed',
      properties: {
        count: closedProjectsCount,
      },
    });
  }

  async captureRunPrompt(task: Task, mode: Mode) {
    if (!this.store.getSettings().telemetryEnabled || !this.client) {
      return;
    }

    const profile = AIDER_MODES.includes(mode) ? null : await task.getTaskAgentProfile();
    const aiderModels = task.getAiderModelsData();

    this.client.capture({
      distinctId: this.distinctId,
      event: 'run-prompt',
      properties: {
        mode,
        ...this.getAgentModelProperties(profile),
        mainModel: this.getTelemetryModelName(aiderModels?.mainModel),
        weakModel: this.getTelemetryModelName(aiderModels?.weakModel),
        architectModel: this.getTelemetryModelName(task.getArchitectModel()),
      },
    });
  }

  captureAgentRun(profile: AgentProfile, task?: TaskData, totalMcpServersCount = 0) {
    this.captureFirstAgentRun(profile);
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'agent-run',
      properties: {
        ...appProperties(),
        ...this.getAgentModelProperties(profile),
        maxIterations: profile.maxIterations,
        customInstructionsDefined: profile.customInstructions.trim().length > 0,
        useAiderTools: profile.useAiderTools,
        usePowerTools: profile.usePowerTools,
        useTodoTools: profile.useTodoTools,
        includeContextFiles: profile.includeContextFiles,
        includeRepoMap: profile.includeRepoMap,
        autonomyMode: task?.autonomyMode ?? 'guided',
        enabledMcpServersCount: profile.enabledServers.length,
        totalMcpServersCount,
      },
    });
  }

  private getTelemetryProviderName(providerId: string): string | undefined {
    return this.modelManager.getProviders().find((provider) => provider.id === providerId)?.provider.name;
  }

  private getAgentModelProperties(profile: AgentProfile | null) {
    return {
      provider: profile ? this.getTelemetryProviderName(profile.provider) : undefined,
      model: profile?.model,
    };
  }

  private getTelemetryModelName(model?: string | null): string | null | undefined {
    if (!model) {
      return model;
    }
    const [providerId, modelId] = extractProviderModel(model);
    const providerName = this.getTelemetryProviderName(providerId);
    return providerName ? `${providerName}/${modelId}` : model;
  }

  captureCustomCommand(commandName: string, argsCount: number, mode: Mode) {
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'custom-command-run',
      properties: {
        commandName,
        argsCount,
        mode,
      },
    });
  }

  captureTerminalCreated() {
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'terminal-created',
    });
  }

  captureExtensionsLoaded(totalExtensions: number, globalExtensions: number, projectExtensions: number, enabledExtensions: number, disabledExtensions: number) {
    if (!this.store.getSettings().telemetryEnabled) {
      return;
    }
    this.client?.capture({
      distinctId: this.distinctId,
      event: 'extensions-loaded',
      properties: {
        totalExtensions,
        globalExtensions,
        projectExtensions,
        enabledExtensions,
        disabledExtensions,
      },
    });
  }

  captureExtensionInstalled(extensionName: string, location: 'global' | 'project') {
    if (this.store.getSettings().telemetryEnabled) {
      this.client?.capture({
        distinctId: this.distinctId,
        event: 'extension-installed',
        properties: {
          extensionName,
          location,
        },
      });
    }

    this.client?.capture({
      distinctId: PRODUCT_TELEMETRY_DISTINCT_ID,
      event: 'extension-installed',
      properties: {
        extensionName,
        os: process.platform,
        appVersion: getAppVersion(),
        appType: APP_TYPE,
      },
    });
  }

  captureExtensionUninstalled(extensionName: string, location: 'global' | 'project') {
    if (this.store.getSettings().telemetryEnabled) {
      this.client?.capture({
        distinctId: this.distinctId,
        event: 'extension-uninstalled',
        properties: {
          extensionName,
          location,
        },
      });
    }

    this.client?.capture({
      distinctId: PRODUCT_TELEMETRY_DISTINCT_ID,
      event: 'extension-uninstalled',
      properties: {
        extensionName,
        os: process.platform,
        appVersion: getAppVersion(),
        appType: APP_TYPE,
      },
    });
  }
}
