const HEARTBEAT_INTERVAL_MS = 5000;
const PRESENCE_FRESHNESS_MS = 15000;

const heartbeatTimers = new Map<string, ReturnType<typeof setInterval>>();
let pagehideListenerRegistered = false;

const getPresenceKey = (projectDir: string): string => `file-editor-window-${projectDir}`;

export const isFileEditorWindowOpen = (projectDir: string): boolean => {
  try {
    const stored = localStorage.getItem(getPresenceKey(projectDir));
    if (!stored) {
      return false;
    }
    const { timestamp } = JSON.parse(stored);
    return typeof timestamp === 'number' && Date.now() - timestamp < PRESENCE_FRESHNESS_MS;
  } catch {
    return false;
  }
};

const stopAllHeartbeats = () => {
  for (const [projectDir, timer] of heartbeatTimers) {
    clearInterval(timer);
    localStorage.removeItem(getPresenceKey(projectDir));
    heartbeatTimers.delete(projectDir);
  }
};

export const startFileEditorWindowHeartbeat = (projectDir: string): void => {
  if (heartbeatTimers.has(projectDir)) {
    return;
  }

  if (!pagehideListenerRegistered) {
    pagehideListenerRegistered = true;
    window.addEventListener('pagehide', stopAllHeartbeats);
  }

  const beat = () => localStorage.setItem(getPresenceKey(projectDir), JSON.stringify({ timestamp: Date.now() }));
  beat();
  heartbeatTimers.set(projectDir, setInterval(beat, HEARTBEAT_INTERVAL_MS));
};

export const stopFileEditorWindowHeartbeat = (projectDir: string): void => {
  const timer = heartbeatTimers.get(projectDir);
  if (!timer) {
    return;
  }
  clearInterval(timer);
  heartbeatTimers.delete(projectDir);
  localStorage.removeItem(getPresenceKey(projectDir));
};
