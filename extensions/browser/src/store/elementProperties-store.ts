import { create } from 'zustand';

export interface MappedProperty {
  propertyName: string;
  source: 'data' | 'view' | 'fn';
  path: string;
  currentValue?: string | null;
}

export interface ElementPropertiesState {
  breadcrumbs: string[];
  objDetails: Record<string, unknown> | null;
  hsObjDetails: Record<string, unknown> | null;
  sgObjDetails: Record<string, unknown> | null;
  cvObjDetails: Record<string, unknown> | null;
  iocObjDetails: Record<string, unknown> | null;
  fullObjDetails: Record<string, unknown> | null;
  hasStateAvailable: boolean;
  mappedProperties: MappedProperty[] | null;
  loading: boolean;
  setBreadcrumbs: (breadcrumbs: string[]) => void;
  addBreadcrumb: (breadcrumb: string) => void;
  setObjDetails: (objDetails: Record<string, unknown> | null) => void;
  setHsObjDetails: (hsObjDetails: Record<string, unknown> | null) => void;
  setSgObjDetails: (sgObjDetails: Record<string, unknown> | null) => void;
  setCvObjDetails: (cvObjDetails: Record<string, unknown> | null) => void;
  setIocObjDetails: (iocObjDetails: Record<string, unknown> | null) => void;
  setFullObjDetails: (fullObjDetails: Record<string, unknown> | null) => void;
  setHasStateAvailable: (hasState: boolean) => void;
  setMappedProperties: (mappedProperties: MappedProperty[] | null) => void;
  setLoading: (loading: boolean) => void;
  clearObjDetails: () => void;
  updateFullObjDetailsIfEmpty: (data: Record<string, unknown>) => void;
}

export const useElementPropertiesStore = create<ElementPropertiesState>((set) => ({
  breadcrumbs: [],
  objDetails: null,
  hsObjDetails: null,
  sgObjDetails: null,
  cvObjDetails: null,
  iocObjDetails: null,
  fullObjDetails: null,
  hasStateAvailable: false,
  mappedProperties: null,
  loading: false,
  setBreadcrumbs: (breadcrumbs) => set({ breadcrumbs }),
  addBreadcrumb: (breadcrumb) => set((state) => ({ breadcrumbs: [...state.breadcrumbs, breadcrumb] })),
  setObjDetails: (objDetails) => set({ objDetails, loading: false }),
  setHsObjDetails: (hsObjDetails) => set({ hsObjDetails, loading: false }),
  setSgObjDetails: (sgObjDetails) => set({ sgObjDetails, loading: false }),
  setCvObjDetails: (cvObjDetails) => set({ cvObjDetails, loading: false }),
  setIocObjDetails: (iocObjDetails) => set({ iocObjDetails, loading: false }),
  setFullObjDetails: (fullObjDetails) => set({ fullObjDetails }),
  setHasStateAvailable: (hasState) => set({ hasStateAvailable: hasState }),
  setMappedProperties: (mappedProperties) => set({ mappedProperties }),
  setLoading: (loading) => set({ loading }),
  clearObjDetails: () => set({
    objDetails: {},
    hsObjDetails: null,
    sgObjDetails: null,
    cvObjDetails: null,
    iocObjDetails: null,
    fullObjDetails: null,
    breadcrumbs: [],
    hasStateAvailable: false,
    mappedProperties: null,
    loading: false,
  }),
  updateFullObjDetailsIfEmpty: (data) => set((state) => ({
    fullObjDetails: state.fullObjDetails || data
  })),
}));
