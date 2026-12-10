import { describe, expect, it } from 'vitest';
import { resolveWebInputAdapterProfile } from './web-input-adapter-profile';

describe('resolveWebInputAdapterProfile', () => {
  it('defaults to Roku emulation with debug hover disabled', () => {
    const profile = resolveWebInputAdapterProfile('');

    expect(profile.isRokuEmulationEnabled).toBe(true);
    expect(profile.isKeyboardRokuEnabled).toBe(true);
    expect(profile.isDebugEnabled).toBe(false);
    expect(profile.isMouseEnabled).toBe(false);
    expect(profile.isTouchEnabled).toBe(false);
    expect(profile.isMouseTouchEnabled).toBe(false);
    expect(profile.isTouchMousePointerEnabled).toBe(false);
    expect(profile.isWebKeyboardEnabled).toBe(false);
  });

  it('enables debug hover only when explicitly requested', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=debug');

    expect(profile.enabledAdapters).toEqual(['debug']);
    expect(profile.isRokuEmulationEnabled).toBe(false);
    expect(profile.isKeyboardRokuEnabled).toBe(false);
    expect(profile.isDebugEnabled).toBe(true);
  });

  it('treats ?adapters=roku as a web Roku emulation profile', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=roku');

    expect(profile.isKeyboardRokuEnabled).toBe(true);
    expect(profile.isTouchEnabled).toBe(false);
    expect(profile.isMouseTouchEnabled).toBe(false);
    expect(profile.isTouchMousePointerEnabled).toBe(false);
    expect(profile.isWebKeyboardEnabled).toBe(false);
    expect(profile.isMouseEnabled).toBe(false);
    expect(profile.isDebugEnabled).toBe(false);
  });

  it('keeps touch explicit when combining touch with Roku emulation', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=roku,touch');

    expect(profile.isKeyboardRokuEnabled).toBe(true);
    expect(profile.isTouchEnabled).toBe(true);
    expect(profile.isMouseTouchEnabled).toBe(true);
    expect(profile.isTouchMousePointerEnabled).toBe(true);
  });

  it('enables touch-only mode with mouse pointer touch emulation for web testing', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=touch');

    expect(profile.enabledAdapters).toEqual(['touch']);
    expect(profile.isRokuEmulationEnabled).toBe(false);
    expect(profile.isKeyboardRokuEnabled).toBe(false);
    expect(profile.isWebKeyboardEnabled).toBe(false);
    expect(profile.isMouseEnabled).toBe(false);
    expect(profile.isTouchEnabled).toBe(true);
    expect(profile.isMouseTouchEnabled).toBe(true);
    expect(profile.isTouchMousePointerEnabled).toBe(true);
    expect(profile.isDebugEnabled).toBe(false);
  });

  it('keeps keyboard mapped to Roku while touch remains mouse-emulatable in combined web testing mode', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=touch,keyboard');

    expect(profile.enabledAdapters).toEqual(['touch', 'keyboard']);
    expect(profile.isKeyboardRokuEnabled).toBe(true);
    expect(profile.isWebKeyboardEnabled).toBe(false);
    expect(profile.isMouseEnabled).toBe(false);
    expect(profile.isTouchEnabled).toBe(true);
    expect(profile.isMouseTouchEnabled).toBe(true);
    expect(profile.isTouchMousePointerEnabled).toBe(true);
  });

  it('does not enable mouse-touch emulation when the dedicated mouse adapter is enabled', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=touch,mouse');

    expect(profile.isMouseEnabled).toBe(true);
    expect(profile.isTouchEnabled).toBe(true);
    expect(profile.isMouseTouchEnabled).toBe(false);
    expect(profile.isTouchMousePointerEnabled).toBe(false);
  });

  it('keeps the genuine browser keyboard adapter as an explicit webkeyboard mode', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=webkeyboard');

    expect(profile.isKeyboardRokuEnabled).toBe(false);
    expect(profile.isWebKeyboardEnabled).toBe(true);
    expect(profile.isTouchEnabled).toBe(false);
  });

  it('keeps keyboard mapped to the Roku native input path', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=keyboard');

    expect(profile.isKeyboardRokuEnabled).toBe(true);
    expect(profile.isWebKeyboardEnabled).toBe(false);
  });

  it('does not enable keyboard input when only mouse is requested', () => {
    const profile = resolveWebInputAdapterProfile('?adapters=mouse');

    expect(profile.isKeyboardRokuEnabled).toBe(false);
    expect(profile.isWebKeyboardEnabled).toBe(false);
    expect(profile.isMouseEnabled).toBe(true);
    expect(profile.isTouchEnabled).toBe(false);
  });
});
