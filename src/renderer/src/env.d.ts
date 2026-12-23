/// <reference types="vite/client" />

import { ApplicationAPI } from '@common/api';

declare global {
  interface Window {
    api: ApplicationAPI;
  }

  // Injected by vite.config.renderer.ts; true for the lite (headless, no-Python) build.
  const __LITE_FORK__: boolean;

  // Injected by vite.config.renderer.ts; relative path of the lazily loaded react-icons pack
  // bundle (empty when the packs are loaded inline, i.e. dev server and the Electron build).
  const __ICON_PACKS_FILE__: string;
}

export {};
