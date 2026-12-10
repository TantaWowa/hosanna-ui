import { create } from 'zustand';
import { WebSocketMessageEnum } from '../types';
import { sendMessageToServer } from '../utils/socketUtils';
import type { WebSocketPayloadMap } from '../types/websocketPayloads';

export type DiagnosticResponseEntry = {
  command: WebSocketMessageEnum;
  data: unknown;
  receivedAt: number;
};

export type PlatformWarningEntry = {
  message: string;
  appId?: string;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
};

type LoadingByCommand = Partial<Record<WebSocketMessageEnum, boolean>>;
type ResponsesByCommand = Partial<Record<WebSocketMessageEnum, DiagnosticResponseEntry>>;

interface DiagnosticsState {
  responses: ResponsesByCommand;
  loadingByCommand: LoadingByCommand;
  platformWarnings: PlatformWarningEntry[];
  setDiagnosticResponse: (command: WebSocketMessageEnum, data: unknown) => void;
  setCommandLoading: (command: WebSocketMessageEnum, loading: boolean) => void;
  recordPlatformWarning: (message: string, appId?: string) => void;
  clearDiagnosticResponse: (command: WebSocketMessageEnum) => void;
  clearAllDiagnostics: () => void;
}

const initialState = {
  responses: {},
  loadingByCommand: {},
  platformWarnings: [],
};

function isPlatformWarningMessage(message: string): boolean {
  return message.includes('[hsPlatforms]');
}

export const useDiagnosticsStore = create<DiagnosticsState>((set) => ({
  ...initialState,
  setDiagnosticResponse: (command, data) =>
    set((state) => ({
      responses: {
        ...state.responses,
        [command]: { command, data, receivedAt: Date.now() },
      },
      loadingByCommand: {
        ...state.loadingByCommand,
        [command]: false,
      },
    })),
  setCommandLoading: (command, loading) =>
    set((state) => ({
      loadingByCommand: {
        ...state.loadingByCommand,
        [command]: loading,
      },
    })),
  recordPlatformWarning: (message, appId) =>
    set((state) => {
      if (!isPlatformWarningMessage(message)) return state;
      const now = Date.now();
      const existingIndex = state.platformWarnings.findIndex(
        (warning) => warning.message === message && warning.appId === appId
      );
      if (existingIndex === -1) {
        return {
          platformWarnings: [
            {
              message,
              appId,
              count: 1,
              firstSeenAt: now,
              lastSeenAt: now,
            },
            ...state.platformWarnings,
          ],
        };
      }

      const next = [...state.platformWarnings];
      const existing = next[existingIndex];
      next[existingIndex] = {
        ...existing,
        count: existing.count + 1,
        lastSeenAt: now,
      };
      return { platformWarnings: next };
    }),
  clearDiagnosticResponse: (command) =>
    set((state) => {
      const next = { ...state.responses };
      delete next[command];
      return { responses: next };
    }),
  clearAllDiagnostics: () => set(initialState),
}));

export function isDiagnosticsResponseCommand(command: WebSocketMessageEnum): boolean {
  return DIAGNOSTIC_RESPONSE_COMMANDS.has(command);
}

export function recordPlatformWarning(message: string, appId?: string): void {
  useDiagnosticsStore.getState().recordPlatformWarning(message, appId);
}

export function requestDiagnosticCommand<T extends WebSocketMessageEnum>(
  command: T,
  payload?: WebSocketPayloadMap[T]
): void {
  useDiagnosticsStore.getState().setCommandLoading(command, true);
  const sendDynamicMessage = sendMessageToServer as (
    command: WebSocketMessageEnum,
    payload?: unknown
  ) => void;
  sendDynamicMessage(command, payload);
}

export function resetDiagnosticsStoreForTests(): void {
  useDiagnosticsStore.setState(initialState);
}

export const DIAGNOSTIC_RESPONSE_COMMANDS = new Set<WebSocketMessageEnum>([
  WebSocketMessageEnum.GetAppStructure,
  WebSocketMessageEnum.VerifyOnScreen,
  WebSocketMessageEnum.GetFocusGraph,
  WebSocketMessageEnum.GetFocusResolutionTrace,
  WebSocketMessageEnum.GetNativeViewHierarchy,
  WebSocketMessageEnum.CaptureScreenshot,
  WebSocketMessageEnum.ReloadPage,
  WebSocketMessageEnum.SetFocusTracing,
  WebSocketMessageEnum.SetRenderTracing,
  WebSocketMessageEnum.GetRenderTrace,
  WebSocketMessageEnum.SetLifecycleTracing,
  WebSocketMessageEnum.GetViewLifecycle,
  WebSocketMessageEnum.ValidateDataBindings,
  WebSocketMessageEnum.SetHandlerTracing,
  WebSocketMessageEnum.GetHandlerTrace,
  WebSocketMessageEnum.SetPerfTracing,
  WebSocketMessageEnum.GetPerfReport,
  WebSocketMessageEnum.ResetPerfData,
  WebSocketMessageEnum.SetCVRowLifecycleTracing,
  WebSocketMessageEnum.GetCVRowLifecycleTrace,
  WebSocketMessageEnum.SetRenderFrequencyTracing,
  WebSocketMessageEnum.GetRenderFrequencyTrace,
  WebSocketMessageEnum.GetGameDebugState,
  WebSocketMessageEnum.SendKeyEvent,
  WebSocketMessageEnum.GetGameControllerPairingState,
  WebSocketMessageEnum.OpenGameControllerPopup,
  WebSocketMessageEnum.CloseGameControllerPopup,
  WebSocketMessageEnum.SendGameControllerInput,
  WebSocketMessageEnum.ResetGameControllerPairings,
]);
