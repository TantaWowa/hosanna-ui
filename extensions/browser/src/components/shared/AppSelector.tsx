import { useCallback, useEffect, useRef } from 'react';
import { useSettingsStore } from '../../store/settings-store';
import Tooltip from './Tooltip';
import { useConnectionStore } from '../../store/connection-store';
import { sendGameDebugStateRequestWhenOpenOrNow, sendTreeRequestWhenOpenOrNow } from '../../utils/socketUtils';
import { navControllerTracker } from '../../utils/navControllerDetector';
import { toast } from 'react-hot-toast';
import { isHosannaGameApp } from '../../utils/gameAppDetection';
import type { AppInfo } from '../../utils/appDiscovery';
import { useDeviceStore } from '../../store/device-store';

type AppSelectorProps = {
  /** When true, renders a compact inline control for the main bar (label + select only). */
  compact?: boolean;
};

export function AppSelector({ compact = false }: AppSelectorProps) {
  const { 
    selectedAppId, 
    availableApps, 
    setSelectedApp, 
    refreshAvailableApps 
  } = useSettingsStore();
  const proxyConnected = useConnectionStore((s) => s.proxyConnected);
  const appNotConnected = useConnectionStore((s) => s.appNotConnected);
  const setAppNotConnected = useConnectionStore((s) => s.setAppNotConnected);

  const requestInitialDataForApp = useCallback((app: AppInfo | null | undefined) => {
    if (isHosannaGameApp(app)) {
      sendGameDebugStateRequestWhenOpenOrNow();
      return;
    }
    sendTreeRequestWhenOpenOrNow();
  }, []);
  
  useEffect(() => {
    // Initial fetch
    refreshAvailableApps();
    
    // Poll for app updates when page is visible
    // Uses Page Visibility API to avoid unnecessary requests when tab is hidden
    let interval: ReturnType<typeof setInterval> | null = null;
    
    const startPolling = () => {
      if (interval) return; // Already polling
      interval = setInterval(() => {
        refreshAvailableApps();
      }, 2000);
    };
    
    const stopPolling = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };
    
    // Start polling if page is visible
    if (!document.hidden) {
      startPolling();
    }
    
    // Handle visibility changes
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        refreshAvailableApps(); // Refresh immediately when becoming visible
        startPolling();
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshAvailableApps]);

  const prevConnectedCountRef = useRef(0);
  const mountedAtRef = useRef<number>(Date.now());
  useEffect(() => {
    const connected = availableApps.filter((app) => app.connected);
    const prev = prevConnectedCountRef.current;
    if (prev === 0 && connected.length >= 1) {
      const { selectedAppId: sid, userChoseNoApp } = useSettingsStore.getState();
      const selectionStillValid = Boolean(sid && availableApps.some((a) => a.appId === sid));

      // Prefer last debugger app (persisted or in-session) over "first connected" on load/refresh
      if (selectionStillValid) {
        prevConnectedCountRef.current = connected.length;
        requestInitialDataForApp(availableApps.find((app) => app.appId === sid));
        navControllerTracker.reset();
        return;
      }

      if (userChoseNoApp) {
        prevConnectedCountRef.current = connected.length;
        return;
      }

      const app = connected[0];
      setSelectedApp(app.appId);
      prevConnectedCountRef.current = connected.length;
      const appName = app.metadata?.name || app.appId;
      toast.success(`App connected: ${appName}`);

      requestInitialDataForApp(app);

      navControllerTracker.reset();

      const minMountedMs = 1500;
      const elapsed = Date.now() - mountedAtRef.current;
      if (elapsed >= minMountedMs) {
        const reloadMs = 800;
        const t = setTimeout(() => window.location.reload(), reloadMs);
        return () => clearTimeout(t);
      }
    }
    prevConnectedCountRef.current = connected.length;
  }, [availableApps, requestInitialDataForApp, setSelectedApp]);

  const handleAppChange = (appId: string) => {
    const newAppId = appId === '' ? null : appId;
    useDeviceStore.getState().clear();
    setSelectedApp(newAppId);
    const selected = availableApps.find((app) => app.appId === newAppId);

    console.info('[AppSelector] Requesting initial debug data for app:', newAppId || 'auto');
    requestInitialDataForApp(selected);
  };

  const selectedApp = availableApps.find(app => app.appId === selectedAppId);
  const selectedAppIsGame = isHosannaGameApp(selectedApp);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const handler = () => {
      const el = selectRef.current;
      if (!el) return;
      el.focus();
      try {
        (el as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
      } catch {
        el.click();
      }
    };
    window.addEventListener('open-app-selector', handler);
    return () => window.removeEventListener('open-app-selector', handler);
  }, []);

  useEffect(() => {
    if (selectedApp?.connected) {
      setAppNotConnected(false);
    }
  }, [selectedApp?.connected, setAppNotConnected]);

  // Show all apps from the registry (disconnected apps are automatically removed by debugger)
  // Filter out default legacy apps if not connected
  const allApps = availableApps.filter(app => {
    // Hide disconnected default apps (legacy fallback ports)
    if (!app.connected && (app.appId === 'default-web' || app.appId === 'default-device')) {
      return false;
    }
    return true;
  });

  const getOptionLabel = (app: AppInfo): string => {
    const prefix = isHosannaGameApp(app) ? '[GAME] ' : '';
    const name = app.metadata?.name || app.appId;
    const type = app.metadata?.expression || app.appType;
    const status = app.connected ? '✓' : '○';
    const port = app.port ? ` - Port ${app.port}` : '';
    return `${prefix}${name} (${type}) ${status}${port}`;
  };

  const selectEl = (
    <select
      ref={selectRef}
      id="app-selector"
      value={selectedAppId || ''}
      onChange={(e) => handleAppChange(e.target.value)}
      className={compact
        ? 'bg-gray-700 hover:bg-gray-650 text-gray-300 border border-gray-600 hover:border-gray-500 rounded-lg px-3 py-1.5 text-sm font-medium cursor-pointer transition-all duration-200 focus:outline-none appearance-none pr-7 min-w-0 w-full truncate'
        : ''
      }
      style={compact ? undefined : {
        width: '100%',
        padding: '8px',
        borderRadius: '4px',
        border: '1px solid #ccc',
        fontSize: '14px',
        backgroundColor: '#fff',
        color: '#1a1a1a',
      }}
    >
      <option value="">No app connected</option>
      {allApps.map((app) => (
        <option key={app.appId} value={app.appId}>
          {getOptionLabel(app)}
        </option>
      ))}
    </select>
  );

  if (compact) {
    return (
      <div className="min-w-0 w-full">
        {!proxyConnected && (
          <div style={{ marginBottom: '6px', padding: '6px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '12px' }}>
            Remote debugger not started. Start the debug proxy and select an app.
          </div>
        )}
        <div className="flex flex-row items-center text-gray-400 font-semibold min-w-0">
        <span
          className="inline-block w-2 h-2 rounded-full mr-2 flex-shrink-0"
          style={{
            backgroundColor: proxyConnected && selectedApp?.connected ? '#22c55e' : '#ef4444',
          }}
          title={proxyConnected && selectedApp?.connected ? 'App connected' : 'App not connected'}
          aria-label={proxyConnected && selectedApp?.connected ? 'Connected' : 'Disconnected'}
        />
        {selectedAppIsGame ? (
          <span
            className="mr-2 rounded border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-normal text-emerald-200"
            title="Detected Hosanna game runtime"
          >
            GAME
          </span>
        ) : null}
        <Tooltip content="Select app (a)" className="min-w-0 flex-1" delay={400}>
        <div className="relative min-w-0 flex-1">
          {selectEl}
          <div className="absolute inset-y-0 right-0 flex items-center px-2 pointer-events-none">
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
            </svg>
          </div>
        </div>
        </Tooltip>
        </div>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: '16px' }}>
      {!proxyConnected && (
        <div style={{ marginBottom: '8px', padding: '8px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '13px' }}>
          Remote debugger not started. Start the debug proxy and select an app.
        </div>
      )}
      {proxyConnected && appNotConnected && (
        <div style={{ marginBottom: '8px', padding: '8px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '13px' }}>
          Proxy connected but app not connected.
        </div>
      )}
      <label
        htmlFor="app-selector"
        style={{
          display: 'block',
          marginBottom: '8px',
          fontWeight: 'bold',
          fontSize: '14px',
        }}
      >
        Select App to Debug:
      </label>
      {selectEl}
      {selectedApp && (
        <div style={{ marginTop: '8px', fontSize: '12px', color: '#666' }}>
          <div>App ID: {selectedApp.appId}</div>
          <div>Port: {selectedApp.port}</div>
          <div>Type: {selectedApp.appType}</div>
          {selectedAppIsGame && (
            <div>Detected: GAME</div>
          )}
          {selectedApp.metadata?.expression && (
            <div>Expression: {selectedApp.metadata.expression}</div>
          )}
          {selectedApp.metadata?.platform && (
            <div>Platform: {selectedApp.metadata.platform}</div>
          )}
          <div>Status: {selectedApp.connected ? 'Connected' : 'Disconnected'}</div>
          {selectedApp.connectedAt && (
            <div>Connected at: {new Date(selectedApp.connectedAt).toLocaleTimeString()}</div>
          )}
        </div>
      )}
      {allApps.length === 0 && (
        <div style={{ marginTop: '8px', fontSize: '12px', color: '#999', fontStyle: 'italic' }}>
          No apps connected. Start a Hosanna app with remote debugging enabled.
        </div>
      )}
    </div>
  );
}
