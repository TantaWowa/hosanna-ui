import { create } from 'zustand';
import type { RegistryNode, RegistryTreeNode } from '../types/store';
import { buildRegistryTree } from '../utils/registryTreeBuilder';

interface RegistryState {
  registry: RegistryNode[] | null;
  registryTree: RegistryTreeNode | null;
  selectedId: string | null;
  selectedKey: string | null;
  setRegistry: (registry: RegistryNode[]) => void;
  clearRegistry: () => void;
  setSelectedId: (id: string | null) => void;
  setSelectedKey: (key: string | null) => void;
  updateRegistryItem: (key: string, value: unknown) => void;
  addRegistryItem: (key: string, value: unknown) => void;
  removeRegistryItem: (key: string) => void;
}

export const useRegistryStore = create<RegistryState>((set, get) => ({
  registry: null,
  registryTree: null,
  selectedId: null,
  selectedKey: null,

  setRegistry: (registry) => {
    const registryTree = registry ? buildRegistryTree(registry) : null;
    set({ registry, registryTree });
  },

  clearRegistry: () => set({
    registry: null,
    registryTree: null,
    selectedId: null,
    selectedKey: null
  }),

  setSelectedId: (id) => set({ selectedId: id }),

  setSelectedKey: (key) => set({ selectedKey: key }),

  updateRegistryItem: (key: string, value: unknown) => {
    const { registry } = get();
    if (!registry) return;

    const updatedRegistry = registry.map(item =>
      item.key === key ? { ...item, value } : item
    );

    get().setRegistry(updatedRegistry);
  },

  addRegistryItem: (key: string, value: unknown) => {
    const { registry } = get();
    if (!registry) return;

    const newItem: RegistryNode = {
      id: key,
      key,
      value,
    };

    const updatedRegistry = [...registry, newItem];
    get().setRegistry(updatedRegistry);
  },

  removeRegistryItem: (key: string) => {
    const { registry } = get();
    if (!registry) return;

    const updatedRegistry = registry.filter(item => item.key !== key);
    get().setRegistry(updatedRegistry)
    
    const { selectedKey } = get();
    if (selectedKey === key) {
      set({ selectedId: null, selectedKey: null });
    }
  },
}));
