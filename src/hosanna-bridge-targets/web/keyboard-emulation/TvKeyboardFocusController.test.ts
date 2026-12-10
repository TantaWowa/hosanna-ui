/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildEmulatedKeyboardDom, EmulatedKeyboardViewHandle } from './EmulatedKeyboardView';
import { ROKU_LAYOUT } from './layouts/roku';
import { TvKeyboardFocusController, TvFocusCallbacks } from './TvKeyboardFocusController';

describe('TvKeyboardFocusController', () => {
  let handle: EmulatedKeyboardViewHandle;
  let buttons: HTMLElement[];
  let callbacks: { [K in keyof TvFocusCallbacks]: ReturnType<typeof vi.fn> };
  let controller: TvKeyboardFocusController;

  beforeEach(() => {
    document.body.innerHTML = '';
    const root = document.createElement('div');
    document.body.appendChild(root);
    handle = buildEmulatedKeyboardDom(root, { layout: ROKU_LAYOUT, onKey: vi.fn() });
    buttons = [document.createElement('button'), document.createElement('button')];
    callbacks = {
      onSelectKey: vi.fn(),
      onSelectButton: vi.fn(),
      onExitTop: vi.fn(),
    };
    controller = new TvKeyboardFocusController(() => handle.activePageKeys(), buttons, callbacks);
  });

  function focusedKeyChar(): string | undefined {
    for (const row of handle.activePageKeys()) {
      for (const ref of row) {
        if (ref.element.classList.contains('hsk-focused')) {
          return ref.def.char ?? ref.def.label;
        }
      }
    }
    return undefined;
  }

  it('enters at the top-left key and navigates the grid', () => {
    controller.enterFromTop();
    expect(focusedKeyChar()).toBe('a');
    controller.move('right');
    expect(focusedKeyChar()).toBe('b');
    controller.move('down');
    expect(focusedKeyChar()).toBe('h');
    controller.move('left');
    expect(focusedKeyChar()).toBe('g');
    controller.move('left');
    expect(focusedKeyChar()).toBe('g');
  });

  it('exits to the input when moving up from the first row', () => {
    controller.enterFromTop();
    controller.move('up');
    expect(callbacks.onExitTop).toHaveBeenCalled();
    expect(focusedKeyChar()).toBeUndefined();
  });

  it('descends into the button column past the last row and back up', () => {
    controller.enterFromTop();
    const rowCount = handle.activePageKeys().length;
    for (let i = 0; i < rowCount; i++) {
      controller.move('down');
    }
    expect(controller.activeZone).toBe('buttons');
    expect(buttons[0].classList.contains('hsk-focused')).toBe(true);

    controller.move('down');
    expect(buttons[1].classList.contains('hsk-focused')).toBe(true);
    controller.move('up');
    controller.move('up');
    expect(controller.activeZone).toBe('grid');
    expect(focusedKeyChar()).toBeDefined();
  });

  it('select fires the right callback per zone', () => {
    controller.enterFromTop();
    controller.select();
    expect(callbacks.onSelectKey).toHaveBeenCalledWith(expect.objectContaining({ char: 'a' }));

    const rowCount = handle.activePageKeys().length;
    for (let i = 0; i < rowCount; i++) {
      controller.move('down');
    }
    controller.select();
    expect(callbacks.onSelectButton).toHaveBeenCalledWith(0);
  });

  it('clamps the column when moving between ragged rows', () => {
    controller.enterFromTop();
    for (let i = 0; i < 5; i++) {
      controller.move('right');
    }
    expect(focusedKeyChar()).toBe('f');
    for (let i = 0; i < 6; i++) {
      controller.move('down');
    }
    // function row has 4 keys — column clamped
    expect(controller.activeZone).toBe('grid');
    expect(focusedKeyChar()).toBeDefined();
  });

  it('refresh re-clamps after a page switch', () => {
    controller.enterFromTop();
    handle.setActivePage('symbols');
    controller.refresh();
    expect(focusedKeyChar()).toBe('!');
  });
});
