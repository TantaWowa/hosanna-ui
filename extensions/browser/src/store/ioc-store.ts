import { create } from 'zustand';

interface IoCState {
  list: { id: string }[] | null;
  selectedId: string | null;
  details: Record<string, unknown> | null;
  setList: (list: { id: string }[]) => void;
  setSelectedId: (id: string | null) => void;
  setDetails: (details: Record<string, unknown> | null) => void;
}

export const useIoCStore = create<IoCState>((set) => ({
  list: null,
  selectedId: null,
  details: null,
  setList: (list) => set({ list }),
  setSelectedId: (id) => set({ selectedId: id }),
  setDetails: (details) => set({ details }),
}));
