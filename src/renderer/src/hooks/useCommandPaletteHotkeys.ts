import { useHotkeys } from 'react-hotkeys-hook';

import { useConfiguredHotkeys } from '@/hooks/useConfiguredHotkeys';
import { PaletteTab, useCommandPaletteStore } from '@/stores/commandPaletteStore';

export const useCommandPaletteHotkeys = () => {
  const { DIALOG_HOTKEYS } = useConfiguredHotkeys();
  const togglePalette = useCommandPaletteStore((state) => state.togglePalette);
  const openPalette = useCommandPaletteStore((state) => state.openPalette);

  useHotkeys(
    DIALOG_HOTKEYS.COMMAND_PALETTE,
    (event) => {
      event.preventDefault();
      togglePalette();
    },
    { scopes: 'home', enableOnFormTags: true, enableOnContentEditable: true },
    [DIALOG_HOTKEYS.COMMAND_PALETTE, togglePalette],
  );

  useHotkeys(
    DIALOG_HOTKEYS.COMMAND_PALETTE_FILES,
    (event) => {
      event.preventDefault();
      openPalette({ initialTab: PaletteTab.Files });
    },
    { scopes: 'home', enableOnFormTags: true, enableOnContentEditable: true },
    [DIALOG_HOTKEYS.COMMAND_PALETTE_FILES, openPalette],
  );
};
