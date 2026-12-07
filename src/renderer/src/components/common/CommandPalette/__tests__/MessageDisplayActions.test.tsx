import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { MessageStyle, MessageViewMode, SettingsData } from '@common/types';

import { CommandPalette } from '../CommandPalette';

import { createMockApi } from '@/__tests__/mocks/api';
import { ApiContext } from '@/contexts/ApiContext';
import { useMessageDisplayActions } from '@/hooks/useMessageDisplayActions';
import { usePaletteCommands } from '@/hooks/usePaletteCommands';
import { useCommandPaletteStore } from '@/stores/commandPaletteStore';
import { closeSettings, openSettingsPage } from '@/stores/settingsNavigationStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { DEFAULT_HOTKEY_CONFIG } from '@/utils/hotkeys';
import { showInfoNotification } from '@/utils/notifications';

vi.mock('@/utils/notifications', () => ({ showInfoNotification: vi.fn() }));

const ActionHandlers = () => {
  usePaletteCommands();
  useMessageDisplayActions();
  return null;
};

const settings = {
  language: 'en',
  messageViewMode: MessageViewMode.Full,
  messageStyle: MessageStyle.Full,
} as SettingsData;

const renderActions = (initialSettings = settings) => {
  const api = createMockApi();
  useSettingsStore.getState().setSettingsState(initialSettings);
  render(
    <ApiContext.Provider value={api}>
      <HotkeysProvider initiallyActiveScopes={['home']}>
        <ActionHandlers />
        <input aria-label="Prompt" />
        <CommandPalette />
      </HotkeysProvider>
    </ApiContext.Provider>,
  );
  return api;
};

const openPalette = (query: string) => {
  act(() => useCommandPaletteStore.getState().openPalette());
  fireEvent.change(screen.getByPlaceholderText('commandPalette.placeholder'), {
    target: { value: query },
  });
};

const pressShortcut = (key: string, modifiers: KeyboardEventInit) => {
  const target = screen.getByRole('textbox', { name: 'Prompt' });
  target.focus();
  const event = { key, code: `Key${key.toUpperCase()}`, ...modifiers };
  fireEvent.keyDown(target, event);
  fireEvent.keyUp(target, event);
};

const defaultModifiers = { ctrlKey: true, altKey: true };

describe('message display actions', () => {
  beforeEach(() => {
    vi.mocked(showInfoNotification).mockClear();
    localStorage.clear();
    closeSettings();
    useCommandPaletteStore.setState({
      isOpen: false,
      providersByScope: new Map(),
      recentlyUsed: [],
    });
  });

  it.each([
    ['messageViewModeFull', { messageViewMode: MessageViewMode.Full }],
    ['messageViewModeCompact', { messageViewMode: MessageViewMode.Compact }],
    ['messageViewModeZen', { messageViewMode: MessageViewMode.Zen }],
    ['messageStyleFull', { messageStyle: MessageStyle.Full }],
    ['messageStyleClean', { messageStyle: MessageStyle.Clean }],
  ])('persists the selected preference from %s', async (action, change) => {
    const initialSettings = {
      ...settings,
      messageViewMode: 'messageViewMode' in change && change.messageViewMode === MessageViewMode.Full ? MessageViewMode.Compact : MessageViewMode.Full,
      messageStyle: 'messageStyle' in change && change.messageStyle === MessageStyle.Full ? MessageStyle.Clean : MessageStyle.Full,
    };
    const api = renderActions(initialSettings);
    openPalette(`uiActions.${action}`);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^uiActions\\.${action}`) }));

    const expected = { ...initialSettings, ...change };
    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledExactlyOnceWith(expected));
    expect(useSettingsStore.getState().settings).toEqual(expected);
    expect(showInfoNotification).toHaveBeenCalledExactlyOnceWith(`uiActions.${action}`);
  });

  it('cycles the modes in order and toggles the style independently from a focused input', async () => {
    const api = renderActions({
      ...settings,
      messageViewMode: undefined,
      messageStyle: undefined,
    });

    pressShortcut('v', defaultModifiers);
    pressShortcut('v', defaultModifiers);
    pressShortcut('v', defaultModifiers);
    pressShortcut('s', defaultModifiers);
    pressShortcut('s', defaultModifiers);

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledTimes(5));
    expect(api.saveSettings.mock.calls.map(([saved]) => [saved.messageViewMode, saved.messageStyle])).toEqual([
      [MessageViewMode.Compact, undefined],
      [MessageViewMode.Zen, undefined],
      [MessageViewMode.Full, undefined],
      [MessageViewMode.Full, MessageStyle.Clean],
      [MessageViewMode.Full, MessageStyle.Full],
    ]);
    expect(vi.mocked(showInfoNotification).mock.calls).toEqual([
      ['uiActions.messageViewModeCompact'],
      ['uiActions.messageViewModeZen'],
      ['uiActions.messageViewModeFull'],
      ['uiActions.messageStyleClean'],
      ['uiActions.messageStyleFull'],
    ]);
  });

  it('does not replace settings drafts when the Settings dialog is open', async () => {
    const api = renderActions();
    act(() => openSettingsPage('general'));
    pressShortcut('v', defaultModifiers);
    pressShortcut('s', defaultModifiers);
    openPalette('uiActions.cycleMessageViewMode');
    expect(screen.queryByRole('button', { name: /^uiActions\.cycleMessageViewMode/ })).not.toBeInTheDocument();
    openPalette('uiActions.toggleMessageStyle');
    expect(screen.queryByRole('button', { name: /^uiActions\.toggleMessageStyle/ })).not.toBeInTheDocument();

    act(() => closeSettings());
    fireEvent.click(screen.getByRole('button', { name: /^uiActions\.toggleMessageStyle/ }));
    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledExactlyOnceWith({ ...settings, messageStyle: MessageStyle.Clean }));
  });

  it('uses the rebound shortcut, honors a cleared shortcut, and still allows both actions from the palette', async () => {
    const api = renderActions();
    const reboundSettings = {
      ...settings,
      hotkeyConfig: {
        ...DEFAULT_HOTKEY_CONFIG,
        taskHotkeys: {
          ...DEFAULT_HOTKEY_CONFIG.taskHotkeys,
          cycleMessageViewMode: 'ctrl+shift+j',
          toggleMessageStyle: '',
        },
      },
    };
    act(() => useSettingsStore.getState().setSettingsState(reboundSettings));

    pressShortcut('v', defaultModifiers);
    pressShortcut('s', defaultModifiers);
    pressShortcut('j', { ctrlKey: true, shiftKey: true });
    await waitFor(() =>
      expect(api.saveSettings).toHaveBeenCalledExactlyOnceWith({
        ...reboundSettings,
        messageViewMode: MessageViewMode.Compact,
      }),
    );

    openPalette('uiActions.cycleMessageViewMode');
    fireEvent.click(
      screen.getByRole('button', {
        name: /^uiActions\.cycleMessageViewMode.*ctrl\+shift\+j$/,
      }),
    );
    openPalette('uiActions.toggleMessageStyle');
    fireEvent.click(screen.getByRole('button', { name: /^uiActions\.toggleMessageStyle.*\.action$/ }));

    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledTimes(3));
    expect(useSettingsStore.getState().settings).toMatchObject({
      messageViewMode: MessageViewMode.Zen,
      messageStyle: MessageStyle.Clean,
    });
  });
});
