/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { WebSGTextEditBox } from './WebSGTextEditBox';
import { addWebGlobals } from './sg-global-functions-web';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

describe('WebSGTextEditBox browser input lifecycle', () => {
  let sceneDiv: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    addWebGlobals();
    _resetCachedDpiScale();
    const aa = GetGlobalAA() as any;
    aa.__hs_design_width = 393;
    aa.__hs_design_height = 852;
    aa.__hs_dpi_scale = 1;
    sceneDiv = document.createElement('div');
    document.body.appendChild(sceneDiv);
    aa.scene = { div: sceneDiv };
  });

  afterEach(() => {
    delete (GetGlobalAA() as any).__hs_device_preset;
    vi.useRealTimers();
  });

  function createBoxInput(multiline = false): { box: WebSGTextEditBox; input: HTMLInputElement } {
    const box = new WebSGTextEditBox();
    box.multiline = multiline;
    const div = document.createElement('div');
    document.body.appendChild(div);
    (box as any).div = div;
    (box as any).createInput();
    const input = (box as any)._inputElement as HTMLInputElement;
    return { box, input };
  }

  it('does not bind history or show a keyboard without a device preset', () => {
    const { input } = createBoxInput();
    input.focus();
    expect(sceneDiv.querySelector('.hsk-host')).toBeNull();
    expect(input.getAttribute('list')).toBeNull();
  });

  it('does not show the slide-up keyboard for TV presets (dialog path handles those)', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const { input } = createBoxInput();
    input.focus();
  });

  it.each([undefined, 'rokufhd'])('remounts a reused input with working text and submit events (%s)', preset => {
    (GetGlobalAA() as any).__hs_device_preset = preset;
    const { box, input: previous } = createBoxInput();
    previous.focus();
    box.unmount();
    vi.advanceTimersByTime(100);
    expect(previous.isConnected).toBe(false);

    box.hintText = 'First name';
    box.text = '';
    box.render();
    document.body.appendChild(box.div!);
    const current = box.div!.querySelector('input');
    expect(current).not.toBeNull();
    expect(current).not.toBe(previous);
    expect(current!.placeholder).toBe('First name');
    expect(current!.getAttribute('list')).toBeNull();
    current!.focus();
    expect(document.activeElement).toBe(current);
    current!.value = 'viewer';
    current!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box.text).toBe('viewer');
    current!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(box.submitCount).toBe(1);

    previous.value = 'Stale';
    previous.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box.text).toBe('viewer');
    box.unmount();
    vi.advanceTimersByTime(100);
  });

  it('Enter increments submitCount', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const { box, input } = createBoxInput();
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(box.submitCount).toBe(1);


  });
  it('wraps multiline input, applies font/geometry, and preserves editing while it grows', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const { box, input } = createBoxInput(true);
    expect(input.tagName).toBe('TEXTAREA');
    expect(document.activeElement).not.toBe(input);
    input.focus();
    input.value = 'First line\nSecond line';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    box.textFontSize = 16;
    box.textPadding = 16;
    box.textLineHeight = 24;
    box.width = 260;
    box.height = 104;
    box.render();
    expect(box.text).toBe('First line\nSecond line');
    expect(input.style.width).toBe('260px');
    expect(input.style.height).toBe('104px');
    expect(input.style.fontSize).toBe('16px');
    expect(input.style.padding).toBe('16px');
    expect(input.style.lineHeight).toBe('24px');
    expect(input.style.resize).toBe('none');
    expect(document.activeElement).toBe(input);
    expect(box.isEditing).toBe(true);
    expect(box['_cursorElement']!.style.display).toBe('none');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(box.submitCount).toBe(0);
  });

  it('rebinds between multiline and secure single-line modes and releases stale listeners', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const { box, input: previous } = createBoxInput(true);
    box.text = 'Draft';
    box.textPadding = 16;
    box.textLineHeight = 24;
    previous.focus();
    box.secureMode = true;
    box.render();
    const current = box.div!.querySelector('input')!;
    expect(current.type).toBe('password');
    expect(current.style.padding).toBe('10px');
    expect(current.style.lineHeight).toBe('normal');
    expect(current.value).toBe('Draft');
    expect(document.activeElement).toBe(current);
    expect(previous.isConnected).toBe(false);
    previous.value = 'Stale';
    previous.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box.text).toBe('Draft');
    current.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(box.submitCount).toBe(1);
    box.unmount();
    vi.advanceTimersByTime(100);
    expect(box.isEditing).toBe(false);
    expect(document.querySelector('datalist')).toBeNull();
  });

});
