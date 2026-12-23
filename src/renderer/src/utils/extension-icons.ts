import { createContext, createElement, useEffect, useRef, useState } from 'react';

import { loadInlineReactIcons } from './extension-icons-inline';
import { ICON_PACK_KEYS } from './icon-pack-keys';

export type ReactIconsMap = Record<string, Record<string, unknown>>;

export const iconPackStubs: ReactIconsMap = Object.fromEntries(ICON_PACK_KEYS.map((key) => [key, {}]));

type IconPacksGlobal = typeof globalThis & {
  __AIDER_DESK_REACT__?: unknown;
  __AIDER_DESK_ICON_PACKS__?: ReactIconsMap;
};

// Injected by vite.config.renderer.ts: the hashed path of the prebuilt icon pack asset. Empty in
// the dev server and the Electron build, where the packs are imported inline instead.
const ICON_PACKS_FILE = typeof __ICON_PACKS_FILE__ === 'undefined' ? '' : __ICON_PACKS_FILE__;

let iconsCache: ReactIconsMap | null = null;
let iconsLoading: Promise<ReactIconsMap> | null = null;
const iconListeners = new Set<(icons: ReactIconsMap) => void>();

const loadExternalReactIcons = async (): Promise<ReactIconsMap> => {
  const runtime = globalThis as IconPacksGlobal;
  runtime.__AIDER_DESK_REACT__ = { createElement, createContext };
  runtime.__AIDER_DESK_ICON_PACKS__ = undefined;
  await import(/* @vite-ignore */ new URL(ICON_PACKS_FILE, document.baseURI).href);
  const packs = runtime.__AIDER_DESK_ICON_PACKS__;
  if (!packs) {
    throw new Error('icon pack bundle did not register its packs');
  }
  return packs;
};

export const loadReactIcons = (): Promise<ReactIconsMap> => {
  if (iconsCache) {
    return Promise.resolve(iconsCache);
  }
  if (iconsLoading) {
    return iconsLoading;
  }

  iconsLoading = (ICON_PACKS_FILE ? loadExternalReactIcons() : loadInlineReactIcons())
    .catch((error) => {
      // eslint-disable-next-line no-console
      console.error('[extension-icons] Failed to load react-icons packs:', error);
      return iconPackStubs;
    })
    .then((icons) => {
      iconsCache = icons;
      for (const listener of iconListeners) {
        listener(icons);
      }
      return icons;
    });

  return iconsLoading;
};

export const useReactIcons = (enabled = true): ReactIconsMap | null => {
  const [icons, setIcons] = useState<ReactIconsMap | null>(iconsCache);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const listener = (loaded: ReactIconsMap) => {
      if (mountedRef.current) {
        setIcons(loaded);
      }
    };
    iconListeners.add(listener);
    if (enabled) {
      void loadReactIcons();
    }
    return () => {
      mountedRef.current = false;
      iconListeners.delete(listener);
    };
  }, [enabled]);

  return icons;
};
