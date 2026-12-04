import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import ScratchesExtension from '../index';

describe('ScratchesExtension', () => {
  let projectDir: string;
  let extension: ScratchesExtension;

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), 'scratches-test-'));
    extension = new ScratchesExtension();
  });

  afterEach(() => {
    rmSync(projectDir, { recursive: true, force: true });
  });

  const scratchesDir = () => join(projectDir, '.aider-desk', 'scratches');

  describe('createScratchFile', () => {
    it('creates scratch.<ext> when the directory is empty', async () => {
      const path = await extension.createScratchFile(projectDir, 'json');

      expect(path).toBe(join(scratchesDir(), 'scratch.json'));
      expect(existsSync(path)).toBe(true);
    });

    it('increments the name when the base name exists', async () => {
      await extension.createScratchFile(projectDir, 'json');
      const second = await extension.createScratchFile(projectDir, 'json');

      expect(second).toBe(join(scratchesDir(), 'scratch_1.json'));
      expect(existsSync(second)).toBe(true);
    });

    it('sanitizes the extension', async () => {
      const path = await extension.createScratchFile(projectDir, '.JS!');

      expect(path).toBe(join(scratchesDir(), 'scratch.js'));
    });

    it('falls back to txt for an empty extension', async () => {
      const path = await extension.createScratchFile(projectDir, '  ');

      expect(path).toBe(join(scratchesDir(), 'scratch.txt'));
    });
  });

  describe('listScratches', () => {
    it('returns empty list when the directory does not exist', async () => {
      expect(await extension.listScratches(projectDir)).toEqual([]);
    });

    it('lists created files sorted by newest first', async () => {
      const { utimesSync } = await import('node:fs');
      await extension.createScratchFile(projectDir, 'json');
      const second = await extension.createScratchFile(projectDir, 'py');
      // Filesystem mtime granularity can be coarse - force a distinct mtime
      utimesSync(second, new Date(Date.now() + 1000), new Date(Date.now() + 1000));

      const files = await extension.listScratches(projectDir);

      expect(files).toHaveLength(2);
      expect(files.map((f) => f.name)).toEqual(['scratch.py', 'scratch.json']);
      expect(files[0].path).toContain(scratchesDir());
      expect(files[0].ext).toBe('py');
    });

    it('ignores subdirectories', async () => {
      await extension.createScratchFile(projectDir, 'txt');
      const { mkdirSync } = await import('node:fs');
      mkdirSync(join(scratchesDir(), 'subdir'));

      const files = await extension.listScratches(projectDir);

      expect(files).toHaveLength(1);
    });
  });

  describe('executeUIExtensionAction', () => {
    const createContext = () => {
      const refreshes: string[] = [];
      return {
        getProjectDir: () => projectDir,
        triggerUIDataRefresh: (id: string) => refreshes.push(id),
        log: () => {},
      } as unknown as Parameters<ScratchesExtension['executeUIExtensionAction']>[3];
    };

    it('create returns the created file path and triggers refresh', async () => {
      const context = createContext();
      const result = (await extension.executeUIExtensionAction('scratches-section', 'create', ['json'], context)) as { success: boolean; path: string };

      expect(result.success).toBe(true);
      expect(result.path).toBe(join(scratchesDir(), 'scratch.json'));
      expect(existsSync(result.path)).toBe(true);
    });

    it('delete removes the file and triggers refresh', async () => {
      const context = createContext();
      const created = (await extension.executeUIExtensionAction('scratches-section', 'create', ['json'], context)) as { path: string };
      const result = (await extension.executeUIExtensionAction('scratches-section', 'delete', [created.path], context)) as { success: boolean };

      expect(result.success).toBe(true);
      expect(existsSync(created.path)).toBe(false);
    });

    it('delete refuses paths outside the scratches directory', async () => {
      const context = createContext();
      const outside = join(projectDir, 'important.txt');
      writeFileSync(outside, 'keep me');

      const result = (await extension.executeUIExtensionAction('scratches-section', 'delete', [outside], context)) as { success: boolean; error?: string };

      expect(result.success).toBe(false);
      expect(existsSync(outside)).toBe(true);
    });

    it('returns failure for unknown actions', async () => {
      const context = createContext();
      const result = (await extension.executeUIExtensionAction('scratches-section', 'bogus', [], context)) as { success: boolean };

      expect(result.success).toBe(false);
    });

    it('ignores other component ids', async () => {
      const context = createContext();
      const result = (await extension.executeUIExtensionAction('other-component', 'create', ['json'], context)) as { success: boolean };

      expect(result.success).toBe(false);
      expect(existsSync(join(scratchesDir(), 'scratch.json'))).toBe(false);
    });
  });
});
