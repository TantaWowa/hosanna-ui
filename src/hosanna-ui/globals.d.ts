// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */

// src/globals.d.ts
declare function GetPlatform(): any;
// declare function CreateObject(t: string, ...args: any[]): an;
declare function CreateObject<T>(t: string, type?: string, arg1?: any, arg2?: any): T;
declare function Type(t: any): any;
declare function GetGlobalAA(): Record<string, any>;
declare function SetGlobalAA(aa: Record<string, any>): any;
declare function RunGarbageCollector(): { COUNT?: number; ORPHANED?: number; ROOT?: number } | undefined;
declare function hs_SetAsyncManagerGeneratedInfo(path: any): any;
declare function hs_GetAsyncManagerGeneratedInfo(): any;
declare function hs_getBuildData(): { sourcePath?: string; [key: string]: unknown } | undefined;
declare function ReadAsciiFile(path: string): string;
declare function WriteAsciiFile(path: string, text: string): boolean;
declare function hs_native_roku(path: string): void;
declare function hs_native_log(message: string): void;
declare function hs_GetRandomUUID(): string;
declare function hs_console_time(name: string): void;
declare function hs_console_timeEnd(name: string): void;
declare function hs_createRoUtils(): any;
declare function hs_getClassByName(name: string): new () => any;
/** Roku bridge: returns array of {function, filename, line_number} for current call stack. Skip frames to omit caller. */
declare function hs_getStackTrace(skipFrames?: number): Array<{ function: string; filename: string; line_number: number }> | undefined;

type HosannaArraySortByFlags = '' | 'i' | 'r' | 'ir' | 'ri';

interface Array<T> {
  /** Stable, in-place sort by one string or number field. Native on Roku. */
  SortBy(fieldName: string, flags?: HosannaArraySortByFlags): void;
}

// New Roku data-transfer and queue APIs (web polyfills provided)
declare const roUtils: {
  DeepCopy<T>(data: T): T;
  IsSameObject(a: unknown, b: unknown): boolean;
};

declare const roRenderThreadQueue: {
  AddMessageHandler(message_id: string, handler: string): object;
  PostMessage(message_id: string, data: object): void;
  CopyMessage(message_id: string, data: object): void;
  NumCopies(): number;
};

// Extend Console interface to include transpileError
interface Console {
  transpileError(description: string, sourceCode: string, transpiledCode?: string, workaround?: string): void;
  /** Remote debugger / MCP log stream (Roku: transpiles to `hs_console_remote` when `transpileOptions.remoteLogging` is true). */
  remote(...args: unknown[]): void;
}

/**
 * AsyncFunctionPointer type for serializing function references across async boundaries.
 * Functions of this type can be passed to HTTP commands and other async operations,
 * then resolved and invoked later using hs_resolveAsyncFunctionPointer.
 *
 * IMPORTANT: AsyncFunctionPointer must be an exported function, not an inline or anonymous
 * function. This is required because functions are serialized by name for platforms like
 * Roku/BrightScript, and anonymous functions cannot be referenced by name.
 *
 * Limitations:
 * - Supports up to 5 function parameters
 * - Functions are serialized as string pointers and must be resolved before calling
 * - Must be an exported function (not inline/anonymous)
 * - Only works with functions that are accessible from the module scope
 */
declare type AsyncFunctionPointer<T extends (...args: any[]) => any = (...args: any[]) => any> = T;

/**
 * Resolves an AsyncFunctionPointer string pointer back into a callable Function.
 * The resolved function can be called with up to 5 arguments.
 *
 * @param ptr - The AsyncFunctionPointer (string pointer) to resolve
 * @returns A callable function with the same signature as the original
 * @throws Error if the pointer is invalid or if more than 5 arguments are passed
 *
 * @example
 * const myFunc = (data: any) => { console.info('Processed:', data); };
 * const ptr: AsyncFunctionPointer<typeof myFunc> = myFunc;
 * // ... later, after serialization/deserialization ...
 * const resolved = hs_resolveAsyncFunctionPointer(ptr);
 * resolved({ result: 'success' }); // Calls myFunc with the data
 */
declare function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;

declare const __DEV__: boolean;
declare const __PROD__: boolean;
declare const __ROKU__: boolean;
declare const __TELEMETRY__: boolean;
declare const __WEB__: boolean;
/** Roku: true compiles the event-driven source main loop; false compiles the render-frame Timer loop. */
declare const __ROKU_RENDER_LOOP_EVENT__: boolean;
declare const __ROKU_RENDER_LOOP_MAIN_THREAD__: boolean;
/** When true, emits CollectionView performance trace markers. */
declare const __PERF_TRACE_CV__: boolean;
/** When true, emits CollectionView performance log output. */
declare const __PERF_LOG_CV__: boolean;
/** When true, key/focus relay for CollectionView recorder is compiled in (see `buildFlags.REMOTE_DEBUG_CV_RECORDING` in hsconfig). */
declare const __REMOTE_DEBUG_CV_RECORDING__: boolean;
/** When true, key/focus relay and screen-recorder support are compiled in (see `buildFlags.REMOTE_DEBUG_SCREEN_RECORDING` in hsconfig). */
declare const __REMOTE_DEBUG_SCREEN_RECORDING__: boolean;
/** Web (Vite): when true, `console.*` also forwards to `remote.log` (rate-limited in polyfill). High volume can freeze the host — use `console.remote` on Roku or enable only for short traces. `HS_REMOTE_LOGGING=true`. Roku: false at build time. */
declare const __REMOTE_LOGGING__: boolean;
/** When true, emits tagged CollectionView/list/fragment lifecycle telemetry for scroll jank tracing. */
declare const __SCROLL_JANK_TELEMETRY__: boolean;
