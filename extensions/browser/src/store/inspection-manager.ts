import { create } from 'zustand';
import { sendMessageToServer } from '../utils/socketUtils';
import { WebSocketMessageEnum } from '../types';

type InspectionMode = 'none' | 'mouse' | 'simulator';

interface InspectionState {
  currentMode: InspectionMode;
  isMouseHighlightingEnabled: boolean;
  isSimulatorHighlightingEnabled: boolean;

  // Centralized methods to prevent conflicts
  enableMouseInspection: () => void;
  enableSimulatorInspection: () => void;
  disableAllInspection: () => void;

  // Individual setters (for backward compatibility)
  setMouseHighlighting: (enabled: boolean) => void;
  setSimulatorHighlighting: (enabled: boolean) => void;
}

export const useInspectionManager = create<InspectionState>()((set, get) => ({
  currentMode: 'mouse',
  isMouseHighlightingEnabled: true,
  isSimulatorHighlightingEnabled: false,

  enableMouseInspection: () => {
    set({
      currentMode: 'mouse',
      isMouseHighlightingEnabled: true,
      isSimulatorHighlightingEnabled: false
    });
    sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: true });
  },

  enableSimulatorInspection: () => {
    set({
      currentMode: 'simulator',
      isMouseHighlightingEnabled: false,
      isSimulatorHighlightingEnabled: true
    });
    // Add simulator-specific WebSocket message if needed
  },

  disableAllInspection: () => {
    set({
      currentMode: 'none',
      isMouseHighlightingEnabled: false,
      isSimulatorHighlightingEnabled: false
    });
    sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled: false });
  },

  setMouseHighlighting: (enabled: boolean) => {
    if (enabled && get().currentMode === 'simulator') {
      // Prevent enabling mouse inspection if simulator is active
      return;
    }
    set({ isMouseHighlightingEnabled: enabled });
    sendMessageToServer(WebSocketMessageEnum.SetHighlightingEnabled, { enabled });
  },

  setSimulatorHighlighting: (enabled: boolean) => {
    if (enabled && get().currentMode === 'mouse') {
      // Prevent enabling simulator inspection if mouse is active
      return;
    }
    set({ isSimulatorHighlightingEnabled: enabled });
  },
}));
