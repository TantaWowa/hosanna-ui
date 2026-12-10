import { create } from 'zustand';
import type { TreeNodeData, ShortTreeNodeType } from '../types';

export type FieldType = 'summaryInfo' | 'state' | 'allClassFields';

interface HosannaState {
  tree: ShortTreeNodeType | null;
  selectedId: string | null;
  selectedHid: string | null;
  selectedElement: TreeNodeData | null;
  connectionStatus: string;
  setConnectionStatus: (status: string) => void;
  setTree: (tree: ShortTreeNodeType | null) => void;
  setSelectedId: (id: string | null) => void;
  setSelectedHid: (_hid: string | null) => void;
  setSelectedElement: (element: TreeNodeData | null) => void;
}

export const useHosannaStore = create<HosannaState>((set) => ({
  tree: null,
  selectedId: null,
  selectedHid: null,
  selectedElement: null,
  connectionStatus: '',
  setConnectionStatus: (status) => set({ connectionStatus: status }),
  setTree: (tree) => set({ tree }),
  setSelectedId: (id) => set({ selectedId: id }),
  setSelectedHid: (hid) => set({ selectedHid: hid }),
  setSelectedElement: (element) => set({ selectedElement: element }),
}));
