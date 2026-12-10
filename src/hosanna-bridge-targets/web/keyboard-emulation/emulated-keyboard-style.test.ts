/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from 'vitest';
import { DEVICE_PRESETS } from '@hs-src/hosanna-ui/lib/device-presets';
import { addWebGlobals } from '../sg/sg-global-functions-web';
import {
  isTvEmulatedKeyboardStyle,
  resolveEmulatedKeyboardStyle,
} from './emulated-keyboard-style';

describe('device preset os matrix', () => {
  it('assigns the expected os to every preset', () => {
    const expected: Record<string, string> = { rokusd: 'roku', rokuhd: 'roku', rokufhd: 'roku' };
    for (const id of Object.keys(DEVICE_PRESETS)) {
      expect(DEVICE_PRESETS[id].os, `preset ${id}`).toBe(expected[id]);
    }
    expect(Object.keys(expected).sort()).toEqual(Object.keys(DEVICE_PRESETS).sort());
  });
});

describe('resolveEmulatedKeyboardStyle', () => {
  beforeEach(() => {
    addWebGlobals();
    delete (GetGlobalAA() as any).__hs_device_preset;
  });

  function setPreset(id: string | undefined): void {
    const aa = GetGlobalAA() as any;
    if (id === undefined) {
      delete aa.__hs_device_preset;
    } else {
      aa.__hs_device_preset = id;
    }
  }

  it('maps presets to styles', () => {
    const matrix: [string, string][] = [['rokusd', 'roku'], ['rokuhd', 'roku'], ['rokufhd', 'roku']];
    for (const [preset, style] of matrix) {
      setPreset(preset);
      expect(resolveEmulatedKeyboardStyle(), preset).toBe(style);
    }
  });

  it('returns undefined with no preset or an unknown preset', () => {
    setPreset(undefined);
    expect(resolveEmulatedKeyboardStyle()).toBeUndefined();
    setPreset('not-a-device');
    expect(resolveEmulatedKeyboardStyle()).toBeUndefined();
    setPreset('apple-watch-series-11-46mm');
    expect(resolveEmulatedKeyboardStyle()).toBeUndefined();
    setPreset('wear-os-large-round');
    expect(resolveEmulatedKeyboardStyle()).toBeUndefined();
  });

  it('classifies styles', () => {
    expect(isTvEmulatedKeyboardStyle('roku')).toBe(true);
  });
});
