import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

import { build } from 'esbuild';
import type { Plugin } from 'vite';

import { ICON_PACK_KEYS } from '../src/renderer/src/utils/icon-pack-keys';

const INLINE_MODULE_ID = '\0aiderdesk-extension-icons-inline-stub';

export type IconPacksBundle = {
  fileName: string;
  source: string;
};

// Builds the 22 react-icons packs into one lazily loaded asset. The packs import `react`, which is
// aliased to a shim that forwards to the renderer's React instance (stored on globalThis by
// src/renderer/src/utils/extension-icons.ts). Keeping the namespace imports out of the Vite module
// graph lets Rollup tree-shake the statically imported icons in the entry chunk again.
export const buildIconPacks = async (): Promise<IconPacksBundle> => {
  const root = process.cwd();
  const entry = [
    ...ICON_PACK_KEYS.map((key) => `import * as ${key} from 'react-icons/${key.toLowerCase()}';`),
    `globalThis.__AIDER_DESK_ICON_PACKS__ = { ${ICON_PACK_KEYS.join(', ')} };`,
  ].join('\n');

  const result = await build({
    stdin: {
      contents: entry,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    platform: 'browser',
    target: 'es2020',
    alias: {
      react: resolve(root, 'scripts/icon-packs-react-shim.ts'),
    },
  });

  const source = result.outputFiles[0].text;
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 8);
  return { fileName: `assets/icon-packs-${hash}.js`, source };
};

export const iconPacksPlugin = (bundle: IconPacksBundle): Plugin => ({
  name: 'aiderdesk-icon-packs',
  resolveId(source) {
    if (source === './extension-icons-inline' || source === '@/utils/extension-icons-inline') {
      return INLINE_MODULE_ID;
    }
    return null;
  },
  load(id) {
    if (id === INLINE_MODULE_ID) {
      return "export const loadInlineReactIcons = () => Promise.reject(new Error('inline react-icons packs are not bundled in the lite renderer'));";
    }
    return null;
  },
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: bundle.fileName,
      source: bundle.source,
    });
  },
});
