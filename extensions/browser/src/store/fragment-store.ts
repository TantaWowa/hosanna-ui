import { create } from 'zustand';
import { type FragmentResponseType, type FragmentCountsType, type FragmentType, type FragmentElement } from '../types/store';
import { useCollectionViewsStore } from './collectionViews-store';

interface FragmentState {
  fragments: FragmentType[] | null;
  fragmentCounts: FragmentCountsType | null;
  setFragmentData: (data: FragmentResponseType) => void;

  expandedStyleKeys: Record<string, boolean>;
  autoUpdate: boolean;
  toggleExpandedStyleKey: (key: string) => void;
  setAutoUpdate: (value: boolean) => void;

  /** Right panel: mirrors CV details (GetCollectionViewDetails); includes `parentFragmentHid` for wire payloads. */
  propertySheetSelectedHid: string | null;
  propertySheetElement: (FragmentElement & { parentFragmentHid?: string }) | null;
  setPropertySheet: (fragment: FragmentType | null) => void;
}

function detailHidForFragment(fragment: FragmentType): string | undefined {
  const v = fragment.view?._hid;
  if (v) return v;
  if (fragment.id) return fragment.id;
  return undefined;
}

export const useFragmentStore = create<FragmentState>((set) => ({
  fragments: null,
  fragmentCounts: null,
  setFragmentData: (data) => set({ fragments: data.fragments, fragmentCounts: data.fragmentCounts }),

  expandedStyleKeys: {},
  autoUpdate: false,
  toggleExpandedStyleKey: (key) =>
    set((s) => ({
      expandedStyleKeys: { ...s.expandedStyleKeys, [key]: !s.expandedStyleKeys[key] },
    })),
  setAutoUpdate: (value) => set({ autoUpdate: value }),

  propertySheetSelectedHid: null,
  propertySheetElement: null,
  setPropertySheet: (fragment) => {
    if (fragment == null) {
      set({ propertySheetSelectedHid: null, propertySheetElement: null });
      return;
    }
    const hid = detailHidForFragment(fragment);
    if (!hid) {
      set({ propertySheetSelectedHid: null, propertySheetElement: null });
      return;
    }
    const parentFragmentHid =
      fragment.owner?._hid != null ? `frag_${fragment.owner._hid}` : undefined;
    const element = {
      ...fragment,
      _hid: hid,
      type: 'fragment' as const,
      label: fragment.styleKey ?? fragment.id ?? hid,
      ...(parentFragmentHid != null ? { parentFragmentHid } : {}),
    } as FragmentElement & { parentFragmentHid?: string };
    useCollectionViewsStore.getState().setSelectedId(hid);
    useCollectionViewsStore.getState().setSelectedHid(hid);
    useCollectionViewsStore.getState().setSelectedElement(element);
    set({
      propertySheetSelectedHid: hid,
      propertySheetElement: element,
    });
  },
}));
