import { create } from 'zustand';
import type { ErrorComponentType } from '../types/store';

interface ErrorsStore {
  errors: ErrorComponentType[];
  errorsDismissed: boolean;
  showErrorsPanel: boolean;
  removeError: (_hid: string) => void;
  clearErrors: () => void;
  setErrors: (errors: ErrorComponentType[]) => void;
  setErrorsDismissed: (dismissed: boolean) => void;
  setShowErrorsPanel: (show: boolean) => void;
}

export const useErrorsStore = create<ErrorsStore>((set) => ({
  errors: [],
  errorsDismissed: false,
  showErrorsPanel: true,
  setErrors: (errors) => set({ errors }),
  setErrorsDismissed: (errorsDismissed) => set({ errorsDismissed }),
  setShowErrorsPanel: (showErrorsPanel) => set({ showErrorsPanel }),
  removeError: (hid) =>
    set((state) => ({
      errors: state.errors.filter((error) => error._hid !== hid),
    })),
  clearErrors: () => set({ errors: [] }),
}));
