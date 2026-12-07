import { devtools } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

export enum PaletteItemType {
  Action = 'action',
  File = 'file',
  Task = 'task',
  Project = 'project',
}

export enum PaletteTab {
  All = 'all',
  Files = 'file',
  Actions = 'action',
  Tasks = 'task',
  Projects = 'project',
}

export type OpenPaletteOptions = {
  initialTab?: PaletteTab;
  filesOnly?: boolean;
};

export type PaletteItem = {
  id: string;
  label: string;
  description?: string;
  state?: string;
  projectDir?: string;
  archived?: boolean;
  type: PaletteItemType;
  shortcut?: string;
  action: () => void;
};

type CommandPaletteStore = {
  isOpen: boolean;
  openOptions: OpenPaletteOptions | null;
  providersByScope: Map<string, () => PaletteItem[]>;
  recentlyUsed: string[];

  openPalette: (options?: OpenPaletteOptions) => void;
  closePalette: () => void;
  togglePalette: () => void;
  setItemsProvider: (scope: string, provider: () => PaletteItem[]) => void;
  clearItems: (scope: string) => void;
  addRecentlyUsed: (itemId: string) => void;
};

const RECENTLY_USED_KEY = 'command-palette-recently-used';
const MAX_RECENTLY_USED = 10;

const loadRecentlyUsed = (): string[] => {
  try {
    const stored = localStorage.getItem(RECENTLY_USED_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
};

const saveRecentlyUsed = (ids: string[]) => {
  try {
    localStorage.setItem(RECENTLY_USED_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors.
  }
};

export const collectPaletteItems = (providersByScope: ReadonlyMap<string, () => PaletteItem[]>): Map<string, PaletteItem> => {
  const items = new Map<string, PaletteItem>();
  for (const provider of providersByScope.values()) {
    for (const item of provider()) {
      items.set(item.id, item);
    }
  }
  return items;
};

export const useCommandPaletteStore = createWithEqualityFn<CommandPaletteStore>()(
  devtools(
    (set, get) => ({
      isOpen: false,
      openOptions: null,
      providersByScope: new Map(),
      recentlyUsed: loadRecentlyUsed(),

      openPalette: (options) => set({ isOpen: true, openOptions: options ? { ...options } : null }),
      closePalette: () => set({ isOpen: false, openOptions: null }),
      togglePalette: () => set((state) => ({ isOpen: !state.isOpen, openOptions: null })),

      setItemsProvider: (scope, provider) => {
        const providersByScope = new Map(get().providersByScope);
        providersByScope.delete(scope);
        providersByScope.set(scope, provider);
        set({ providersByScope });
      },

      clearItems: (scope) => {
        if (!get().providersByScope.has(scope)) {
          return;
        }
        const providersByScope = new Map(get().providersByScope);
        providersByScope.delete(scope);
        set({ providersByScope });
      },

      addRecentlyUsed: (itemId) => {
        const recentlyUsed = [itemId, ...get().recentlyUsed.filter((id) => id !== itemId)].slice(0, MAX_RECENTLY_USED);
        saveRecentlyUsed(recentlyUsed);
        set({ recentlyUsed });
      },
    }),
    { name: 'CommandPaletteStore', enabled: import.meta.env.DEV },
  ),
);
