import { createWithEqualityFn } from 'zustand/traditional';
import { devtools } from 'zustand/middleware';
import { shallow } from 'zustand/vanilla/shallow';

type MessageExpansionStore = {
  expandedGroups: Set<string>;
  setExpanded: (key: string, expanded: boolean) => void;
};

const DEVTOOLS_OPTIONS = {
  name: 'MessageExpansionStore',
  enabled: import.meta.env.DEV,
  serialize: { options: { set: true } },
};

export const useMessageExpansionStore = createWithEqualityFn<MessageExpansionStore>()(
  devtools(
    (set) => ({
      expandedGroups: new Set(),
      setExpanded: (key, expanded) => {
        set((state) => {
          if (state.expandedGroups.has(key) === expanded) {
            return state;
          }
          const expandedGroups = new Set(state.expandedGroups);
          if (expanded) {
            expandedGroups.add(key);
          } else {
            expandedGroups.delete(key);
          }
          return { expandedGroups };
        });
      },
    }),
    DEVTOOLS_OPTIONS,
  ),
  shallow,
);
