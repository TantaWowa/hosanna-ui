/**
 * Creates an Error with a stack trace. On platforms that don't support Error.stack (e.g. Roku/BrightScript),
 * attaches a synthetic stack from the provided context so the debugger can show call-site info.
 * On Roku, we call hs_getStackTrace (bridge) to attach real backtrace without modifying hs_Error.
 */
export function createErrorWithStack(message: string, context?: { viewName?: string; viewId?: string }): Error {
  const err = new Error(message);
  const errWithBacktrace = err as Error & { backtrace?: unknown[] };
  // Roku: hs_getStackTrace captures real call stack via throw/catch; attach to error (no hs_Error change)
  if (typeof hs_getStackTrace === 'function') {
    const frames = hs_getStackTrace(2);
    if (Array.isArray(frames) && frames.length > 0) {
      errWithBacktrace.backtrace = frames;
    }
  }
  const hasStack = err.stack != undefined && err.stack !== '';
  const hasBacktrace = errWithBacktrace.backtrace != undefined && Array.isArray(errWithBacktrace.backtrace) && errWithBacktrace.backtrace.length > 0;
  if (!hasStack && !hasBacktrace) {
    const viewName = context?.viewName ?? 'Unknown';
    const viewId = context?.viewId ?? 'unknown';
    (err as Error & { stack: string }).stack = `at ${viewName} [${viewId}] (error: ${message})`;
  }
  return err;
}

/**
 * Enum for error field owners.
 */
export enum DebugErrorFieldOwner {
  Hosanna = 'Hosanna',
  SG = 'SG',
}

/**
 * Mapping of debug error field owners to string values.
 */
export type IDebugErrorFieldMap = {
  [key in keyof typeof DebugErrorFieldOwner]: string;
};

/**
 * Represents a debug error object.
 */
export interface IDebugErrorObject {
  error: Error;
  errorType: DebugErrorType;
  errorField?: IDebugErrorFieldMap;
}

/**
 * Enum for debug error types.
 */
export enum DebugErrorType {
  GeneralError = 'GeneralError',
  KnownError = 'KnownError',
  GeneralMessage = 'General Message',
  GeneralAsyncError = 'GeneralAsyncError',
}
