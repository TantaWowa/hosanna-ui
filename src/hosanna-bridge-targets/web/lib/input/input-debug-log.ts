import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';

type DebugData = Record<string, unknown>;

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on', 'all']);
const FALSE_VALUES = new Set(['0', 'false', 'no', 'off', 'none']);
export const INPUT_ADAPTER_DEBUG_KEYWORD = 'HS_INPUT_ADAPTER_DEBUG';

export function isInputAdapterDebugLoggingEnabled(): boolean {
  const globalOverride = (globalThis as { __HS_INPUT_ADAPTER_DEBUG?: boolean }).__HS_INPUT_ADAPTER_DEBUG;
  if (globalOverride !== undefined) return globalOverride;

  const queryOverride = getQueryDebugOverride();
  if (queryOverride !== undefined) return queryOverride;

  const flagOverride = getDebugFlagOverride();
  if (flagOverride !== undefined) return flagOverride;

  return false;
}

export function logInputAdapterDebug(adapterName: string, eventName: string, data: DebugData = {}): void {
  if (!isInputAdapterDebugLoggingEnabled()) return;
  const message = `[${INPUT_ADAPTER_DEBUG_KEYWORD}][InputAdapter:${adapterName}] ${eventName}`;
  try {
    console.info(message, { keyword: INPUT_ADAPTER_DEBUG_KEYWORD, ...data });
  } catch {
    console.info(message);
  }
}

export function getInputDebugViewId(view: unknown): string | undefined {
  if (!view || typeof view !== 'object') return undefined;
  const viewLike = view as {
    _hid?: unknown;
    id?: unknown;
    constructor?: { name?: string };
  };
  const id = typeof viewLike._hid === 'string'
    ? viewLike._hid
    : typeof viewLike.id === 'string'
      ? viewLike.id
      : undefined;
  const className = viewLike.constructor?.name;
  if (id && className) return `${className}:${id}`;
  return id ?? className;
}

export function getInputDebugControllerName(controller: unknown): string | undefined {
  if (!controller || typeof controller !== 'object') return undefined;
  return (controller as { constructor?: { name?: string } }).constructor?.name;
}

function getQueryDebugOverride(): boolean | undefined {
  if (typeof window === 'undefined') return undefined;
  if (typeof URLSearchParams === 'undefined') return undefined;
  const params = new URLSearchParams(window.location.search);
  const value = params.get('inputDebug') ?? params.get('inputAdapterDebug');
  if (value === null) return undefined;
  const normalized = value.toLowerCase();
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  return undefined;
}

function getDebugFlagOverride(): boolean | undefined {
  try {
    const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils', false);
    const flag = developerUtils?.getFlag<boolean>('inputAdapters.debugLogging');
    if (typeof flag === 'boolean') return flag;
    const legacyFlag = developerUtils?.getFlag<boolean>('input.debugLogging');
    return typeof legacyFlag === 'boolean' ? legacyFlag : undefined;
  } catch {
    return undefined;
  }
}
