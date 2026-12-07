import { useEffect } from 'react';

import { useApi } from '@/contexts/ApiContext';
import { acquireGitStatus, fetchTaskGitStatus, releaseGitStatus, setTaskGitStatus, useGitStatus } from '@/stores/gitStateStore';

type UseTaskGitStatus = {
  taskGitStatus: ReturnType<typeof useGitStatus>;
};

export const useTaskGitStatus = (baseDir: string, taskId: string, taskDir: string): UseTaskGitStatus => {
  const api = useApi();
  const taskGitStatus = useGitStatus(taskDir);

  useEffect(() => {
    const subscriberId = acquireGitStatus(taskId, taskDir);
    void fetchTaskGitStatus(api, baseDir, taskId, taskDir);
    return () => {
      releaseGitStatus(taskDir, subscriberId);
    };
  }, [api, baseDir, taskId, taskDir]);

  useEffect(() => {
    const unsubscribe = api.addTaskGitStatusUpdatedListener(baseDir, taskId, (data) => {
      setTaskGitStatus(data.taskDir ?? taskDir, data.status);
    });
    return () => {
      unsubscribe();
    };
  }, [api, baseDir, taskId, taskDir]);

  return { taskGitStatus };
};
