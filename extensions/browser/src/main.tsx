import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import ErrorBoundary from './layouts/ErrorBoundary.tsx';
import { configureLoggingFromURL, configureLogging } from './utils/loggingConfig';
import { useSettingsStore } from './store/settings-store';
import { getNormalizedPackageVersion } from './utils/versionUtils';
import { DEBUGGER_EXTENSION_PORT, DEBUGGER_HOST } from './utils/debuggerConfig';

// Initialize logging configuration from URL parameters first (for development/testing)
configureLoggingFromURL();

// Cache normalized package version on launch
getNormalizedPackageVersion();

// Then apply logging configuration from settings store
const settings = useSettingsStore.getState();
configureLogging({
  logLevel: settings.logLevel,
  noTrace: settings.noTrace,
  noDebug: settings.noDebug,
  noInfo: settings.noInfo,
  noLog: settings.noLog,
  noWarn: settings.noWarn,
  noError: settings.noError,
});

console.info('[Hosanna Extension] App: Starting application initialization');

console.debug('[Hosanna Extension] App: Environment configuration', {
  wsHost: DEBUGGER_HOST,
  wsPort: DEBUGGER_EXTENSION_PORT,
  wsUrl: `ws://${DEBUGGER_HOST}:${DEBUGGER_EXTENSION_PORT}`,
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
