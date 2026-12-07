import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProviderProfile, SettingsData } from '@common/types';

import { OnboardingModelReminder } from '@/components/onboarding/OnboardingModelReminder';
import { WelcomeMessage } from '@/components/project/WelcomeMessage';
import { useSettingsStore } from '@/stores/settingsStore';

const mocks = vi.hoisted(() => ({
  saveSettings: vi.fn(async (settings: SettingsData) => settings),
  providers: [] as ProviderProfile[],
  providersLoading: false,
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/contexts/ApiContext', () => ({ useApi: () => mocks }));
vi.mock('@/contexts/ModelProviderContext', () => ({ useModelProviders: () => mocks }));
vi.mock('@/components/extensions/useExtensionComponentsWrapper', () => ({
  useExtensionComponentsWrapper: () => ({ isEmpty: true }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.providers = [];
  mocks.providersLoading = false;
  useSettingsStore.getState().setSettingsState({
    onboardingFinished: true,
    onboardingFirstAgentHintPending: true,
    onboardingModelReminderPending: true,
  } as SettingsData);
});

describe('Onboarding reminders', () => {
  it('only shows the welcome hint on the active task and persists that it was shown', async () => {
    const view = render(<WelcomeMessage isActive={false} />);
    expect(screen.queryByText('welcomeMessage.firstAgent.title')).not.toBeInTheDocument();
    expect(mocks.saveSettings).not.toHaveBeenCalled();

    view.rerender(<WelcomeMessage isActive />);
    expect(screen.getByText('welcomeMessage.firstAgent.title')).toBeVisible();
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ onboardingFirstAgentHintPending: false })));

    view.unmount();
    render(<WelcomeMessage isActive />);
    expect(screen.queryByText('welcomeMessage.firstAgent.title')).not.toBeInTheDocument();
    expect(mocks.saveSettings).toHaveBeenCalledOnce();
  });

  it('opens the Model Library and persists banner dismissal', async () => {
    const openLibrary = vi.fn();
    render(<OnboardingModelReminder onOpenModelLibrary={openLibrary} />);
    expect(screen.getByText('onboarding.modelReminder.title')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'projectBar.modelLibrary' }));
    expect(openLibrary).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'onboarding.modelReminder.dismiss' }));
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ onboardingModelReminderPending: false })));
    expect(screen.queryByText('onboarding.modelReminder.title')).not.toBeInTheDocument();
  });

  it('waits for providers to load and hides when a provider is configured', () => {
    mocks.providersLoading = true;
    const openLibrary = vi.fn();
    const view = render(<OnboardingModelReminder onOpenModelLibrary={openLibrary} />);
    expect(screen.queryByText('onboarding.modelReminder.title')).not.toBeInTheDocument();

    mocks.providersLoading = false;
    view.rerender(<OnboardingModelReminder onOpenModelLibrary={openLibrary} />);
    expect(screen.getByText('onboarding.modelReminder.title')).toBeVisible();

    mocks.providers = [{ id: 'local', name: 'Local', provider: { name: 'ollama' } }];
    view.rerender(<OnboardingModelReminder onOpenModelLibrary={openLibrary} />);
    expect(screen.queryByText('onboarding.modelReminder.title')).not.toBeInTheDocument();
  });
});
