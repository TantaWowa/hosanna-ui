import { create } from 'zustand';
import type { IGetInstancePoolResponse, IPoolInstanceDebugInfo } from '../types/websocketResponses';

interface InstancePoolProperty {
  key: string;
  value: string;
}

export type PoolPanelMode = 'instance' | 'node';

/** Right-hand property sheet in Instance Pool tab (mirrors HS / SG panels). */
export type InstancePoolPropertySheetKind = 'hs' | 'sg';

interface InstancePoolState {
  /** Legacy flat list from older app responses */
  properties: InstancePoolProperty[] | null;
  /** Rich payload from current GetInstancePool */
  instancePool: IGetInstancePoolResponse['instancePool'] | null;
  nodePool: IGetInstancePoolResponse['nodePool'] | null;
  fragmentDangling: NonNullable<IGetInstancePoolResponse['fragmentDangling']>;
  setProperties: (properties: InstancePoolProperty[]) => void;
  setData: (data: IGetInstancePoolResponse) => void;

  /** Panel UI — survives navigating away from Instance Pool tab */
  poolPanelMode: PoolPanelMode;
  showDanglingOnly: boolean;
  expandedGroupKeys: Record<string, boolean>;
  fragmentSectionOpen: boolean;
  autoUpdate: boolean;
  setPoolPanelMode: (mode: PoolPanelMode) => void;
  setShowDanglingOnly: (value: boolean) => void;
  toggleExpandedGroup: (key: string) => void;
  setFragmentSectionOpen: (value: boolean) => void;
  setAutoUpdate: (value: boolean) => void;

  propertySheetKind: InstancePoolPropertySheetKind | null;
  propertySheetSelectedId: string | null;
  /** Snapshot row when opening the sheet from an instance-pool row (for ViewStruct-only sheet). */
  propertySheetPoolRow: IPoolInstanceDebugInfo | null;
  setPropertySheet: (
    kind: InstancePoolPropertySheetKind | null,
    id: string | null,
    poolRow?: IPoolInstanceDebugInfo | null
  ) => void;
}

export const useInstancePoolStore = create<InstancePoolState>((set) => ({
  properties: null,
  instancePool: null,
  nodePool: null,
  fragmentDangling: [],
  setProperties: (properties) =>
    set({
      properties,
      instancePool: null,
      nodePool: null,
      fragmentDangling: [],
    }),
  setData: (data) =>
    set({
      properties: data.properties ?? null,
      instancePool: data.instancePool ?? null,
      nodePool: data.nodePool ?? null,
      fragmentDangling: data.fragmentDangling ?? [],
    }),

  poolPanelMode: 'instance',
  showDanglingOnly: false,
  expandedGroupKeys: {},
  fragmentSectionOpen: true,
  autoUpdate: false,
  propertySheetKind: null,
  propertySheetSelectedId: null,
  propertySheetPoolRow: null,
  setPropertySheet: (kind, id, poolRow) =>
    set({
      propertySheetKind: kind,
      propertySheetSelectedId: id,
      propertySheetPoolRow: poolRow ?? null,
    }),
  setPoolPanelMode: (mode) =>
    set((s) => ({
      poolPanelMode: mode,
      ...(s.poolPanelMode !== mode
        ? { propertySheetKind: null, propertySheetSelectedId: null, propertySheetPoolRow: null }
        : {}),
    })),
  setShowDanglingOnly: (value) => set({ showDanglingOnly: value }),
  toggleExpandedGroup: (key) =>
    set((s) => ({
      expandedGroupKeys: { ...s.expandedGroupKeys, [key]: !s.expandedGroupKeys[key] },
    })),
  setFragmentSectionOpen: (value) => set({ fragmentSectionOpen: value }),
  setAutoUpdate: (value) => set({ autoUpdate: value }),
}));
