// Cache original console functions so they can be restored
const originalConsole = {
  log: console.log.bind(console),
  info: console.info.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
  trace: console.trace.bind(console),
  debug: console.debug.bind(console),
};

export type LogLevel = 'off' | 'none' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'all';

export interface LoggingConfig {
  logLevel: LogLevel;
  noTrace: boolean;
  noDebug: boolean;
  noInfo: boolean;
  noLog: boolean;
  noWarn: boolean;
  noError: boolean;
}

/**
 * Restores all console functions to their original implementations
 */
export function restoreConsole() {
  console.log = originalConsole.log;
  console.info = originalConsole.info;
  console.warn = originalConsole.warn;
  console.error = originalConsole.error;
  console.trace = originalConsole.trace;
  console.debug = originalConsole.debug;
}

/**
 * Configures console logging based on log level and individual flags
 */
export function configureLogging(config: LoggingConfig) {
  const { logLevel, noTrace, noDebug, noInfo, noLog, noWarn, noError } = config;

  // Restore console functions first
  restoreConsole();

  // Apply logLevel-based configuration
  if (logLevel) {
    switch (logLevel) {
      case 'off':
      case 'none':
         
        console.log = () => {};
        console.info = () => {};
        console.warn = () => {};
        console.error = () => {};
        console.trace = () => {};
        console.debug = () => {};
        break;

      case 'error':
         
        console.log = () => {};
        console.info = () => {};
        console.warn = () => {};
        console.trace = () => {};
        console.debug = () => {};
        // Keep console.error enabled
        break;

      case 'warn':
         
        console.log = () => {};
        console.info = () => {};
        console.trace = () => {};
        console.debug = () => {};
        // Keep console.warn and console.error enabled
        break;

      case 'trace':
        // Keep all console methods enabled
        break;

      case 'debug':
        console.trace = () => {};
        // Keep console.debug, console.info, console.warn, and console.error enabled
        break;

      case 'all':
        // Keep all console methods enabled
        break;

      case 'info':
      default:
         
        console.log = () => {};
        console.trace = () => {};
        console.debug = () => {};
        // Keep console.info, console.warn, and console.error enabled
        break;
    }
  } else {
    // Default: disable log, trace, and debug
     
    console.log = () => {};
    console.trace = () => {};
    console.debug = () => {};
  }

  // Apply individual disable flags (overrides logLevel settings)
  if (noTrace) console.trace = () => {};
  if (noDebug) console.debug = () => {};
  if (noInfo) console.info = () => {};
   
  if (noLog) console.log = () => {};
  if (noWarn) console.warn = () => {};
  if (noError) console.error = () => {};
}

/**
 * Configure logging from URL parameters (for development/testing)
 * URL parameters take precedence over settings store
 */
export function configureLoggingFromURL() {
  const params = new URLSearchParams(window.location.search);

  // Check for logLevel parameter
  const logLevel = params.get('logLevel')?.toLowerCase() as LogLevel | null;

  // Check for individual disable flags
  const noTrace = params.get('noTrace') === 'true';
  const noDebug = params.get('noDebug') === 'true';
  const noInfo = params.get('noInfo') === 'true';
  const noLog = params.get('noLog') === 'true';
  const noWarn = params.get('noWarn') === 'true';
  const noError = params.get('noError') === 'true';

  if (logLevel || noTrace || noDebug || noInfo || noLog || noWarn || noError) {
    configureLogging({
      logLevel: logLevel || 'info',
      noTrace,
      noDebug,
      noInfo,
      noLog,
      noWarn,
      noError,
    });
    return true; // Indicate that URL parameters were used
  }
  return false; // No URL parameters found
}

