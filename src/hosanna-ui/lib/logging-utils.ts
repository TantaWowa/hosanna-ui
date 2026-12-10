/**
 * Configures console logging based on URL query parameters (web) or environment variables (other platforms).
 * Supports logLevel parameter and individual log type flags.
 *
 * Query parameters (web):
 * - logLevel=off|error|warn|info|all (default: all)
 * - noTrace=true (disables console.trace)
 * - noDebug=true (disables console.debug)
 * - noInfo=true (disables console.info)
 * - noLog=true (disables console.info)
 * - noWarn=true (disables console.warn)
 * - noError=true (disables console.error)
 */
export function configureLogging(): void {
  // For web platform, use URLSearchParams.
  // For other platforms, use the quiet default below.
  let params: URLSearchParams | null = null;

  if (typeof window !== 'undefined' && window.location) {
    params = new URLSearchParams(window.location.search);
  }
  // If no params available (non-web platform), use defaults
  if (!params) {
    // Default: disable verbose logs, keep warn/error.
    disableConsoleMethod('log');
    console.info = () => { };
    console.trace = () => { };
    console.debug = () => { };
    return;
  }

  // Check for logLevel parameter

  const logLevel = params?.get('logLevel')?.toLowerCase();

  // Check for individual disable flags
  const noTrace = params?.get('noTrace') === 'true';
  const noDebug = params?.get('noDebug') === 'true';
  const noInfo = params?.get('noInfo') === 'true';
  const noLog = params?.get('noLog') === 'true';
  const noWarn = params?.get('noWarn') === 'true';
  const noError = params?.get('noError') === 'true';

  // Apply logLevel-based configuration
  if (logLevel) {
    switch (logLevel) {
      case 'off':
      case 'none':

        disableConsoleMethod('log');
        console.info = () => { };
        console.warn = () => { };
        console.error = () => { };
        console.trace = () => { };
        console.debug = () => { };
        break;
      case 'error':

        disableConsoleMethod('log');
        console.info = () => { };
        console.warn = () => { };
        console.trace = () => { };
        console.debug = () => { };
        // Keep console.error enabled
        break;
      case 'warn':

        disableConsoleMethod('log');
        console.info = () => { };
        console.trace = () => { };
        console.debug = () => { };
        // Keep console.warn and console.error enabled
        break;
      case 'trace':
        // Keep console.warn and console.error enabled
        break;
      case 'debug':
        console.trace = () => { };
        // Keep console.warn and console.error enabled
        break;
      case 'all':
        break;
      case 'info':
      default:

        console.info = () => { };
        console.trace = () => { };
        console.debug = () => { };
        // Keep console.info, console.warn, and console.error enabled
        break;
    }
  } else {
    // Default: disable verbose logs, keep info/warn/error

    console.info = () => { };
    console.trace = () => { };
    console.debug = () => { };
  }

  // Apply individual disable flags (overrides logLevel settings)
  if (noTrace) console.trace = () => { };
  if (noDebug) console.debug = () => { };
  if (noInfo) console.info = () => { };

  if (noLog) disableConsoleMethod('log');
  if (noWarn) console.warn = () => { };
  if (noError) console.error = () => { };
}

function disableConsoleMethod(method: 'log'): void {
  (console as unknown as Record<'log', (...args: unknown[]) => void>)[method] = () => { };
}
