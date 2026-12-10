import { create } from 'zustand';
import type { ShortTreeNodeType } from '../types';

export type FieldType = 'summaryInfo' | 'state' | 'allClassFields';

interface SGNodeState {
  tree: ShortTreeNodeType | null;
  selectedId: string | null;
  selectedHid: string | null;
  selectedElement: ShortTreeNodeType | null;
  setTree: (tree: ShortTreeNodeType | null) => void;
  setSelectedId: (id: string | null) => void;
  setSelectedHid: (_hid: string | null) => void;
  setSelectedElement: (element: ShortTreeNodeType | null) => void;
}

export const useSGNodeStore = create<SGNodeState>((set) => ({
  tree: null,
  selectedId: null,
  selectedHid: null,
  selectedElement: null,
  setTree: (tree) => set({ tree }),
  setSelectedId: (id) => set({ selectedId: id }),
  setSelectedHid: (hid) => set({ selectedHid: hid }),
  setSelectedElement: (element) => set({ selectedElement: element }),
}));
