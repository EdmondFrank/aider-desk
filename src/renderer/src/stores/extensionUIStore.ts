import { useShallow } from 'zustand/react/shallow';
import { createWithEqualityFn } from 'zustand/traditional';
import { shallow } from 'zustand/vanilla/shallow';
import { devtools } from 'zustand/middleware';
import { ExtensionUIComponent, ExtensionUIRefreshData } from '@common/types';
import { ExtensionDisplayAPI } from '@common/api';

type ComponentBatch = {
  all: ExtensionUIComponent[];
  byPlacement: Map<string, ExtensionUIComponent[]>;
};

const EMPTY_COMPONENTS: ExtensionUIComponent[] = [];
const pendingComponentBatches = new Map<string, Promise<ComponentBatch | undefined>>();
const SIDEBAR_BADGES_PLACEMENT = 'task-sidebar-item-badges';
const getComponentsCacheKey = (projectDir?: string, taskId?: string, placement?: string) => JSON.stringify([projectDir, taskId, placement]);
const getComponentsScope = (key: string) => JSON.parse(key) as [string | null, string | null, string | null];

const getRequestedPlacement = (placement?: string) => (placement === SIDEBAR_BADGES_PLACEMENT ? placement : undefined);

const selectComponents = (batch: ComponentBatch | undefined, placement?: string) =>
  batch && (placement ? (batch.byPlacement.get(placement) ?? EMPTY_COMPONENTS) : batch.all);

const getCachedComponents = (componentsMap: Map<string, ComponentBatch>, placement?: string, projectDir?: string, taskId?: string) => {
  const batch = componentsMap.get(getComponentsCacheKey(projectDir, taskId));
  const narrowPlacement = getRequestedPlacement(placement);
  return selectComponents(batch ?? (narrowPlacement ? componentsMap.get(getComponentsCacheKey(projectDir, taskId, narrowPlacement)) : undefined), placement);
};

export const getDataCacheKey = (extensionId: string, componentId: string, projectDir?: string, taskId?: string): string =>
  `${extensionId}:${componentId}:${projectDir || ''}:${taskId || ''}`;

interface ExtensionUIState {
  componentsMap: Map<string, ComponentBatch>;
  dataMap: Map<string, unknown>;
  dataLoadedMap: Map<string, boolean>;
  loadingData: Set<string>;
}

interface ExtensionUIActions {
  loadComponents: (api: ExtensionDisplayAPI, placement?: string, projectDir?: string, taskId?: string) => Promise<ExtensionUIComponent[]>;
  loadComponentData: (
    api: ExtensionDisplayAPI,
    extensionId: string,
    componentId: string,
    projectDir?: string,
    taskId?: string,
    forceRefresh?: boolean,
  ) => Promise<unknown>;
  handleRefreshEvent: (api: ExtensionDisplayAPI, data: ExtensionUIRefreshData) => void;
  invalidateData: (extensionId?: string, componentId?: string, projectDir?: string, taskId?: string) => void;
  getComponents: (placement?: string, projectDir?: string, taskId?: string) => ExtensionUIComponent[] | undefined;
  getComponentData: (extensionId: string, componentId: string, projectDir?: string, taskId?: string) => unknown;
  isDataLoaded: (extensionId: string, componentId: string, projectDir?: string, taskId?: string) => boolean;
  cleanupTaskCache: (projectDir: string, taskId: string) => void;
  cleanupProjectCache: (projectDir: string) => void;
}

type ExtensionUIStore = ExtensionUIState & ExtensionUIActions;

const DEVTOOLS_OPTIONS = {
  name: 'ExtensionUIStore',
  enabled: import.meta.env.DEV,
  serialize: {
    options: {
      map: true,
      set: true,
    },
  },
};

export const useExtensionUIStore = createWithEqualityFn<ExtensionUIStore>()(
  devtools(
    (set, get) => ({
      componentsMap: new Map(),
      dataMap: new Map(),
      dataLoadedMap: new Map(),
      loadingData: new Set(),

      loadComponents: async (api, placement, projectDir, taskId) => {
        const cached = getCachedComponents(get().componentsMap, placement, projectDir, taskId);
        if (cached) {
          return cached;
        }

        const requestedPlacement = getRequestedPlacement(placement);
        const cacheKey = getComponentsCacheKey(projectDir, taskId, requestedPlacement);
        let pending = pendingComponentBatches.get(cacheKey);
        if (!pending) {
          const request = Promise.resolve().then(async () => {
            try {
              if (pendingComponentBatches.get(cacheKey) !== request) {
                return undefined;
              }

              const all = await api.getExtensionUIComponents(requestedPlacement, projectDir, taskId);
              if (pendingComponentBatches.get(cacheKey) !== request) {
                return undefined;
              }

              const byPlacement = new Map<string, ExtensionUIComponent[]>();
              for (const component of all) {
                const group = byPlacement.get(component.placement);
                if (group) {
                  group.push(component);
                } else {
                  byPlacement.set(component.placement, [component]);
                }
              }
              const batch = { all, byPlacement };
              set((state) => ({ componentsMap: new Map(state.componentsMap).set(cacheKey, batch) }));
              return batch;
            } catch (error) {
              // eslint-disable-next-line no-console
              console.error('Failed to load extension UI components:', error);
              return undefined;
            } finally {
              if (pendingComponentBatches.get(cacheKey) === request) {
                pendingComponentBatches.delete(cacheKey);
              }
            }
          });
          pendingComponentBatches.set(cacheKey, request);
          pending = request;
        }

        return selectComponents(await pending, placement) ?? EMPTY_COMPONENTS;
      },

      loadComponentData: async (api, extensionId, componentId, projectDir, taskId, forceRefresh = false) => {
        const cacheKey = getDataCacheKey(extensionId, componentId, projectDir, taskId);
        const state = get();
        const hasCachedData = state.dataMap.has(cacheKey);
        const isLoaded = state.dataLoadedMap.get(cacheKey) || false;

        // Return cached if available and not forcing refresh
        if (hasCachedData && isLoaded && !forceRefresh) {
          return state.dataMap.get(cacheKey);
        }

        // Prevent duplicate requests (only block if no cached data to show)
        if (state.loadingData.has(cacheKey)) {
          // If we have cached data, return it immediately (stale-while-revalidate)
          if (hasCachedData && isLoaded) {
            return state.dataMap.get(cacheKey);
          }
          // Otherwise wait for the pending request
          return new Promise((resolve) => {
            const checkLoaded = () => {
              const currentState = get();
              if (!currentState.loadingData.has(cacheKey)) {
                resolve(currentState.dataMap.get(cacheKey));
              } else {
                setTimeout(checkLoaded, 50);
              }
            };
            checkLoaded();
          });
        }

        // Mark as loading
        set((state) => ({
          loadingData: new Set(state.loadingData).add(cacheKey),
        }));

        try {
          const data = await api.getUIExtensionData(extensionId, componentId, projectDir, taskId);

          set((state) => {
            const existingData = state.dataMap.get(cacheKey);
            const dataChanged = existingData === undefined || JSON.stringify(data) !== JSON.stringify(existingData);

            const newDataMap = dataChanged ? new Map(state.dataMap) : state.dataMap;
            if (dataChanged) {
              newDataMap.set(cacheKey, data);
            }
            const newDataLoadedMap = new Map(state.dataLoadedMap);
            newDataLoadedMap.set(cacheKey, true);
            const newLoadingData = new Set(state.loadingData);
            newLoadingData.delete(cacheKey);
            return {
              ...(dataChanged ? { dataMap: newDataMap } : {}),
              dataLoadedMap: newDataLoadedMap,
              loadingData: newLoadingData,
            };
          });

          return data;
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error(`Failed to load extension UI data for ${extensionId}/${componentId}:`, error);

          set((state) => {
            const newLoadingData = new Set(state.loadingData);
            newLoadingData.delete(cacheKey);
            return { loadingData: newLoadingData };
          });

          // Return cached data on error if available
          return hasCachedData ? get().dataMap.get(cacheKey) : undefined;
        }
      },

      handleRefreshEvent: (api, data) => {
        if (!data.reloadComponents) {
          return;
        }

        const matchesScope = (key: string) => {
          const [projectDir, taskId] = getComponentsScope(key);
          return (data.projectDir === undefined || data.projectDir === projectDir) && (data.taskId === undefined || data.taskId === taskId);
        };
        const pendingKeys = [...pendingComponentBatches.keys()].filter(matchesScope);
        pendingKeys.forEach((key) => pendingComponentBatches.delete(key));

        const componentsMap = new Map(get().componentsMap);
        for (const key of componentsMap.keys()) {
          if (matchesScope(key)) {
            componentsMap.delete(key);
          }
        }
        if (componentsMap.size !== get().componentsMap.size) {
          set({ componentsMap });
        }

        // Consumers of an in-flight batch already see undefined, so invalidating alone would not restart their effects.
        for (const key of pendingKeys) {
          const [projectDir, taskId, placement] = getComponentsScope(key);
          void get().loadComponents(api, placement ?? undefined, projectDir ?? undefined, taskId ?? undefined);
        }
      },

      invalidateData: (extensionId, componentId, projectDir, taskId) => {
        if (extensionId === undefined && componentId === undefined && projectDir === undefined && taskId === undefined) {
          // Clear all
          set({ dataMap: new Map(), dataLoadedMap: new Map() });
          return;
        }

        const cacheKey = getDataCacheKey(extensionId || '', componentId || '', projectDir, taskId);
        set((state) => {
          const newDataMap = new Map(state.dataMap);
          const newDataLoadedMap = new Map(state.dataLoadedMap);
          // If partial key, find all matching
          if (!extensionId || !componentId) {
            newDataMap.forEach((_, key) => {
              if ((extensionId === undefined || key.startsWith(extensionId + ':')) && (componentId === undefined || key.includes(':' + componentId + ':'))) {
                newDataMap.delete(key);
                newDataLoadedMap.delete(key);
              }
            });
          } else {
            newDataMap.delete(cacheKey);
            newDataLoadedMap.delete(cacheKey);
          }
          return { dataMap: newDataMap, dataLoadedMap: newDataLoadedMap };
        });
      },

      getComponents: (placement, projectDir, taskId) => getCachedComponents(get().componentsMap, placement, projectDir, taskId),

      getComponentData: (extensionId, componentId, projectDir, taskId) => {
        const cacheKey = getDataCacheKey(extensionId, componentId, projectDir, taskId);
        const state = get();
        const isLoaded = state.dataLoadedMap.get(cacheKey) || false;

        if (!isLoaded) {
          return undefined;
        }

        return state.dataMap.get(cacheKey);
      },

      isDataLoaded: (extensionId, componentId, projectDir, taskId) => {
        const cacheKey = getDataCacheKey(extensionId, componentId, projectDir, taskId);
        return get().dataLoadedMap.get(cacheKey) || false;
      },

      cleanupTaskCache: (projectDir, taskId) => {
        const cacheKey = getComponentsCacheKey(projectDir, taskId);
        const badgesKey = getComponentsCacheKey(projectDir, taskId, SIDEBAR_BADGES_PLACEMENT);
        pendingComponentBatches.delete(cacheKey);
        pendingComponentBatches.delete(badgesKey);
        set((state) => {
          const taskSuffix = `:${taskId}`;
          const projectPattern = `:${projectDir}:`;
          const newComponentsMap = new Map(state.componentsMap);
          newComponentsMap.delete(cacheKey);
          newComponentsMap.delete(badgesKey);
          const newDataMap = new Map(state.dataMap);
          const newDataLoadedMap = new Map(state.dataLoadedMap);

          for (const key of newDataMap.keys()) {
            if (key.endsWith(taskSuffix) && key.includes(projectPattern)) {
              newDataMap.delete(key);
              newDataLoadedMap.delete(key);
            }
          }

          return { componentsMap: newComponentsMap, dataMap: newDataMap, dataLoadedMap: newDataLoadedMap };
        });
      },

      cleanupProjectCache: (projectDir) => {
        const matchesProject = (key: string) => getComponentsScope(key)[0] === projectDir;
        for (const key of pendingComponentBatches.keys()) {
          if (matchesProject(key)) {
            pendingComponentBatches.delete(key);
          }
        }
        set((state) => {
          const projectPattern = `:${projectDir}:`;
          const newComponentsMap = new Map(state.componentsMap);
          const newDataMap = new Map(state.dataMap);
          const newDataLoadedMap = new Map(state.dataLoadedMap);

          for (const key of newComponentsMap.keys()) {
            if (matchesProject(key)) {
              newComponentsMap.delete(key);
            }
          }
          for (const key of newDataMap.keys()) {
            if (key.includes(projectPattern)) {
              newDataMap.delete(key);
              newDataLoadedMap.delete(key);
            }
          }

          return { componentsMap: newComponentsMap, dataMap: newDataMap, dataLoadedMap: newDataLoadedMap };
        });
      },
    }),
    DEVTOOLS_OPTIONS,
  ),
  shallow,
);

// Module-level action functions (no hook subscription required)
export const loadExtensionUIComponents = (api: ExtensionDisplayAPI, placement?: string, projectDir?: string, taskId?: string) =>
  useExtensionUIStore.getState().loadComponents(api, placement, projectDir, taskId);

export const loadExtensionComponentData = (
  api: ExtensionDisplayAPI,
  extensionId: string,
  componentId: string,
  projectDir?: string,
  taskId?: string,
  forceRefresh?: boolean,
) => useExtensionUIStore.getState().loadComponentData(api, extensionId, componentId, projectDir, taskId, forceRefresh);

export const subscribeToExtensionComponentReloads = (api: ExtensionDisplayAPI) =>
  api.onExtensionUIRefresh((data) => useExtensionUIStore.getState().handleRefreshEvent(api, data));

export const isExtensionUIDataLoaded = (extensionId: string, componentId: string, projectDir?: string, taskId?: string) =>
  useExtensionUIStore.getState().isDataLoaded(extensionId, componentId, projectDir, taskId);

export const getExtensionComponentData = (extensionId: string, componentId: string, projectDir?: string, taskId?: string) =>
  useExtensionUIStore.getState().getComponentData(extensionId, componentId, projectDir, taskId);

// Selector hooks for optimized re-renders
export const useExtensionComponents = (placement?: string, projectDir?: string, taskId?: string): ExtensionUIComponent[] | undefined => {
  return useExtensionUIStore(useShallow((state) => getCachedComponents(state.componentsMap, placement, projectDir, taskId)));
};

export const useExtensionComponentData = (extensionId: string, componentId: string, projectDir?: string, taskId?: string): unknown => {
  const cacheKey = getDataCacheKey(extensionId, componentId, projectDir, taskId);
  return useExtensionUIStore((state) => state.dataMap.get(cacheKey));
};

export const cleanupTaskCache = (projectDir: string, taskId: string) => useExtensionUIStore.getState().cleanupTaskCache(projectDir, taskId);

export const cleanupProjectCache = (projectDir: string) => useExtensionUIStore.getState().cleanupProjectCache(projectDir);
