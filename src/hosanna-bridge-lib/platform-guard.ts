// hs:exclude-from-platform roku
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { PlatformCapabilities, PlatformRuntime } from './platform-capabilities';

/** Platform availability guards for Roku and its web emulation. */

/** Coarse platform targets, matching the bridge-target directory names. */
export type HsPlatformTarget = 'web' | 'roku';

interface PlatformRestrictionCarrier {
  __hs_platform_restrictions__?: Record<string, HsPlatformTarget[]>;
}

let cachedTarget: HsPlatformTarget | undefined;
let testTargetOverride: HsPlatformTarget | 'unresolved' | undefined;
const warnedMembers: Record<string, boolean> = {};

export const CAPABILITY_QUERY_OVERRIDE_SERVICE_KEY = 'capabilityQueryOverride';

/** Optional runtime override for capability paths whose implementation is mutable. */
export interface ICapabilityQueryOverride {
  getCapabilityOverride(path: string): boolean | undefined;
}

/** Test seam: force the current platform target ('unresolved' simulates pre-boot). */
export function setHsPlatformTargetForTesting(target: HsPlatformTarget | 'unresolved' | undefined): void {
  testTargetOverride = target;
  cachedTarget = undefined;
  for (const key in warnedMembers) {
    delete warnedMembers[key];
  }
}

/**
 * The current platform target, derived from the IOC-registered
 * `platformCapabilities`. Undefined while the container is not yet available
 * (early boot, bare unit tests) — callers treat that as "allow".
 */
export function currentHsPlatformTarget(): HsPlatformTarget | undefined {
  if (testTargetOverride !== undefined) {
    return testTargetOverride === 'unresolved' ? undefined : testTargetOverride;
  }
  if (cachedTarget !== undefined) {
    return cachedTarget;
  }
  const capabilities = resolveCapabilities();
  if (!capabilities) {
    return undefined;
  }
  cachedTarget = runtimeToTarget(capabilities.runtime);
  return cachedTarget;
}

/** True when the current platform is in the declared set, or identity is unresolved (fail open). */
export function isHsPlatformAllowed(platforms: HsPlatformTarget[]): boolean {
  const current = currentHsPlatformTarget();
  if (current === undefined) {
    return true;
  }
  return platforms.indexOf(current) !== -1;
}

/**
 * Capability query over the IOC-registered PlatformCapabilities, e.g.
 * `supportsCapability('casting.chromecastPicker')`. Returns false when the
 * path is unknown; returns `fallback` (default false) when capabilities are
 * not resolvable yet.
 */
export function supportsCapability(path: string, fallback = false): boolean {
  const override = resolveCapabilityQueryOverride()?.getCapabilityOverride(path);
  if (override !== undefined) {
    return override;
  }
  const capabilities = resolveCapabilities();
  if (!capabilities) {
    return fallback;
  }
  let node: unknown = capabilities;
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object') {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return node === true;
}

function resolveCapabilityQueryOverride(): ICapabilityQueryOverride | undefined {
  try {
    const resolved = AppUtils.resolve<ICapabilityQueryOverride>(CAPABILITY_QUERY_OVERRIDE_SERVICE_KEY, false);
    if (resolved) return resolved;
  } catch {
    // Fall through to the lazy IoC path when the global container exists but
    // AppUtils has not cached this optional service.
  }
  try {
    const ioc = (GetGlobalAA() as Record<string, unknown>).__hs_ioc as IoCContainer | undefined;
    return ioc?.resolveOptional<ICapabilityQueryOverride>(CAPABILITY_QUERY_OVERRIDE_SERVICE_KEY);
  } catch {
    return undefined;
  }
}

/**
 * Declares the platform targets a field or method exists on.
 *
 * Composes with other decorators: list `@hsPlatforms` ABOVE `@sgField` so it
 * applies after (decorators apply bottom-up) and can observe the installed
 * accessor.
 */
export function hsPlatforms(...platforms: HsPlatformTarget[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function (target: any, key: string, descriptor?: PropertyDescriptor): void {
    recordRestriction(target, key, platforms);

    if (descriptor && typeof descriptor.value === 'function') {
      const original = descriptor.value as (...args: unknown[]) => unknown;
      descriptor.value = function (...args: unknown[]) {
        warnIfNotAllowed(target, key, platforms);
        return original.apply(this, args);
      };
      return;
    }

    const existing = Object.getOwnPropertyDescriptor(target, key);
    if (existing && (existing.get || existing.set)) {
      // Wrap an accessor installed by a prior decorator (e.g. @sgField).
      Object.defineProperty(target, key, {
        get: existing.get,
        set: function (value: unknown) {
          warnIfNotAllowed(target, key, platforms);
          if (existing.set) {
            existing.set.call(this, value);
          }
        },
        enumerable: existing.enumerable,
        configurable: true,
      });
      return;
    }

    // Plain field: install a pass-through accessor that warns on writes.
    const privateKey = `__hsp_${key}`;
    Object.defineProperty(target, key, {
      get: function () {
        return (this as Record<string, unknown>)[privateKey];
      },
      set: function (value: unknown) {
        warnIfNotAllowed(target, key, platforms);
        (this as Record<string, unknown>)[privateKey] = value;
      },
      enumerable: true,
      configurable: true,
    });
  };
}

/** The platform restrictions declared on a class (and its prototype chain). */
export function getHsPlatformRestrictions(instanceOrPrototype: object): Record<string, HsPlatformTarget[]> {
  const merged: Record<string, HsPlatformTarget[]> = {};
  let node: object | undefined = instanceOrPrototype;
  while (node) {
    const restrictions = (node as PlatformRestrictionCarrier).__hs_platform_restrictions__;
    if (restrictions && Object.prototype.hasOwnProperty.call(node, '__hs_platform_restrictions__')) {
      for (const key in restrictions) {
        if (merged[key] === undefined) {
          merged[key] = restrictions[key];
        }
      }
    }
    node = Object.getPrototypeOf(node) as object | undefined;
  }
  return merged;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function recordRestriction(target: any, key: string, platforms: HsPlatformTarget[]): void {
  const carrier = target as PlatformRestrictionCarrier;
  if (!Object.prototype.hasOwnProperty.call(carrier, '__hs_platform_restrictions__')) {
    carrier.__hs_platform_restrictions__ = {};
  }
  if (carrier.__hs_platform_restrictions__) {
    carrier.__hs_platform_restrictions__[key] = platforms;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function warnIfNotAllowed(target: any, key: string, platforms: HsPlatformTarget[]): void {
  if (isHsPlatformAllowed(platforms)) {
    return;
  }
  const className = target?.constructor?.name ?? 'unknown';
  const memberId = `${className}.${key}`;
  if (warnedMembers[memberId]) {
    return;
  }
  warnedMembers[memberId] = true;
  console.warn(
    `[hsPlatforms] ${memberId} is declared for platforms [${platforms.join(', ')}] but was used on '${currentHsPlatformTarget()}'. ` +
      'The call/write passes through; expect unsupported results or no effect on this platform.'
  );
}

function runtimeToTarget(runtime: PlatformRuntime): HsPlatformTarget {
  if (runtime === PlatformRuntime.RokuSceneGraph) {
    return 'roku';
  }
  return 'web';
}

function resolveCapabilities(): PlatformCapabilities | undefined {
  try {
    return AppUtils.resolve<PlatformCapabilities>('platformCapabilities', false) ?? undefined;
  } catch {
    // Container not initialized yet (early boot or bare tests).
    return undefined;
  }
}
