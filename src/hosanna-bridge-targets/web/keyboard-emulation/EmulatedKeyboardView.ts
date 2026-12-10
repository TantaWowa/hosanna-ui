// hs:exclude-from-platform roku
import './emulated-keyboard.css';
import { EmulatedKeyboardLayout, EmulatedKeyDef } from './keyboard-layout-types';

export interface EmulatedKeyboardViewOptions {
  layout: EmulatedKeyboardLayout;
  onKey(key: EmulatedKeyDef, shifted: boolean): void;
}

export interface EmulatedKeyRef {
  def: EmulatedKeyDef;
  element: HTMLElement;
  pageId: string;
  /** Row index within the page. */
  row: number;
  /** Column index within the row. */
  col: number;
}

export interface EmulatedKeyboardViewHandle {
  readonly shifted: boolean;
  readonly activePageId: string;
  setShiftState(shifted: boolean): void;
  setActivePage(pageId: string): void;
  /** Key refs for the active page, row-major — used by TV focus controllers. */
  activePageKeys(): EmulatedKeyRef[][];
  destroy(): void;
}

/** Resolves the character a key inserts, honoring shift state. */
export function resolveEmulatedKeyChar(key: EmulatedKeyDef, shifted: boolean): string {
  if (key.action === 'space') {
    return ' ';
  }
  const char = key.char ?? '';
  if (!shifted) {
    return char;
  }
  return key.shiftChar ?? char.toUpperCase();
}

/**
 * Applies an emulated key press to a DOM input through the same event path physical typing uses:
 * mutates value at the caret, then dispatches a bubbling 'input' event so the existing
 * WebSGTextEditBox.oninput handler (→ text sgField → onTextChange → history) fires unchanged.
 */
export function applyEmulatedKeyToInput(input: HTMLInputElement | HTMLTextAreaElement, key: EmulatedKeyDef, shifted: boolean): void {
  if (key.action !== 'char' && key.action !== 'space' && key.action !== 'backspace') {
    return;
  }
  const value = input.value;
  const start = input.selectionStart ?? value.length;
  const end = input.selectionEnd ?? value.length;
  if (key.action === 'backspace') {
    if (start === end && start > 0) {
      input.value = value.slice(0, start - 1) + value.slice(end);
      setCaret(input, start - 1);
    } else if (start !== end) {
      input.value = value.slice(0, start) + value.slice(end);
      setCaret(input, start);
    } else {
      return;
    }
  } else {
    const inserted = resolveEmulatedKeyChar(key, shifted);
    if (inserted.length === 0) {
      return;
    }
    const maxLength = input.maxLength;
    if (maxLength > 0 && value.length - (end - start) + inserted.length > maxLength) {
      return;
    }
    input.value = value.slice(0, start) + inserted + value.slice(end);
    setCaret(input, start + inserted.length);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function setCaret(input: HTMLInputElement | HTMLTextAreaElement, position: number): void {
  try {
    input.setSelectionRange(position, position);
  } catch {
    // some input types (e.g. number) reject selection APIs — caret falls to the end, acceptable
  }
}

/**
 * Builds keyboard DOM from layout data. All pages are built up front; only the active page is
 * visible. Keys act on pointerdown with preventDefault so the target input never loses focus
 * (keeps the caret visible and physical-keyboard passthrough working).
 */
export function buildEmulatedKeyboardDom(
  root: HTMLElement,
  options: EmulatedKeyboardViewOptions
): EmulatedKeyboardViewHandle {
  const layout = options.layout;
  const pageElements: Record<string, HTMLElement> = {};
  const pageKeys: Record<string, EmulatedKeyRef[][]> = {};
  let shifted = false;
  let activePageId = layout.pages.length > 0 ? layout.pages[0].id : '';

  const container = document.createElement('div');
  container.className = 'hsk-keyboard';
  root.appendChild(container);

  for (const page of layout.pages) {
    const pageDiv = document.createElement('div');
    pageDiv.className = 'hsk-page';
    pageDiv.dataset.pageId = page.id;
    const refs: EmulatedKeyRef[][] = [];
    for (let rowIndex = 0; rowIndex < page.rows.length; rowIndex++) {
      const row = page.rows[rowIndex];
      const rowDiv = document.createElement('div');
      rowDiv.className = 'hsk-row';
      const rowRefs: EmulatedKeyRef[] = [];
      for (let colIndex = 0; colIndex < row.length; colIndex++) {
        const def = row[colIndex];
        const keyEl = document.createElement('div');
        keyEl.className = 'hsk-key' + (def.styleClass ? ' ' + def.styleClass : '');
        keyEl.style.flexGrow = String(def.widthUnits ?? 1);
        keyEl.style.flexBasis = '0';
        renderKeyLabel(keyEl, def, shifted);
        keyEl.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          event.stopPropagation();
          options.onKey(def, shifted);
        });
        // Block click/mouse events from reaching scene-level adapters.
        keyEl.addEventListener('mousedown', (event) => {
          event.preventDefault();
          event.stopPropagation();
        });
        keyEl.addEventListener('click', (event) => event.stopPropagation());
        rowDiv.appendChild(keyEl);
        rowRefs.push({ def, element: keyEl, pageId: page.id, row: rowIndex, col: colIndex });
      }
      pageDiv.appendChild(rowDiv);
      refs.push(rowRefs);
    }
    pageElements[page.id] = pageDiv;
    pageKeys[page.id] = refs;
    container.appendChild(pageDiv);
  }

  function syncPages(): void {
    for (const page of layout.pages) {
      pageElements[page.id].style.display = page.id === activePageId ? '' : 'none';
    }
  }

  function syncShiftLabels(): void {
    for (const page of layout.pages) {
      for (const row of pageKeys[page.id]) {
        for (const ref of row) {
          renderKeyLabel(ref.element, ref.def, shifted);
        }
      }
    }
    container.classList.toggle('hsk-shifted', shifted);
  }

  syncPages();

  return {
    get shifted(): boolean {
      return shifted;
    },
    get activePageId(): string {
      return activePageId;
    },
    setShiftState(value: boolean): void {
      if (shifted === value) {
        return;
      }
      shifted = value;
      syncShiftLabels();
    },
    setActivePage(pageId: string): void {
      if (pageElements[pageId] === undefined || activePageId === pageId) {
        return;
      }
      activePageId = pageId;
      syncPages();
    },
    activePageKeys(): EmulatedKeyRef[][] {
      return pageKeys[activePageId] ?? [];
    },
    destroy(): void {
      container.remove();
    },
  };
}

function renderKeyLabel(element: HTMLElement, def: EmulatedKeyDef, shifted: boolean): void {
  if (def.action === 'char') {
    element.textContent = resolveEmulatedKeyChar(def, shifted);
    return;
  }
  element.textContent = def.label ?? '';
}
