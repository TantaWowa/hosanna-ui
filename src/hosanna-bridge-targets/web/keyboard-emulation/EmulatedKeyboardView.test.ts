/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEmulatedKeyToInput, buildEmulatedKeyboardDom, resolveEmulatedKeyChar } from './EmulatedKeyboardView';
import { ROKU_LAYOUT } from './layouts/roku';
import { EmulatedKeyboardLayout, EmulatedKeyDef } from './keyboard-layout-types';

function layoutInvariants(layout: EmulatedKeyboardLayout): void {
  expect(layout.pages.length).toBeGreaterThan(0);
  const pageIds = new Set(layout.pages.map(p => p.id));
  for (const page of layout.pages) {
    expect(page.rows.length).toBeGreaterThan(0);
    for (const row of page.rows) {
      expect(row.length).toBeGreaterThan(0);
      for (const key of row) {
        if (key.action === 'char') {
          expect(key.char, `char key in ${layout.style}/${page.id}`).toBeTruthy();
        }
        if (key.action === 'page') {
          expect(pageIds.has(key.targetPageId ?? ''), `page ref ${key.targetPageId} in ${layout.style}`).toBe(true);
        }
      }
    }
  }
  const portrait = layout.heightForSurface(393, 852);
  const landscape = layout.heightForSurface(852, 393);
  expect(portrait).toBeGreaterThan(0);
  expect(portrait).toBeLessThan(852);
  expect(landscape).toBeGreaterThan(0);
  expect(landscape).toBeLessThanOrEqual(portrait);
}

describe('layout data invariants', () => {
  it('roku', () => layoutInvariants(ROKU_LAYOUT));
});

describe('applyEmulatedKeyToInput', () => {
  let input: HTMLInputElement;

  beforeEach(() => {
    input = document.createElement('input');
    document.body.appendChild(input);
  });

  function press(def: EmulatedKeyDef, shifted = false): void {
    applyEmulatedKeyToInput(input, def, shifted);
  }

  it('inserts characters at the caret and fires the input event', () => {
    const onInput = vi.fn();
    input.addEventListener('input', onInput);
    press({ action: 'char', char: 'h' });
    press({ action: 'char', char: 'i' });
    expect(input.value).toBe('hi');
    expect(onInput).toHaveBeenCalledTimes(2);

    input.setSelectionRange(1, 1);
    press({ action: 'char', char: 'a' });
    expect(input.value).toBe('hai');
  });

  it('honors shift state and explicit shiftChar', () => {
    press({ action: 'char', char: 'q' }, true);
    expect(input.value).toBe('Q');
    press({ action: 'char', char: '1', shiftChar: '!' }, true);
    expect(input.value).toBe('Q!');
    expect(resolveEmulatedKeyChar({ action: 'space' }, true)).toBe(' ');
  });

  it('backspace deletes before the caret or the selection', () => {
    input.value = 'hello';
    input.setSelectionRange(5, 5);
    press({ action: 'backspace' });
    expect(input.value).toBe('hell');

    input.setSelectionRange(1, 3);
    press({ action: 'backspace' });
    expect(input.value).toBe('hl');

    input.setSelectionRange(0, 0);
    const onInput = vi.fn();
    input.addEventListener('input', onInput);
    press({ action: 'backspace' });
    expect(input.value).toBe('hl');
    expect(onInput).not.toHaveBeenCalled();
  });

  it('respects maxLength', () => {
    input.maxLength = 2;
    press({ action: 'char', char: 'a' });
    press({ action: 'char', char: 'b' });
    press({ action: 'char', char: 'c' });
    expect(input.value).toBe('ab');
  });

  it('ignores non-text actions', () => {
    press({ action: 'shift' });
    press({ action: 'done' });
    press({ action: 'dismiss' });
    press({ action: 'page', targetPageId: 'x' });
    expect(input.value).toBe('');
  });
});

describe('buildEmulatedKeyboardDom', () => {
  let root: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
  });

  it('builds all pages, shows only the first, and switches pages', () => {
    const handle = buildEmulatedKeyboardDom(root, { layout: ROKU_LAYOUT, onKey: vi.fn() });
    const pages = root.querySelectorAll<HTMLElement>('.hsk-page');
    expect(pages.length).toBe(2);
    expect(pages[0].style.display).toBe('');
    expect(pages[1].style.display).toBe('none');

    handle.setActivePage('symbols');
    expect(handle.activePageId).toBe('symbols');
    expect(pages[0].style.display).toBe('none');
    expect(pages[1].style.display).toBe('');
  });

  it('fires onKey with shift state on pointerdown and keeps focus (preventDefault)', () => {
    const onKey = vi.fn();
    const handle = buildEmulatedKeyboardDom(root, { layout: ROKU_LAYOUT, onKey });
    const firstKey = handle.activePageKeys()[0][0];
    expect(firstKey.def.char).toBe('a');

    const event = new Event('pointerdown', { bubbles: true, cancelable: true });
    firstKey.element.dispatchEvent(event);
    expect(onKey).toHaveBeenCalledWith(firstKey.def, false);
    expect(event.defaultPrevented).toBe(true);

    handle.setShiftState(true);
    firstKey.element.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(onKey).toHaveBeenLastCalledWith(firstKey.def, true);
  });

  it('re-labels char keys when shift state changes', () => {
    const handle = buildEmulatedKeyboardDom(root, { layout: ROKU_LAYOUT, onKey: vi.fn() });
    const qKey = handle.activePageKeys()[0][0];
    expect(qKey.element.textContent).toBe('a');
    handle.setShiftState(true);
    expect(qKey.element.textContent).toBe('A');
    handle.setShiftState(false);
    expect(qKey.element.textContent).toBe('a');
  });

  it('destroy removes the DOM', () => {
    const handle = buildEmulatedKeyboardDom(root, { layout: ROKU_LAYOUT, onKey: vi.fn() });
    expect(root.querySelector('.hsk-keyboard')).toBeTruthy();
    handle.destroy();
    expect(root.querySelector('.hsk-keyboard')).toBeNull();
  });
});
