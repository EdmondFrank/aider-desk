import { useEffect, useRef } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { MessageStyle, MessageViewMode, SettingsData } from '@common/types';
import { UiActionId } from '@common/ui-actions';

import { useConfiguredHotkeys } from '@/hooks/useConfiguredHotkeys';
import { invokeAction, registerAction, unregisterAction } from '@/stores/actionsStore';
import { useSettingsNavigationStore } from '@/stores/settingsNavigationStore';
import { useSaveSettings, useSettingsStore } from '@/stores/settingsStore';
import { showInfoNotification } from '@/utils/notifications';

const VIEW_MODES = [MessageViewMode.Full, MessageViewMode.Compact, MessageViewMode.Zen];
const VIEW_MODE_LABELS = {
  [MessageViewMode.Full]: 'uiActions.messageViewModeFull',
  [MessageViewMode.Compact]: 'uiActions.messageViewModeCompact',
  [MessageViewMode.Zen]: 'uiActions.messageViewModeZen',
} as const;
const STYLE_LABELS = {
  [MessageStyle.Full]: 'uiActions.messageStyleFull',
  [MessageStyle.Clean]: 'uiActions.messageStyleClean',
} as const;
const CYCLE_VIEW_MODE_ACTION = 'view.messageViewMode.cycle';
const TOGGLE_STYLE_ACTION = 'view.messageStyle.toggle';
const HOTKEY_OPTIONS = {
  scopes: 'home',
  enableOnFormTags: true,
  enableOnContentEditable: true,
  preventDefault: true,
};

type MessageDisplaySettings = Pick<SettingsData, 'messageViewMode' | 'messageStyle'>;

const getNextViewMode = (mode = MessageViewMode.Full) => VIEW_MODES[(VIEW_MODES.indexOf(mode) + 1) % VIEW_MODES.length];

export const useMessageDisplayActions = () => {
  const { t } = useTranslation();
  const { TASK_HOTKEYS } = useConfiguredHotkeys();
  const saveSettings = useSaveSettings();
  const isSettingsOpen = useSettingsNavigationStore((state) => state.settingsPage !== null);
  // Serialize quick switches so an older settings response cannot undo a newer selection.
  const pendingSave = useRef(Promise.resolve());

  useEffect(() => {
    const updateDisplay = (update: (settings: SettingsData) => MessageDisplaySettings) => {
      pendingSave.current = pendingSave.current.then(async () => {
        const { settings } = useSettingsStore.getState();
        if (settings) {
          const change = update(settings);
          const save = saveSettings({ ...settings, ...change });
          if (change.messageViewMode) {
            showInfoNotification(t(VIEW_MODE_LABELS[change.messageViewMode]));
          }
          if (change.messageStyle) {
            showInfoNotification(t(STYLE_LABELS[change.messageStyle]));
          }
          await save;
        }
      });
    };

    const actions = {
      'view.messageViewMode.full': () => updateDisplay(() => ({ messageViewMode: MessageViewMode.Full })),
      'view.messageViewMode.compact': () => updateDisplay(() => ({ messageViewMode: MessageViewMode.Compact })),
      'view.messageViewMode.zen': () => updateDisplay(() => ({ messageViewMode: MessageViewMode.Zen })),
      'view.messageStyle.full': () => updateDisplay(() => ({ messageStyle: MessageStyle.Full })),
      'view.messageStyle.clean': () => updateDisplay(() => ({ messageStyle: MessageStyle.Clean })),
      [CYCLE_VIEW_MODE_ACTION]: () =>
        updateDisplay(({ messageViewMode }) => ({
          messageViewMode: getNextViewMode(messageViewMode),
        })),
      [TOGGLE_STYLE_ACTION]: () =>
        updateDisplay(({ messageStyle }) => ({
          messageStyle: messageStyle === MessageStyle.Clean ? MessageStyle.Full : MessageStyle.Clean,
        })),
    } satisfies Partial<Record<UiActionId, () => void>>;

    for (const [id, handler] of Object.entries(actions)) {
      registerAction(id, handler);
    }
    return () => {
      for (const id of Object.keys(actions)) {
        unregisterAction(id);
      }
    };
  }, [saveSettings, t]);

  useHotkeys(
    TASK_HOTKEYS.CYCLE_MESSAGE_VIEW_MODE,
    (event) => {
      if (!event.repeat) {
        invokeAction(CYCLE_VIEW_MODE_ACTION);
      }
    },
    {
      ...HOTKEY_OPTIONS,
      enabled: !isSettingsOpen && Boolean(TASK_HOTKEYS.CYCLE_MESSAGE_VIEW_MODE),
    },
  );

  useHotkeys(
    TASK_HOTKEYS.TOGGLE_MESSAGE_STYLE,
    (event) => {
      if (!event.repeat) {
        invokeAction(TOGGLE_STYLE_ACTION);
      }
    },
    { ...HOTKEY_OPTIONS, enabled: !isSettingsOpen && Boolean(TASK_HOTKEYS.TOGGLE_MESSAGE_STYLE) },
  );
};
