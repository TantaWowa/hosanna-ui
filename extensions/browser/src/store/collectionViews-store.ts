import { create } from 'zustand';
import type { CollectionViewItem, CollectionViewRowType, CollectionViewRowCellType, FragmentElement, ViewElement } from '../types/store';

interface CollectionViewState {
  collectionViews: CollectionViewItem[] | null;
  selectedId: string | null;
  selectedHid: string | null;
  selectedElement: CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement | null;
  pendingSelectHid: string | null;
  setCollectionViews: (data: CollectionViewItem[]) => void;
  setSelectedId: (id: string | null) => void;
  setSelectedHid: (_hid: string | null) => void;
  setSelectedElement: (data: CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement) => void;
  setPendingSelectHid: (_hid: string | null) => void;
  clearCollectionViews: () => void;
}

export const useCollectionViewsStore = create<CollectionViewState>((set) => ({
  collectionViews: null,
  selectedId: null,
  selectedHid: null,
  selectedElement: null,
  pendingSelectHid: null,
  setCollectionViews: (data) => set({ collectionViews: data }),
  setSelectedId: (id) => set({ selectedId: id }),
  setSelectedHid: (hid) => set({ selectedHid: hid }),
  setSelectedElement: (data) => set({ selectedElement: data }),
  setPendingSelectHid: (hid) => set({ pendingSelectHid: hid }),
  clearCollectionViews: () => set({ collectionViews: null, pendingSelectHid: null }),
}));