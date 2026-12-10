import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { WebSocketConnection } from '../types/store';
import { DEFAULT_SIMULATOR_POSITION } from '../components/DeviceSimulator/constants';
import type { LogLevel } from '../utils/loggingConfig';
import { configureLogging } from '../utils/loggingConfig';
import { discoverApps, type AppInfo } from '../utils/appDiscovery';

export type { AppInfo };

/**
 * Remote control target:
 * - `device` — Roku ECP only (discrete keypress; no true long-press down/up).
 * - `web` / `debugApp` — debugger management HTTP (`/keydown`/`/keyup`/`/keypress`) for hold + repeat semantics.
 */
export type RemoteTarget =
  | { type: 'device'; ip: string }
  | { type: 'web'; appId: string }
  | { type: 'debugApp'; appId: string };

interface SettingsState {
  isHighlightOnHover: boolean;
  autoHideGeneratedIds: boolean;
  highlightSelectedElement: boolean;
  autoScrollOnTabSwitch: boolean;
  wsType: WebSocketConnection;
  rokuIp: string;
  /** Saved device IPs for remote control (persisted locally) */
  deviceList: string[];
  /** Selected remote target: device IP or web app. Derived from rokuIp when null (backward compat). */
  remoteTarget: RemoteTarget | null;
  /** Persisted position of remote control panel after user drags it */
  remotePanelPosition: { left: number; top: number } | null;
  /** Last 20 submitted text values for remote control (persisted locally) */
  remoteTextHistory: string[];
  /** Remote panel collapsed (true = closed). Not persisted. */
  remotePanelCollapsed: boolean;
  /** Device simulator modal open. Not persisted. */
  deviceSimulatorOpen: boolean;
  /** Help modal open. Not persisted. */
  helpModalOpen: boolean;
  deviceSimulatorPosition: { left: number; top: number };
  sceneOverflowVisible: boolean;
  isHighlightingEnabled: boolean;
  rightPanelWidth: number;
  logLevel: LogLevel;
  noTrace: boolean;
  noDebug: boolean;
  noInfo: boolean;
  noLog: boolean;
  noWarn: boolean;
  noError: boolean;
  /** Editor protocol for stack trace links ('cursor' or 'vscode'). Persisted. */
  editorProtocol: 'cursor' | 'vscode';
  /** Absolute project source path for resolving stack trace file paths. Auto-populated from app, manually overridable. Persisted. */
  projectSourcePath: string;
  selectedAppId: string | null;
  /** True when user explicitly chose "No app connected"; prevents polling from auto-selecting an app */
  userChoseNoApp: boolean;
  availableApps: AppInfo[];
  setEditorProtocol: (value: 'cursor' | 'vscode') => void;
  setProjectSourcePath: (value: string) => void;
  setIsHighlightOnHover: (value: boolean) => void;
  setAutoHideGeneratedIds: (value: boolean) => void;
  setHighlightSelectedElement: (value: boolean) => void;
  setAutoScrollOnTabSwitch: (value: boolean) => void;
  setWsType: (value: WebSocketConnection) => void;
  setRokuIp: (ip: string) => void;
  addDevice: (ip: string) => void;
  removeDevice: (ip: string) => void;
  setRemoteTarget: (target: RemoteTarget | null) => void;
  setRemotePanelPosition: (pos: { left: number; top: number } | null) => void;
  addRemoteTextToHistory: (text: string) => void;
  setRemotePanelCollapsed: (collapsed: boolean) => void;
  setDeviceSimulatorOpen: (open: boolean) => void;
  setHelpModalOpen: (open: boolean) => void;
  setDeviceSimulatorPosition: (position: { left: number; top: number }) => void;
  setSceneOverflowVisible: (value: boolean) => void;
  setIsHighlightingEnabled: (value: boolean) => void;
  setRightPanelWidth: (width: number) => void;
  setLogLevel: (value: LogLevel) => void;
  setNoTrace: (value: boolean) => void;
  setNoDebug: (value: boolean) => void;
  setNoInfo: (value: boolean) => void;
  setNoLog: (value: boolean) => void;
  setNoWarn: (value: boolean) => void;
  setNoError: (value: boolean) => void;
  setSelectedApp: (appId: string | null) => void;
  setAvailableApps: (apps: AppInfo[]) => void;
  refreshAvailableApps: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      isHighlightOnHover: false,
      autoHideGeneratedIds: true,
      highlightSelectedElement: true,
      autoScrollOnTabSwitch: true,
      wsType: WebSocketConnection.Web,
      rokuIp: '',
      deviceList: [],
      remoteTarget: null,
      remotePanelPosition: null,
      remoteTextHistory: [],
      remotePanelCollapsed: true,
      deviceSimulatorOpen: false,
      helpModalOpen: false,
      deviceSimulatorPosition: DEFAULT_SIMULATOR_POSITION,
      sceneOverflowVisible: false,
      isHighlightingEnabled: true,
      rightPanelWidth: 600,
      logLevel: 'info' as LogLevel,
      noTrace: false,
      noDebug: false,
      noInfo: false,
      noLog: false,
      noWarn: false,
      noError: false,
      editorProtocol: 'cursor',
      projectSourcePath: '',
      selectedAppId: null,
      userChoseNoApp: false,
      availableApps: [],
      setEditorProtocol: (value) => set({ editorProtocol: value }),
      setProjectSourcePath: (value) => set({ projectSourcePath: value }),
      setIsHighlightOnHover: (value) => set({ isHighlightOnHover: value }),
      setAutoHideGeneratedIds: (value) => set({ autoHideGeneratedIds: value }),
      setHighlightSelectedElement: (value) => set({ highlightSelectedElement: value }),
      setAutoScrollOnTabSwitch: (value) => set({ autoScrollOnTabSwitch: value }),
      setWsType: (value) => set({ wsType: value }),
      setRokuIp: (ip) =>
        set((s) => ({
          rokuIp: ip,
          remoteTarget: ip
            ? { type: 'device', ip }
            : s.remoteTarget?.type === 'web' || s.remoteTarget?.type === 'debugApp'
              ? s.remoteTarget
              : null,
        })),
      addDevice: (ip) =>
        set((s) => {
          const trimmed = ip.trim();
          if (!trimmed || s.deviceList.includes(trimmed)) return s;
          return {
            rokuIp: trimmed,
            deviceList: [...s.deviceList, trimmed],
            remoteTarget: { type: 'device', ip: trimmed },
          };
        }),
      removeDevice: (ip) =>
        set((s) => {
          const next = s.deviceList.filter((d) => d !== ip);
          const newIp = s.rokuIp === ip ? (next[0] ?? '') : s.rokuIp;
          const wasSelected = s.remoteTarget?.type === 'device' && s.remoteTarget.ip === ip;
          const newTarget = wasSelected
            ? (next[0] ? { type: 'device' as const, ip: next[0] } : null)
            : s.remoteTarget;
          return { deviceList: next, rokuIp: newIp, remoteTarget: newTarget };
        }),
      setRemoteTarget: (target) => set({ remoteTarget: target }),
      setRemotePanelPosition: (pos) => set({ remotePanelPosition: pos }),
      addRemoteTextToHistory: (text) =>
        set((s) => {
          const trimmed = text.trim();
          if (!trimmed) return s;
          const without = s.remoteTextHistory.filter((v) => v !== trimmed);
          const next = [trimmed, ...without].slice(0, 20);
          return { remoteTextHistory: next };
        }),
      setRemotePanelCollapsed: (collapsed) => set({ remotePanelCollapsed: collapsed }),
      setDeviceSimulatorOpen: (open) => set({ deviceSimulatorOpen: open }),
      setHelpModalOpen: (open) => set({ helpModalOpen: open }),
      setDeviceSimulatorPosition: (position) => set({ deviceSimulatorPosition: position }),
      setSceneOverflowVisible: (value) => set({ sceneOverflowVisible: value }),
      setIsHighlightingEnabled: (value) => set({ isHighlightingEnabled: value }),
      setRightPanelWidth: (width) => set({ rightPanelWidth: width }),
      setLogLevel: (value) => {
        set({ logLevel: value });
        // Apply logging configuration immediately
        configureLogging({
          logLevel: value,
          noTrace: get().noTrace,
          noDebug: get().noDebug,
          noInfo: get().noInfo,
          noLog: get().noLog,
          noWarn: get().noWarn,
          noError: get().noError,
        });
      },
      setNoTrace: (value) => {
        set({ noTrace: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: value,
          noDebug: get().noDebug,
          noInfo: get().noInfo,
          noLog: get().noLog,
          noWarn: get().noWarn,
          noError: get().noError,
        });
      },
      setNoDebug: (value) => {
        set({ noDebug: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: get().noTrace,
          noDebug: value,
          noInfo: get().noInfo,
          noLog: get().noLog,
          noWarn: get().noWarn,
          noError: get().noError,
        });
      },
      setNoInfo: (value) => {
        set({ noInfo: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: get().noTrace,
          noDebug: get().noDebug,
          noInfo: value,
          noLog: get().noLog,
          noWarn: get().noWarn,
          noError: get().noError,
        });
      },
      setNoLog: (value) => {
        set({ noLog: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: get().noTrace,
          noDebug: get().noDebug,
          noInfo: get().noInfo,
          noLog: value,
          noWarn: get().noWarn,
          noError: get().noError,
        });
      },
      setNoWarn: (value) => {
        set({ noWarn: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: get().noTrace,
          noDebug: get().noDebug,
          noInfo: get().noInfo,
          noLog: get().noLog,
          noWarn: value,
          noError: get().noError,
        });
      },
      setNoError: (value) => {
        set({ noError: value });
        configureLogging({
          logLevel: get().logLevel,
          noTrace: get().noTrace,
          noDebug: get().noDebug,
          noInfo: get().noInfo,
          noLog: get().noLog,
          noWarn: get().noWarn,
          noError: value,
        });
      },
      setSelectedApp: (appId) => set({ selectedAppId: appId, userChoseNoApp: appId === null }),
      setAvailableApps: (apps) => set({ availableApps: apps }),
      refreshAvailableApps: async () => {
        try {
          const apps = await discoverApps();
          const currentState = get();
          
          // Update apps list
          set({ availableApps: apps });

          // Auto-connect only when no selection yet and user has not explicitly chosen "No app"
          const firstConnected = apps.find((app) => app.connected);
          if (!currentState.selectedAppId && !currentState.userChoseNoApp && firstConnected) {
            set({ selectedAppId: firstConnected.appId });
          }

          // If selected app disconnected, clear selection and allow auto-connect again on next poll
          if (currentState.selectedAppId) {
            const selectedAppStillExists = apps.some(app => app.appId === currentState.selectedAppId);
            if (!selectedAppStillExists) {
              console.info('[Settings] Selected app disconnected, clearing selection');
              set({ selectedAppId: null, userChoseNoApp: false });
            }
          }
        } catch {
          // On error, preserve existing apps list instead of clearing it
          // This prevents transient network hiccups from clearing the UI
          // Do not report — expected when debugger/management server is not running
          // Only clear if we have no apps at all (first fetch failed)
          const currentApps = get().availableApps;
          if (currentApps.length === 0) {
            set({ availableApps: [] });
          }
        }
      },
    }),
    {
      name: 'settings-storage', // name of the item in storage
      // Persist last debugger app and remote-control target so refresh/reload reconnects to the same app.
      // App registry is always fetched fresh (availableApps not persisted).
      partialize: (state) => {
        // Omit non-persisted ephemeral session fields (names prefixed for eslint)
        const {
          availableApps: _availableApps,
          remotePanelCollapsed: _remotePanelCollapsed,
          deviceSimulatorOpen: _deviceSimulatorOpen,
          helpModalOpen: _helpModalOpen,
          isHighlightingEnabled: _isHighlightingEnabled,
          ...rest
        } = state;
        return rest;
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.availableApps = [];
          // Default on; ignore legacy persisted false now that we omit this field from partialize
          state.isHighlightingEnabled = true;
          // Migrate: if we have rokuIp but no deviceList, seed deviceList
          if (state.rokuIp && (!state.deviceList || state.deviceList.length === 0)) {
            state.deviceList = [state.rokuIp];
          }
          // Migrate: derive remoteTarget from rokuIp when older storage had no remoteTarget
          if (state.remoteTarget == null && state.rokuIp) {
            state.remoteTarget = { type: 'device', ip: state.rokuIp };
          }
        }
      },
    }
  )
);
