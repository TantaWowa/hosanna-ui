// hs:exclude-from-platform roku
import { getDevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';

/**
 * Visual style of the emulated on-screen keyboard, derived from the active device preset
 * (`?device=` → GlobalAA `__hs_device_preset`). No preset → undefined → emulation is inert
 * and the plain web input / generic dialog behavior is preserved.
 */
export type EmulatedKeyboardStyle = 'roku';

export function isTvEmulatedKeyboardStyle(style: EmulatedKeyboardStyle | undefined): boolean {
  return style === 'roku';
}

/**
 * Resolves the emulated keyboard style for the current run.
 * Returns undefined when no device preset is active or the preset is unknown.
 */
export function resolveEmulatedKeyboardStyle(): EmulatedKeyboardStyle | undefined {
  const aa = GetGlobalAA() as Record<string, unknown>;
  const presetId = aa.__hs_device_preset;
  if (typeof presetId !== 'string') {
    return undefined;
  }
  const preset = getDevicePreset(presetId);
  if (!preset) {
    return undefined;
  }
  if (preset.os === 'roku') {
    return 'roku';
  }
  return undefined;
}

/**
 * Runs fn with the given GlobalAA active. Uses the globally-installed hs_runWithGlobalAA
 * (set by addWebGlobals) rather than importing sg-global-functions-web, which would create a
 * circular import through WebFactoryFunctions.
 */
export function runWithOwnerGlobalAA(aa: Record<string, unknown> | undefined, fn: () => void): void {
  const runner = (globalThis as Record<string, unknown>).hs_runWithGlobalAA as
    | (<T>(aa: unknown, fn: () => T) => T)
    | undefined;
  if (aa && typeof runner === 'function') {
    runner(aa, fn);
    return;
  }
  fn();
}
