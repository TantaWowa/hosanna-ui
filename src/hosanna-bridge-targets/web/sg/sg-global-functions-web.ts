import { getArchiveComponentLibraryNodeFactory } from '../../web/sg/ComponentLibraryArchive';
/* eslint-disable no-console */

// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { IGlobalAA } from '@hs-src/hosanna-bridge-core/brs-api';
import { createWebSgNode, SGFactoryFunctions, RoFactoryFunctions } from './WebFactoryFunctions';
import { optionalNode } from './SGNodeUpdate';
import { nativeTypes } from './VirtualNodeUtils';
import { getWebComponentLibraryNodeFactory } from './WebComponentLibraryRegistry';
import { Buffer } from 'buffer';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { generateUuidV4 } from '../lib/uuid';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { WebRoUtils } from '../brs/WebRoUtils';
import { getCurrentWebFileSystem, isSuccessfulWebFileRequest, resolveWebFileSystemUri } from '../device/WebFileSystem';
import { remote } from '@hs-src/hosanna-ui/lib/logging';
import { installArraySortByPolyfill } from '@hs-src/hosanna-bridge-core/array-sort-by';

// Global constants injected by Vite
declare const IS_PRODUCTION: boolean;
declare const IS_QA: boolean;


// Use globalThis to work in both browser and node test environments
(globalThis as any).Buffer = Buffer;

let globalAA: IGlobalAA = {};
let asyncManagerGeneratedInfo: any = {};
const scopedGlobalAAStack: IGlobalAA[] = [];
// Class registry for hs_getClassConstructor - populated dynamically from app.config.json
const hs_classRegistry: Record<string, new () => any> = {};
let hs_classRegistryInitialized = false;
const hs_classModuleLoaders = import.meta.glob([
  '../../../hosanna-list/**/*.ts',
  '../../../**/*.ts',
  // Importing the bootstrap back into its own registry leaves Vite no entry
  // at which to reload the app. Nested index modules can still export classes.
  '!../../../index.ts',
  '!../../../hosanna-bridge-core/**/*.ts',
  '!../../../hosanna-bridge-http/**/*.ts',
  '!../../../hosanna-bridge-lib/**/*.ts',
  '!../../../hosanna-bridge-targets/**/*.ts',
  '!../../../hosanna-game/**/*.ts',
  '!../../../hosanna-ui/**/*.ts',
  '!../../../sample-platform/**/*.ts',
  '!../../../**/*.test.ts',
  '!../../../**/*.d.ts',
]) as Record<string, () => Promise<Record<string, unknown>>>;

// Export function to reset async manager info for testing
export function __resetAsyncManagerInfo() {
  asyncManagerGeneratedInfo = {};
}

function GetPlatform(): string {

  hs_native_roku('return "Roku"');
  return 'Web';
}

function CreateObject(objectType: string, ...args: any[]): any {
  const normalizedType = objectType.toLowerCase();

  if (normalizedType === 'rosgnode') {
    const key = args[0].toLowerCase();
    const constructor =
      SGFactoryFunctions[key] ?? getWebComponentLibraryNodeFactory(args[0]) ?? getArchiveComponentLibraryNodeFactory(args[0]);
    if (constructor) {
      const node = createWebSgNode(key, constructor);
      if (node && (node as any)._subType !== 'Scene') {
        const globalAA = GetGlobalAA();
        if (globalAA.scene && typeof globalAA.scene.appendChild === 'function') {
          globalAA.scene.appendChild(node);
        }
        node.render();
      }
      return node;
    } else {
      if (args[1] === optionalNode || nativeTypes.get(key)?.abstract) return undefined;
      throw new Error('No constructor found for SGNode: ' + args[0]);
    }
  } else {
    const constructor = RoFactoryFunctions[normalizedType];
    if (constructor) {
      const node = new constructor(...args);
      node.render();
      return node;
    } else {
      throw new Error('No constructor found for roObject: ' + objectType);
    }
  }
}


function Type(object: any): string {
  return 'TODO';
}

function GetGlobalAA(): IGlobalAA {
  const activeAA = scopedGlobalAAStack[scopedGlobalAAStack.length - 1] ?? globalAA;
  // Ensure __hs_pre_init_commands array is initialized
  if (!activeAA.__hs_pre_init_commands) {
    activeAA.__hs_pre_init_commands = [];
  }
  return activeAA;
}

export function createWebTaskGlobalAA(taskId: string, parentAA: IGlobalAA, top?: unknown): IGlobalAA {
  const taskAA = {
    __hs_container: {},
    __hs_pre_init_commands: [],
    isAsyncManagerTask: true,
    __hs_task_id: taskId,
    top,
    get scene() {
      return parentAA.scene;
    },
    set scene(value) {
      parentAA.scene = value;
    },
    get global() {
      return parentAA.global;
    },
    set global(value) {
      parentAA.global = value;
    },
  } as IGlobalAA;

  Object.defineProperty(taskAA, '__hs_parent_aa', {
    value: parentAA,
    enumerable: false,
  });

  return taskAA;
}

export function runWithGlobalAA<T>(aa: IGlobalAA, fn: () => T): T {
  scopedGlobalAAStack.push(aa);
  try {
    return fn();
  } finally {
    scopedGlobalAAStack.pop();
  }
}

function hs_SetAsyncManagerGeneratedInfo(info: any) {
  asyncManagerGeneratedInfo = info;
}

function hs_GetAsyncManagerGeneratedInfo(): any {
  return asyncManagerGeneratedInfo;
}

function hs_getBuildData(): { sourcePath?: string; [key: string]: unknown } | undefined {
  // process.env.ABS_PROJECT_PATH is injected by Vite define at build time (web only - this file excluded from Roku)
  const sourcePath = typeof process !== 'undefined' && process.env
    ? (process.env.ABS_PROJECT_PATH ?? '')
    : '';
  return { sourcePath };
}

function hs_createRoUtils(): any {
  return new WebRoUtils();
}

//For testing
function SetGlobalAA(aa: IGlobalAA) {
  console.info('updating the global AA');
  if (!aa.__hs_container) {
    aa.__hs_container = {};
  }
  if (!aa.__hs_pre_init_commands) {
    aa.__hs_pre_init_commands = [];
  }
  //update the global aa with the new values, this is for testing
  globalAA = aa;
}

function getActiveWebFileSystem(): any {
  const current = getCurrentWebFileSystem();
  if (current) {
    return current;
  }
  return AppUtils.resolve<any>('fileSystem', false);
}

function ReadAsciiFile(path: string): string {
  try {
    const fileSystem = getActiveWebFileSystem();
    const stored = fileSystem?.readFile?.(path);
    if (stored !== null && stored !== undefined) {
      return stored;
    }
  } catch {
    // IoC may not be initialized during early bootstrap reads.
  }

  // Special handling for debug-flags.json to support environment-specific loading
  if (path === 'pkg:/assets/meta/debug-flags.json') {
    const env = getCurrentEnvironment();
    const actualPath = `pkg:/assets/meta/debug-flags.${env}.json`;
    console.info(`🔄 Loading debug-flags for environment: ${env}`);

    const xhr = new XMLHttpRequest();
    const requestUrl = resolveWebFileSystemUri(actualPath);
    xhr.open('GET', requestUrl, false);
    xhr.overrideMimeType('text/plain; charset=utf-8');
    xhr.send(null);

    if (isSuccessfulWebFileRequest(xhr, requestUrl)) {
      return xhr.responseText;
    } else {
      // Fallback to dev file if environment-specific file doesn't exist
      console.warn(`⚠️ ${actualPath} not found, trying dev fallback`);
      const fallbackXhr = new XMLHttpRequest();
      const fallbackUrl = resolveWebFileSystemUri('pkg:/assets/meta/debug-flags.dev.json');
      fallbackXhr.open('GET', fallbackUrl, false);
      fallbackXhr.overrideMimeType('text/plain; charset=utf-8');
      fallbackXhr.send(null);

      if (isSuccessfulWebFileRequest(fallbackXhr, fallbackUrl)) {
        return fallbackXhr.responseText;
      } else {
        throw new Error(`Failed to load debug-flags file: ${actualPath} or fallback`);
      }
    }
  }

  // Default behavior for all other files
  path = resolveWebFileSystemUri(path);
  console.info('Reading file: ' + path);
  const xhr = new XMLHttpRequest();
  xhr.open('GET', path, false);
  xhr.overrideMimeType('text/plain; charset=utf-8');
  xhr.send(null);

  if (isSuccessfulWebFileRequest(xhr, path)) {
    return xhr.responseText;
  } else {
    throw new Error('Failed to load file: ' + path);
  }
}

function WriteAsciiFile(path: string, text: string): boolean {
  try {
    const fileSystem = getActiveWebFileSystem();
    if (fileSystem?.writeFile) {
      return fileSystem.writeFile(path, text);
    }
  } catch (error) {
    console.warn('WriteAsciiFile failed: ', error);
  }
  return false;
}

function getCurrentEnvironment(): string {
  // Check for environment variables set by Vite
  if (typeof IS_PRODUCTION !== 'undefined' && IS_PRODUCTION) return 'prod';
  if (typeof IS_QA !== 'undefined' && IS_QA) return 'qa';

  // Default to dev
  return 'dev';
}

function hs_structuredClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Resolves an AsyncFunctionPointer back into a callable Function.
 * On web, functions can be passed directly, so this just returns the pointer.
 *
 * @param ptr - The AsyncFunctionPointer (function or function pointer) to resolve
 * @returns A callable function with the same signature as the original
 */
function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T {
  // On web, functions can be passed directly, so just return the pointer
  if (typeof ptr === 'function') {
    return ptr as T;
  }
  // If it's not a function, return a no-op function
  return (() => { }) as T;
}

// Console transpile error function implementation
function consoleTranspileError(description: string, sourceCode: string, transpiledCode?: string, workaround?: string): void {
  console.warn('[TRANSPILE ERROR]', {
    description,
    sourceCode,
    transpiledCode,
    workaround
  });
}

type HsOriginalConsole = Pick<
  typeof console,
  'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'time' | 'timeEnd' | 'timeLog'
>;

/** Avoid megabyte JSON.stringify / sync remote floods freezing the tab or host. */
const MAX_ARG_JSON_CHARS = 8000;
const MAX_FORWARD_LINE_CHARS = 12000;
/** ~60 forwards/sec — beyond this, drop (devtools socket + NDJSON still melt under unbounded volume). */
const MAX_FORWARDS_PER_SECOND = 60;

function safeArgStringForRemote(a: unknown): string {
  if (a === null) return 'null';
  const t = typeof a;
  if (t === 'string' || t === 'number' || t === 'boolean' || t === 'undefined') {
    return String(a);
  }
  if (t === 'bigint' || t === 'symbol') {
    return String(a);
  }
  if (t === 'object') {
    try {
      const s = JSON.stringify(a);
      return s.length > MAX_ARG_JSON_CHARS ? `${s.slice(0, MAX_ARG_JSON_CHARS)}…[truncated]` : s;
    } catch {
      return '[Object]';
    }
  }
  return String(a);
}

function formatConsoleArgsForRemote(args: unknown[]): string {
  const joined = args.map(safeArgStringForRemote).join(' ');
  return joined.length > MAX_FORWARD_LINE_CHARS ? `${joined.slice(0, MAX_FORWARD_LINE_CHARS)}…` : joined;
}

/**
 * When `__REMOTE_LOGGING__` is true (Vite: `HS_REMOTE_LOGGING=true`), forward standard `console.*`
 * output to `remote.log` with matching levels so the debugger / MCP stream sees full console traffic.
 * Also wraps `console.time` / `timeLog` / `timeEnd` so timing lines reach remote debug (same rate limits).
 * Stores unwrapped methods on `globalThis.__hs_originalConsole` for `RemoteLogger` (avoids feedback loops).
 *
 * Guarded by compile-time flag (default off). Includes re-entrancy, rate limit, and truncation — forwarding
 * every console line can overwhelm WebSocket/JSON and freeze the machine if unbounded.
 */
function isConsoleRemoteForwardEnabled(): boolean {
  if (__REMOTE_LOGGING__) {
    return true;
  }
  const g = globalThis as typeof globalThis & { __HS_TEST_ENABLE_CONSOLE_REMOTE_FORWARD?: boolean };
  return g.__HS_TEST_ENABLE_CONSOLE_REMOTE_FORWARD === true;
}

function installConsoleRemoteForwardPolyfill(): void {
  const g0 = globalThis as typeof globalThis & { __HS_SUPPRESS_REMOTE_CONSOLE_FORWARD?: boolean };
  // Set by the application's `configureLogging()` when logLevel=off|none — must not forward to remote WebSocket.
  if (g0.__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD) {
    return;
  }
  if (!isConsoleRemoteForwardEnabled()) {
    return;
  }
  const g = globalThis as typeof globalThis & {
    __hs_consoleRemotePolyfillInstalled?: boolean;
    __hs_originalConsole?: HsOriginalConsole;
    __hs_consoleRemoteForwardDepth?: number;
  };
  if (g.__hs_consoleRemotePolyfillInstalled) {
    return;
  }

  let rateWindowStart = 0;
  let forwardsInWindow = 0;

  const forward = (
    level: 'debug' | 'info' | 'warn' | 'error',
    args: unknown[],
    options?: { skipRateLimit?: boolean }
  ) => {
    if ((g.__hs_consoleRemoteForwardDepth ?? 0) > 0) {
      return;
    }
    if (!options?.skipRateLimit) {
      const now = Date.now();
      if (now - rateWindowStart >= 1000) {
        rateWindowStart = now;
        forwardsInWindow = 0;
      }
      if (forwardsInWindow >= MAX_FORWARDS_PER_SECOND) {
        return;
      }
      forwardsInWindow++;
    }
    g.__hs_consoleRemoteForwardDepth = (g.__hs_consoleRemoteForwardDepth ?? 0) + 1;
    try {
      remote.log({ level, message: formatConsoleArgsForRemote(args) });
    } catch {
      /* ignore */
    } finally {
      g.__hs_consoleRemoteForwardDepth = Math.max(0, (g.__hs_consoleRemoteForwardDepth ?? 1) - 1);
    }
  };

  g.__hs_originalConsole = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
    debug: console.debug.bind(console),
    trace: console.trace.bind(console),
    time: console.time.bind(console),
    timeEnd: console.timeEnd.bind(console),
    timeLog: console.timeLog.bind(console),
  };
  const o = g.__hs_originalConsole;

  /** Mirrors browser timer labels (`console.time()` → `'default'`). */
  const normalizeTimerLabel = (label?: string): string =>
    label !== undefined && label !== '' ? String(label) : 'default';

  /** Parallel to the engine timer so we can format remote lines with elapsed ms. */
  const remoteTimerStarts = new Map<string, number>();

  /** Native `timeLog`/`timeEnd` print via `console.info`/`log`; skip remote forward for those inner calls so we only emit one structured line per timer API. */
  const runWithoutConsoleRemoteForward = (fn: () => void) => {
    g.__hs_consoleRemoteForwardDepth = (g.__hs_consoleRemoteForwardDepth ?? 0) + 1;
    try {
      fn();
    } finally {
      g.__hs_consoleRemoteForwardDepth = Math.max(0, (g.__hs_consoleRemoteForwardDepth ?? 1) - 1);
    }
  };

  console.time = (label?: string) => {
    o.time(label as never);
    const L = normalizeTimerLabel(label);
    remoteTimerStarts.set(L, performance.now());
    forward('debug', [`[console.time] ${L}`], { skipRateLimit: true });
  };

  console.timeLog = (label?: string, ...args: unknown[]) => {
    runWithoutConsoleRemoteForward(() => {
      o.timeLog(label as never, ...(args as never[]));
    });
    const L = normalizeTimerLabel(label);
    const start = remoteTimerStarts.get(L);
    const elapsed = start != null ? performance.now() - start : undefined;
    const extra = args.length ? ` ${formatConsoleArgsForRemote(args)}` : '';
    const msg =
      elapsed != null
        ? `[console.timeLog] ${L}: ${elapsed.toFixed(3)} ms${extra}`
        : `[console.timeLog] ${L}${extra}`;
    forward('info', [msg], { skipRateLimit: true });
  };

  console.timeEnd = (label?: string) => {
    runWithoutConsoleRemoteForward(() => {
      o.timeEnd(label as never);
    });
    const L = normalizeTimerLabel(label);
    const start = remoteTimerStarts.get(L);
    remoteTimerStarts.delete(L);
    if (start != null) {
      const ms = performance.now() - start;
      forward('info', [`[console.timeEnd] ${L}: ${ms.toFixed(3)} ms`], { skipRateLimit: true });
    } else {
      forward('warn', [`[console.timeEnd] ${L}: no matching console.time (remote)`], { skipRateLimit: true });
    }
  };

  console.log = (...args: unknown[]) => {
    o.log(...args);
    forward('info', args);
  };
  console.info = (...args: unknown[]) => {
    o.info(...args);
    forward('info', args);
  };
  console.warn = (...args: unknown[]) => {
    o.warn(...args);
    forward('warn', args);
  };
  console.error = (...args: unknown[]) => {
    o.error(...args);
    forward('error', args);
  };
  console.debug = (...args: unknown[]) => {
    o.debug(...args);
    forward('debug', args);
  };
  console.trace = (...args: unknown[]) => {
    o.trace(...args);
    forward('debug', args);
  };

  g.__hs_consoleRemotePolyfillInstalled = true;
}

/**
 * Resolves a path alias (like @hs-src/...) to a path that works with dynamic imports.
 * In Vite, @hs-src maps to ./src, so we convert it to a relative path.
 * This file is at: src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts
 * So @hs-src/hosanna-list/DynamicCell -> ../../../hosanna-list/DynamicCell
 *
 * Note: Vite handles .ts extensions automatically for dynamic imports in dev mode.
 */
function resolvePathAlias(pathSpec: string): string {
  // If it's already a relative path or absolute URL, return as-is
  if (pathSpec.startsWith('.') || pathSpec.startsWith('/') || pathSpec.startsWith('http')) {
    return pathSpec;
  }

  // Try using import.meta.resolve first if available (Vite 5+)
  // This is the preferred method as Vite will handle aliases correctly, including @hs-src/
  if (typeof import.meta !== 'undefined' && (import.meta as any).resolve) {
    try {
      const resolved = (import.meta as any).resolve(pathSpec);
      if (resolved) {
        return resolved;
      }
    } catch (_e) {
      // import.meta.resolve not available or failed, fall through to manual path conversion
      console.debug(`[hs_getClassConstructor] import.meta.resolve failed for ${pathSpec}, falling back to manual conversion`);
    }
  }

  // Fallback: Convert @hs-src/... to relative path from this file's location
  // From src/hosanna-bridge-targets/web/sg/ we need to go up 3 levels to reach src/
  // This is used when import.meta.resolve is not available (e.g., older Vite versions)
  if (pathSpec.startsWith('@hs-src/')) {
    const pathWithoutAlias = pathSpec.replace('@hs-src/', '');
    // Go up 3 levels: ../../../ to get from src/hosanna-bridge-targets/web/sg/ to src/
    // Vite will automatically resolve .ts extensions for dynamic imports
    const relativePath = `../../../${pathWithoutAlias}`;
    return relativePath;
  }

  // Return as-is if we can't resolve it (might work if Vite handles it)
  return pathSpec;
}

async function importClassModule(filePath: string): Promise<Record<string, unknown>> {
  const candidates = [
    filePath,
    `${filePath}.ts`,
    `${filePath}.tsx`,
  ];

  for (const candidate of candidates) {
    const loader = hs_classModuleLoaders[candidate];
    if (loader) {
      return loader();
    }
  }

  // Dynamic import fallback keeps dev/source-tree cases working for paths that
  // are not covered by the build-time class module registry.
  return import(/* @vite-ignore */ filePath);
}

/**
 * Initializes the class registry by reading classMap from app.config.json and dynamically importing classes.
 * This is called lazily on first use of hs_getClassConstructor.
 */
async function initializeClassRegistry(): Promise<void> {
  if (hs_classRegistryInitialized) {
    return;
  }

  try {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig');
    if (!appConfig) {
      console.warn('[hs_getClassConstructor] AppConfig not available yet, class registry will be empty');
      hs_classRegistryInitialized = true;
      return;
    }

    const classMap = appConfig.get<Record<string, string>>('classMap') || {};

    for (const [className, pathSpec] of Object.entries(classMap)) {
      try {
        // Parse format: "filePath,ClassName" or "filePath" (defaults to className)
        const [filePathRaw, exportName] = pathSpec.includes(',')
          ? pathSpec.split(',').map(s => s.trim())
          : [pathSpec.trim(), className];

        // Resolve path aliases for dynamic imports
        const filePath = resolvePathAlias(filePathRaw);
        console.debug(`[hs_getClassConstructor] Resolving ${className}: ${pathSpec} -> ${filePath}`);

        const module = await importClassModule(filePath);

        // Try named export first, then default export
        const clazz = module[exportName] || module.default;

        if (clazz && typeof clazz === 'function') {
          hs_classRegistry[className] = clazz as new () => any;
          console.info(`[hs_getClassConstructor] ✅ Registered class: ${className} from ${filePath}`);
        } else {
          console.warn(`[hs_getClassConstructor] Class ${className} not found in module ${filePath} (export: ${exportName}, available: ${Object.keys(module).join(', ')})`);
        }
      } catch (error) {
        console.error(`[hs_getClassConstructor] ❌ Failed to load class ${className} from ${pathSpec}:`, error);
        // Don't throw - continue with other classes
      }
    }

    hs_classRegistryInitialized = true;
    console.info(`[hs_getClassConstructor] Class registry initialized with ${Object.keys(hs_classRegistry).length} classes`);
  } catch (error) {
    console.error('[hs_getClassConstructor] Failed to initialize class registry:', error);
    hs_classRegistryInitialized = true; // Mark as initialized to prevent retry loops
  }
}

/**
 * Gets a class constructor by name. On web, this uses dynamic imports from the classMap in app.config.json.
 * Classes are cached after first load.
 *
 * @param name - The class name to resolve
 * @returns The class constructor
 * @throws Error if the class is not found
 */
function hs_getClassConstructor(name: string): new () => any {
  // Check if registry is initialized
  if (!hs_classRegistryInitialized) {
    throw new Error(`Class registry not initialized. Call hs_initializeClassRegistry() first, or ensure AppPerformanceManager.configure() has been called.`);
  }

  const clazz = hs_classRegistry[name];
  if (!clazz) {
    throw new Error(`Class not found: ${name}. Make sure it's defined in classMap in app.config.json and the registry has been initialized.`);
  }
  return clazz;
}

/**
 * Exported function to initialize the class registry. This should be called before using hs_getClassConstructor.
 * AppPerformanceManager will call this during configuration.
 */
export async function hs_initializeClassRegistry(): Promise<void> {
  await initializeClassRegistry();
}

/**
 * Gets a class constructor by name. Alias for hs_getClassConstructor for compatibility.
 *
 * @param name - The class name to resolve
 * @returns The class constructor
 * @throws Error if the class is not found
 */
function hs_getClassByName(name: string): new () => any {
  return hs_getClassConstructor(name);
}

function hs_core_init(): void {
  // Web has already bootstrapped the JS runtime; task startup only needs this
  // Roku bridge hook to exist so shared task initialization can run.
}

export function addWebGlobals() {
  console.info('Adding Web Globals');
  installArraySortByPolyfill();
  globalThis['GetPlatform'] = GetPlatform;
  globalThis['CreateObject'] = CreateObject;
  globalThis['GetGlobalAA'] = GetGlobalAA;
  globalThis['SetGlobalAA'] = SetGlobalAA;
  (globalThis as typeof globalThis & {
    hs_createWebTaskGlobalAA: typeof createWebTaskGlobalAA;
  }).hs_createWebTaskGlobalAA = createWebTaskGlobalAA;
  (globalThis as typeof globalThis & {
    hs_runWithGlobalAA: typeof runWithGlobalAA;
  }).hs_runWithGlobalAA = runWithGlobalAA;
  globalThis['ReadAsciiFile'] = ReadAsciiFile;
  globalThis['WriteAsciiFile'] = WriteAsciiFile;
  globalThis['Type'] = Type;
  globalThis['hs_SetAsyncManagerGeneratedInfo'] = hs_SetAsyncManagerGeneratedInfo;
  globalThis['hs_GetAsyncManagerGeneratedInfo'] = hs_GetAsyncManagerGeneratedInfo;
  globalThis['hs_getBuildData'] = hs_getBuildData;
  globalThis['hs_console_time'] = function (name: string) { }
  globalThis['hs_console_timeEnd'] = function (name: string) { }
  globalThis['hs_native_log'] = hs_native_log;
  (globalThis as typeof globalThis & { hs_core_init: () => void }).hs_core_init = hs_core_init;
  globalThis['hs_native_roku'] = function (code: string) {
    // console.info('WEB: not Running Roku code: ' + code);
  };
  globalThis['structuredClone'] = hs_structuredClone;
  globalThis['hs_GetRandomUUID'] = function (): string {
    return generateUuidV4();
  };
  globalThis['hs_resolveAsyncFunctionPointer'] = hs_resolveAsyncFunctionPointer;
  globalThis['hs_createRoUtils'] = hs_createRoUtils;
  globalThis['hs_getClassByName'] = hs_getClassByName;

  // Polyfill roUtils via factory
  (globalThis as any)['roUtils'] = CreateObject('roUtils');

  // Polyfill roRenderThreadQueue (single-threaded web shim) via factory
  (globalThis as any)['roRenderThreadQueue'] = CreateObject('roRenderThreadQueue');

  // Add console.transpileError function
  if (!(console as any).transpileError) {
    (console as any).transpileError = consoleTranspileError;
  }

  if (!(console as any).remote) {
    (console as any).remote = function (...args: unknown[]): void {
      const msg = args.map((a) => (typeof a === 'object' && a !== null ? JSON.stringify(a) : String(a))).join(' ');
      remote.log(msg);
    };
  }

  installConsoleRemoteForwardPolyfill();

  console.info('Added Web Globals');

  HsDate.sharedDate = new HsDate();
}

export function SetCreateObjectFunction(fn: any) {
  globalThis['CreateObject'] = fn;
}

export function hs_native_log(message: string) {
  console.info('[NATIVE LOG] ', message);
}
