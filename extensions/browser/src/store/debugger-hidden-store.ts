import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const STORAGE_KEY = 'hosanna-debugger-hidden-subtrees';

export interface DebuggerHiddenState {
  /** Root view ids (_hid or id) whose subtrees are hidden from debugger trees and hit-testing. */
  hiddenRootIds: string[];
  addHiddenRoot: (id: string) => void;
  removeHiddenRoot: (id: string) => void;
  clearAll: () => void;
  isHiddenRoot: (id: string) => boolean;
}

export const useDebuggerHiddenStore = create<DebuggerHiddenState>()(
  persist(
    (set, get) => ({
      hiddenRootIds: [],
      addHiddenRoot: (id: string) => {
        if (!id) return;
        const prev = get().hiddenRootIds;
        if (prev.includes(id)) return;
        set({ hiddenRootIds: [...prev, id] });
      },
      removeHiddenRoot: (id: string) => {
        set({ hiddenRootIds: get().hiddenRootIds.filter((x) => x !== id) });
      },
      clearAll: () => set({ hiddenRootIds: [] }),
      isHiddenRoot: (id: string) => get().hiddenRootIds.includes(id),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({ hiddenRootIds: s.hiddenRootIds }),
    }
  )
);
