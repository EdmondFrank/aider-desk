import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { FileEditorModal } from '@/components/Workspace/FileEditorModal';
import { useApi } from '@/contexts/ApiContext';
import { setProjectTasks, useProjectTasks } from '@/stores/projectStore';
import { useTaskAllFiles } from '@/stores/taskFilesStore';
import { useFileEditorStore } from '@/stores/fileEditorStore';
import { PaletteItem, PaletteItemType, useCommandPaletteStore } from '@/stores/commandPaletteStore';
import { getTaskDir } from '@/utils/task-utils';
import { showErrorNotification } from '@/utils/notifications';
import { URL_PARAMS, decodeBaseDir } from '@/utils/routes';
import { startFileEditorWindowHeartbeat, stopFileEditorWindowHeartbeat } from '@/utils/fileEditorWindow';

const useFileEditorPaletteItems = (projectDir: string) => {
  const setItemsProvider = useCommandPaletteStore((state) => state.setItemsProvider);
  const clearItems = useCommandPaletteStore((state) => state.clearItems);
  const openFile = useFileEditorStore((state) => state.openFile);
  const openFiles = useFileEditorStore((state) => state.projectsMap.get(projectDir)?.openFiles ?? []);
  const tasks = useProjectTasks(projectDir);
  const editorTaskId = openFiles[openFiles.length - 1]?.taskId;
  const editorTask = tasks.find((task) => task.id === editorTaskId);
  const taskDir = editorTask ? getTaskDir(editorTask) : undefined;
  const files = useTaskAllFiles(taskDir);

  useEffect(() => {
    setItemsProvider(`file-editor:${projectDir}`, () =>
      files.map(
        (filePath): PaletteItem => ({
          id: `file.open.${projectDir}.${filePath}`,
          label: filePath.split('/').pop() || filePath,
          description: filePath,
          type: PaletteItemType.File,
          action: () => {
            if (editorTaskId) {
              openFile(projectDir, filePath, editorTaskId);
            }
          },
        }),
      ),
    );
    return () => {
      clearItems(`file-editor:${projectDir}`);
    };
  }, [files, editorTaskId, projectDir, openFile, setItemsProvider, clearItems]);
};

export const FileEditor = () => {
  const { t } = useTranslation();
  const api = useApi();
  const [searchParams] = useSearchParams();
  const projectParam = searchParams.get(URL_PARAMS.PROJECT);
  const baseDir = projectParam ? decodeBaseDir(projectParam) : '';

  useEffect(() => {
    if (!baseDir) {
      return;
    }

    let cancelled = false;
    const loadTasks = async () => {
      try {
        const tasks = await api.getTasks(baseDir, true);
        if (!cancelled) {
          setProjectTasks(baseDir, tasks);
        }
      } catch (error) {
        if (!cancelled) {
          showErrorNotification(error instanceof Error ? error.message : String(error));
        }
      }
    };

    void loadTasks();
    return () => {
      cancelled = true;
    };
  }, [api, baseDir]);

  useEffect(() => {
    if (!baseDir) {
      return;
    }

    startFileEditorWindowHeartbeat(baseDir);
    return () => stopFileEditorWindowHeartbeat(baseDir);
  }, [baseDir]);

  useFileEditorPaletteItems(baseDir);

  return (
    <div className="flex flex-col h-full p-[4px] bg-gradient-to-b from-bg-primary to-bg-primary-light">
      <title>{t('fileEditor.title')}</title>
      <div className="flex flex-col h-full border-2 border-border-default relative">
        {baseDir && <FileEditorModal baseDir={baseDir} onClose={() => window.close()} />}
      </div>
    </div>
  );
};
