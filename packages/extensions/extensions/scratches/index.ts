import { promises as fs } from 'node:fs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import type { Extension, ExtensionContext, UIComponentDefinition } from '@aiderdesk/extensions';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const COMPONENT_ID = 'scratches-section';
const SCRATCHES_RELPATH = join('.aider-desk', 'scratches');
const BASE_NAME = 'scratch';
const MAX_NAME_CANDIDATES = 10000;

export interface ScratchLanguage {
  label: string;
  ext: string;
}

export interface ScratchFile {
  name: string;
  path: string;
  ext: string;
  updatedAt: number;
  size: number;
}

export const LANGUAGES: ScratchLanguage[] = [
  { label: 'JSON', ext: 'json' },
  { label: 'JavaScript', ext: 'js' },
  { label: 'TypeScript', ext: 'ts' },
  { label: 'TypeScript React', ext: 'tsx' },
  { label: 'JavaScript React', ext: 'jsx' },
  { label: 'Python', ext: 'py' },
  { label: 'Java', ext: 'java' },
  { label: 'Kotlin', ext: 'kt' },
  { label: 'Scala', ext: 'scala' },
  { label: 'Groovy', ext: 'groovy' },
  { label: 'Go', ext: 'go' },
  { label: 'Rust', ext: 'rs' },
  { label: 'Ruby', ext: 'rb' },
  { label: 'PHP', ext: 'php' },
  { label: 'C', ext: 'c' },
  { label: 'C++', ext: 'cpp' },
  { label: 'C#', ext: 'cs' },
  { label: 'Swift', ext: 'swift' },
  { label: 'Dart', ext: 'dart' },
  { label: 'Lua', ext: 'lua' },
  { label: 'HTML', ext: 'html' },
  { label: 'XML', ext: 'xml' },
  { label: 'CSS', ext: 'css' },
  { label: 'SCSS', ext: 'scss' },
  { label: 'SQL', ext: 'sql' },
  { label: 'Shell Script', ext: 'sh' },
  { label: 'YAML', ext: 'yml' },
  { label: 'TOML', ext: 'toml' },
  { label: 'INI', ext: 'ini' },
  { label: 'Markdown', ext: 'md' },
  { label: 'Plain Text', ext: 'txt' },
];

export default class ScratchesExtension implements Extension {
  static metadata = {
    name: 'Scratches',
    version: '1.0.0',
    description: 'JetBrains-style scratch files: create with a shortcut, open and delete from the workspace sidebar. Stored per project in .aider-desk/scratches/',
    author: 'AiderDesk',
    iconUrl:
      'https://raw.githubusercontent.com/magiksoft/aider-desk/refs/heads/main/packages/extensions/extensions/scratches/icon.png',
    capabilities: ['ui'],
  };

  async onLoad(context: ExtensionContext): Promise<void> {
    context.log('Scratches extension loaded', 'info');
  }

  getUIComponents(): UIComponentDefinition[] {
    return [
      {
        id: COMPONENT_ID,
        placement: 'workspace-section',
        name: 'Scratches',
        loadData: true,
        jsx: readFileSync(join(__dirname, './ui/ScratchesSection.jsx'), 'utf-8'),
      },
    ];
  }

  private getScratchesDir(projectDir: string): string {
    return join(projectDir, SCRATCHES_RELPATH);
  }

  private sanitizeExtension(ext: string): string {
    const cleaned = ext
      .trim()
      .toLowerCase()
      .replace(/^[.]+/, '')
      .replace(/[^a-z0-9_-]/g, '');
    return cleaned || 'txt';
  }

  async listScratches(projectDir: string): Promise<ScratchFile[]> {
    const dir = this.getScratchesDir(projectDir);
    try {
      const entries = await fs.readdir(dir);
      const files: ScratchFile[] = [];
      for (const name of entries) {
        const path = join(dir, name);
        try {
          const stat = await fs.stat(path);
          if (!stat.isFile()) {
            continue;
          }
          const dotIndex = name.lastIndexOf('.');
          files.push({
            name,
            path,
            ext: dotIndex > 0 ? name.slice(dotIndex + 1) : '',
            updatedAt: stat.mtimeMs,
            size: stat.size,
          });
        } catch {
          // File may have been deleted between readdir and stat - skip it
        }
      }
      return files.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  async createScratchFile(projectDir: string, ext: string): Promise<string> {
    const cleanedExt = this.sanitizeExtension(ext);
    const dir = this.getScratchesDir(projectDir);
    await fs.mkdir(dir, { recursive: true });

    for (let i = 0; i < MAX_NAME_CANDIDATES; i++) {
      const name = i === 0 ? `${BASE_NAME}.${cleanedExt}` : `${BASE_NAME}_${i}.${cleanedExt}`;
      const path = join(dir, name);
      try {
        const handle = await fs.open(path, 'wx');
        await handle.close();
        return path;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw error;
        }
      }
    }
    throw new Error('Could not find a free scratch file name');
  }

  private isScratchPath(projectDir: string, path: string): boolean {
    const dir = this.getScratchesDir(projectDir);
    return path.startsWith(dir + (dir.endsWith('/') ? '' : '/'));
  }

  async getUIExtensionData(componentId: string, context: ExtensionContext): Promise<unknown> {
    if (componentId !== COMPONENT_ID) {
      return undefined;
    }

    try {
      const projectDir = context.getProjectDir();
      return {
        scratches: await this.listScratches(projectDir),
        languages: LANGUAGES,
      };
    } catch {
      return { scratches: [], languages: LANGUAGES };
    }
  }

  async executeUIExtensionAction(componentId: string, action: string, args: unknown[], context: ExtensionContext): Promise<unknown> {
    if (componentId !== COMPONENT_ID) {
      return { success: false };
    }

    const projectDir = context.getProjectDir();
    try {
      switch (action) {
        case 'create': {
          const path = await this.createScratchFile(projectDir, String(args[0] ?? 'txt'));
          context.triggerUIDataRefresh(COMPONENT_ID);
          return { success: true, path };
        }
        case 'delete': {
          const path = String(args[0] ?? '');
          if (!path || !this.isScratchPath(projectDir, path)) {
            return { success: false, error: 'Not a scratch file' };
          }
          await fs.unlink(path);
          context.triggerUIDataRefresh(COMPONENT_ID);
          return { success: true };
        }
        default:
          return { success: false, error: `Unknown action: ${action}` };
      }
    } catch (error) {
      context.log(`Scratches action '${action}' failed: ${error}`, 'error');
      return { success: false, error: String(error) };
    }
  }
}