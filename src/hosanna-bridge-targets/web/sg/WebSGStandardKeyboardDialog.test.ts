/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WebSGStandardKeyboardDialog } from './WebSGStandardKeyboardDialog';
import { WebSGScene } from './WebSGScene';
import { addWebGlobals } from './sg-global-functions-web';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

function pressDocumentKey(key: string): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('WebSGStandardKeyboardDialog TV skins', () => {
  let dialog: WebSGStandardKeyboardDialog | undefined;
  const storage = new Map<string, string>();

  beforeEach(() => {
    document.body.innerHTML = '';
    storage.clear();
    Object.defineProperty(window, 'localStorage', {
      value: {
        clear: () => storage.clear(),
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
      configurable: true,
    });
    addWebGlobals();
    _resetCachedDpiScale();
    delete (GetGlobalAA() as any).__hs_device_preset;
  });

  afterEach(() => {
    // detach document-capture key handlers
    if (dialog) {
      dialog.visible = false;
      dialog.close = true;
      dialog.render();
      dialog.unmount();
      dialog = undefined;
    }
  });

  function createDialog(): WebSGStandardKeyboardDialog {
    dialog = new WebSGStandardKeyboardDialog();
    dialog.title = 'Enter your email';
    dialog.message = ['We will not spam you'];
    dialog.buttons = ['Continue', 'Clear', 'Back'];
    dialog.visible = true;
    dialog.render();
    return dialog;
  }

  it('renders the generic card without a device preset', () => {
    const d = createDialog();
    expect(d.div!.querySelector('.hsd-card')).toBeTruthy();
    expect(d.div!.querySelector('.hsk-tv-dialog')).toBeNull();
  });

  it('renders the Roku skin for the rokufhd preset', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const d = createDialog();
    expect(d.div!.querySelector('.hsk-tv-dialog.hsk-host-roku')).toBeTruthy();
    expect(d.div!.querySelectorAll('.hsk-tv-button').length).toBe(3);
    expect(d.div!.querySelector('.hsk-tv-input')).toBeTruthy();
    // 6-column letter grid present
    expect(d.div!.querySelectorAll('.hsk-key').length).toBeGreaterThan(40);
  });

  it('navigates the Roku grid with arrows and types with Enter', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const d = createDialog();
    const input = d._inputElement!;
    input.focus();

    pressDocumentKey('ArrowDown'); // input → grid
    pressDocumentKey('Enter'); // 'a'
    expect(input.value).toBe('a');
    expect(d.text).toBe('a');

    pressDocumentKey('ArrowRight');
    pressDocumentKey('Enter'); // 'b'
    expect(d.text).toBe('ab');

    pressDocumentKey('ArrowDown');
    pressDocumentKey('Enter'); // 'h' (row 2 col 1)
    expect(d.text).toBe('abh');
  });

  it('re-render while the grid is focused does not steal focus back to the input', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const d = createDialog();
    d._inputElement!.focus();
    pressDocumentKey('ArrowDown');
    expect(d.div!.querySelector('.hsk-focused')).toBeTruthy();
    d.render();
    expect(d.div!.querySelector('.hsk-focused')).toBeTruthy();
  });

  it('escape selects the cancel-role button', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const d = createDialog();
    d._inputElement!.focus();
    pressDocumentKey('ArrowDown');
    pressDocumentKey('Escape');
    expect(d.close).toBe(true);
    // 'Back' is not matched by /cancel|close/i → falls back to index 1
    expect(d.buttonSelected).toBe(1);
  });

  it('continue via grid → buttons commits input history', () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const d = createDialog();
    const input = d._inputElement!;
    input.focus();
    input.value = 'remembered@example.com';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    pressDocumentKey('ArrowDown');
    // walk to the buttons column (7 rows in the roku letters page)
    for (let i = 0; i < 7; i++) {
      pressDocumentKey('ArrowDown');
    }
    pressDocumentKey('Enter'); // Continue
    expect(d.close).toBe(true);
    expect(d.buttonSelected).toBe(0);
    const history = JSON.parse(window.localStorage.getItem('hosanna.web.sg.keyboardHistory') ?? '[]');
    expect(history).toContain('remembered@example.com');
  });

  it('synchronously restores dialogGroup visibility so a second keyboard dialog can focus its input immediately', async () => {
    (GetGlobalAA() as any).__hs_device_preset = 'rokufhd';
    const scene = new WebSGScene();
    scene.mount();

    const first = new WebSGStandardKeyboardDialog();
    first.buttons = ['Continue', 'Back'];
    first.title = 'First field';
    first.visible = true;
    first.render();
    scene.dialog = first;
    first._inputElement!.focus();
    expect(document.activeElement).toBe(first._inputElement);

    first.close = true;
    await Promise.resolve();
    const dialogGroupDiv = (scene as any)._dialogGroup?.div as HTMLDivElement | undefined;
    expect(dialogGroupDiv?.style.display).toBe('none');

    const second = new WebSGStandardKeyboardDialog();
    dialog = second;
    second.buttons = ['Continue', 'Back'];
    second.title = 'Second field';
    second.visible = true;
    second.render();
    scene.dialog = second;

    // dialogGroup must be synchronously visible before microtasks flush so browser focus succeeds
    expect(dialogGroupDiv?.style.display).toBe('block');
    second._inputElement!.focus();
    expect(document.activeElement).toBe(second._inputElement);

    scene.unmount();
  });
});
