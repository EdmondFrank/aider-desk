import { beforeEach, describe, expect, it } from 'vitest';

import { useFileEditorStore } from '../fileEditorStore';

const PROJECT_DIR = '/project';

describe('fileEditorStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useFileEditorStore.setState({ projectsMap: new Map() });
  });

  it('opens and closes the editor with no files', () => {
    useFileEditorStore.getState().openEditor(PROJECT_DIR);
    expect(useFileEditorStore.getState().projectsMap.get(PROJECT_DIR)).toEqual({
      openFiles: [],
      activeTabKey: null,
      isEditorOpen: true,
    });

    useFileEditorStore.getState().closeEditor(PROJECT_DIR);
    expect(useFileEditorStore.getState().projectsMap.get(PROJECT_DIR)?.isEditorOpen).toBe(false);
  });

  it.each(['closeTab', 'closeTabs'] as const)('keeps the editor open when %s removes the last file', (action) => {
    const store = useFileEditorStore.getState();
    store.openFile(PROJECT_DIR, 'file.ts', 'task-1');
    if (action === 'closeTab') {
      store.closeTab(PROJECT_DIR, 'task-1::file.ts');
    } else {
      store.closeTabs(PROJECT_DIR, ['task-1::file.ts']);
    }
    expect(useFileEditorStore.getState().projectsMap.get(PROJECT_DIR)).toEqual({
      openFiles: [],
      activeTabKey: null,
      isEditorOpen: true,
    });
  });

  it('adds a separate tab when the same file is opened from another task', () => {
    const { openFile, closeEditor } = useFileEditorStore.getState();
    openFile(PROJECT_DIR, 'first.ts', 'task-1');
    openFile(PROJECT_DIR, 'second.ts', 'task-1');
    closeEditor(PROJECT_DIR);

    openFile(PROJECT_DIR, 'first.ts', 'task-2');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.openFiles).toEqual([
      { path: 'first.ts', taskId: 'task-1' },
      { path: 'second.ts', taskId: 'task-1' },
      { path: 'first.ts', taskId: 'task-2' },
    ]);
    expect(projectState?.activeTabKey).toBe('task-2::first.ts');
    expect(projectState?.isEditorOpen).toBe(true);
  });

  it('appends and selects a file that is not already open', () => {
    const { openFile } = useFileEditorStore.getState();
    openFile(PROJECT_DIR, 'first.ts', 'task-1');
    openFile(PROJECT_DIR, 'second.ts', 'task-2');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.openFiles).toEqual([
      { path: 'first.ts', taskId: 'task-1' },
      { path: 'second.ts', taskId: 'task-2' },
    ]);
    expect(projectState?.activeTabKey).toBe('task-2::second.ts');
    expect(projectState?.isEditorOpen).toBe(true);
  });

  it('keeps the active tab selection stable when reopening the same file', () => {
    const { openFile } = useFileEditorStore.getState();
    openFile(PROJECT_DIR, 'first.ts', 'task-1');
    openFile(PROJECT_DIR, 'second.ts', 'task-1');
    useFileEditorStore.getState().setActiveFile(PROJECT_DIR, 'task-1::first.ts');

    openFile(PROJECT_DIR, 'first.ts', 'task-1');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.openFiles).toEqual([
      { path: 'first.ts', taskId: 'task-1' },
      { path: 'second.ts', taskId: 'task-1' },
    ]);
    expect(projectState?.activeTabKey).toBe('task-1::first.ts');
  });

  it('falls back to the last tab after closing the active tab', () => {
    const { openFile, closeTab } = useFileEditorStore.getState();
    openFile(PROJECT_DIR, 'first.ts', 'task-1');
    openFile(PROJECT_DIR, 'second.ts', 'task-1');

    closeTab(PROJECT_DIR, 'task-1::first.ts');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.activeTabKey).toBe('task-1::second.ts');
  });

  it('syncs open files from a storage event fired by another window', () => {
    useFileEditorStore.getState().openEditor(PROJECT_DIR);

    localStorage.setItem(
      'file-editor-open-files',
      JSON.stringify({ [PROJECT_DIR]: { openFiles: [{ path: 'synced.ts', taskId: 'task-9' }], activeTabKey: 'task-9::synced.ts' } }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: 'file-editor-open-files', storageArea: localStorage }));

    const syncedState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(syncedState?.openFiles).toEqual([{ path: 'synced.ts', taskId: 'task-9' }]);
    expect(syncedState?.activeTabKey).toBe('task-9::synced.ts');
    expect(syncedState?.isEditorOpen).toBe(true);
  });

  it('ignores storage events for other keys', () => {
    useFileEditorStore.getState().openFile(PROJECT_DIR, 'local.ts', 'task-1');

    window.dispatchEvent(new StorageEvent('storage', { key: 'some-other-key', storageArea: localStorage }));

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.openFiles).toEqual([{ path: 'local.ts', taskId: 'task-1' }]);
  });

  it('does not open the editor in this window when a standalone editor window is open for the project', () => {
    localStorage.setItem('file-editor-window-/project', JSON.stringify({ timestamp: Date.now() }));

    useFileEditorStore.getState().openFile(PROJECT_DIR, 'external.ts', 'task-1');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.openFiles).toEqual([{ path: 'external.ts', taskId: 'task-1' }]);
    expect(projectState?.isEditorOpen).toBe(false);
  });

  it('opens the editor in this window when the standalone window presence is stale', () => {
    localStorage.setItem('file-editor-window-/project', JSON.stringify({ timestamp: Date.now() - 20000 }));

    useFileEditorStore.getState().openFile(PROJECT_DIR, 'external.ts', 'task-1');

    expect(useFileEditorStore.getState().projectsMap.get(PROJECT_DIR)?.isEditorOpen).toBe(true);
  });

  it('does not open the editor when selecting a tab while a standalone editor window is open', () => {
    localStorage.setItem('file-editor-window-/project', JSON.stringify({ timestamp: Date.now() }));
    useFileEditorStore.getState().openFile(PROJECT_DIR, 'first.ts', 'task-1');
    useFileEditorStore.getState().openFile(PROJECT_DIR, 'second.ts', 'task-1');

    useFileEditorStore.getState().setActiveFile(PROJECT_DIR, 'task-1::first.ts');

    const projectState = useFileEditorStore.getState().projectsMap.get(PROJECT_DIR);
    expect(projectState?.activeTabKey).toBe('task-1::first.ts');
    expect(projectState?.isEditorOpen).toBe(false);
  });

  it('still opens the editor when explicitly requested while a standalone editor window is open', () => {
    localStorage.setItem('file-editor-window-/project', JSON.stringify({ timestamp: Date.now() }));

    useFileEditorStore.getState().openEditor(PROJECT_DIR);

    expect(useFileEditorStore.getState().projectsMap.get(PROJECT_DIR)?.isEditorOpen).toBe(true);
  });
});
