/*!
 * Sizing, focus and mode logic adapted from kdf/KeyDefinition.ts,
 * DynamicKeyGrid.ts and DynamicKeyboardBase.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { entryPages } from './entryLayout';

export type DynamicKind = 'dynamickeyboard' | 'dynamicminikeyboard' | 'dynamicpinpad' | 'dynamiccustomkeyboard';

interface Definition {
  keyboardWidthHD?: number;
  keyboardWidthFHD?: number;
  keyboardHeightHD?: number;
  keyboardHeightFHD?: number;
  sections: Section[];
}
interface Section {
  sectionWidthHD?: number;
  sectionWidthFHD?: number;
  grids: { modes?: string | string[]; gridHeightHD?: number; gridHeightFHD?: number; rows: Row[] }[];
}
interface Row {
  rowHeightHD?: number;
  rowHeightFHD?: number;
  keys?: Key[];
}
interface Key {
  keyWidthHD?: number;
  keyWidthFHD?: number;
  label?: string;
  icon?: string;
  strOut?: string;
  disabled?: number;
}

export interface KeyCell {
  section: number;
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  out: string;
  disabled: boolean;
}

export const keyboardUris: Record<DynamicKind, string> = {
  dynamickeyboard: '/RokuOS/Keyboards/KeyboardKDF.json',
  dynamicminikeyboard: '/RokuOS/Keyboards/MiniKeyboardKDF.json',
  dynamicpinpad: '/RokuOS/Keyboards/PinPadKDF.json',
  dynamiccustomkeyboard: '',
};

const chars = (labels: string): Row => ({ keys: Array.from(labels, label => (label === ' ' ? {} : { label })) });
const actions = (...values: string[]): Row => ({ keys: values.map(strOut => ({ strOut })) });

// The Ultra's stock boards have different pitches and gaps from the
// older Keyboard/MiniKeyboard/PinPad. Only the character pages are shared.
function stock(uri: string, mode: string): Definition | undefined {
  const section = (rows: Row[], width?: number): Section => ({
    sectionWidthHD: width,
    sectionWidthFHD: width && width * 1.5,
    grids: [{ rows }],
  });
  if (uri === keyboardUris.dynamicpinpad)
    return {
      keyboardWidthHD: 324,
      keyboardHeightHD: 200,
      keyboardWidthFHD: 495,
      keyboardHeightFHD: 300,
      sections: [section([chars('123'), chars('456'), chars('789'), actions('clear', '0', 'backspace')])],
    };
  if (uri === keyboardUris.dynamicminikeyboard)
    return {
      keyboardWidthHD: 384,
      keyboardHeightHD: 420,
      keyboardWidthFHD: 576,
      keyboardHeightFHD: 630,
      sections: [
        section([
          ...['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yz1234', '567890'].map(chars),
          actions('clear', 'space', 'backspace'),
        ]),
      ],
    };
  if (uri !== keyboardUris.dynamickeyboard) return;
  const page = mode.startsWith('Symbols') ? 'symbols' : mode.startsWith('Accents') ? 'accents' : 'letters';
  const letters = entryPages[page][mode.endsWith('Lower') ? 0 : 1].padEnd(40);
  const rows = (from: number, count: number) =>
    Array.from({ length: 4 }, (_, row) => chars(letters.slice(from + row * count, from + (row + 1) * count)));
  return {
    keyboardWidthHD: 912,
    keyboardHeightHD: 224,
    keyboardWidthFHD: 1368,
    keyboardHeightFHD: 336,
    sections: [
      section([actions('shift'), actions('space'), actions('backspace'), actions('left', 'right')], 120),
      section(rows(0, 7), 420),
      section(rows(28, 3), 180),
      section([actions('capslock'), actions('abc123'), actions('symbols'), actions('accents')], 120),
    ],
  };
}

function spans(total: number, sizes: (number | undefined)[], distributeGap = false) {
  let rest = total;
  let missing = 0;
  for (const size of sizes) {
    if (size === undefined) missing++;
    else rest -= size;
  }
  const auto = missing ? Math.max(0, Math.floor(rest / missing)) : 0;
  const gap = distributeGap && !missing && sizes.length > 1 ? Math.max(0, rest / (sizes.length - 1)) : 0;
  let start = 0;
  return sizes.map(size => {
    const span = size ?? auto;
    const result = { start, span };
    start += span + gap;
    return result;
  });
}

export function readKeyDefinition(source: string): Definition | undefined {
  try {
    const data: Definition = JSON.parse(source);
    if (!Array.isArray(data?.sections)) return;
    for (const section of data.sections) {
      if (!Array.isArray(section?.grids)) return;
      for (const grid of section.grids) {
        if (!Array.isArray(grid?.rows)) return;
        for (const row of grid.rows) {
          if (!row || (row.keys !== undefined && !Array.isArray(row.keys))) return;
        }
      }
    }
    return data;
  } catch {
    return;
  }
}

export function keyLayout(uri: string, mode: string, fhd: boolean, custom?: Definition) {
  const definition = custom ?? stock(uri, mode);
  const cells: KeyCell[] = [];
  const size = (hd?: number, full?: number) => {
    const value = fhd ? full : hd;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  const width = size(definition?.keyboardWidthHD, definition?.keyboardWidthFHD) ?? 0;
  const height = size(definition?.keyboardHeightHD, definition?.keyboardHeightFHD) ?? 0;
  if (!definition || !width || !height) return { width: 0, height: 0, cells };
  const sections = definition.sections;
  const horizontal = spans(
    width,
    sections.map(s => size(s.sectionWidthHD, s.sectionWidthFHD)),
    true
  );
  for (const [section, { grids }] of sections.entries()) {
    const grid =
      grids.find(g => (Array.isArray(g.modes) ? g.modes.includes(mode) : g.modes === mode)) ??
      grids.find(g => !g.modes) ??
      (grids.length === 1 ? grids[0] : undefined);
    if (!grid) continue;
    const vertical = spans(
      size(grid.gridHeightHD, grid.gridHeightFHD) ?? height,
      grid.rows.map(r => size(r.rowHeightHD, r.rowHeightFHD))
    );
    for (const [row, { keys }] of grid.rows.entries()) {
      if (!keys) continue;
      // Unused row space stays at the far edge. It is not a section gap.
      const slots = spans(
        horizontal[section].span,
        keys.map(k => size(k?.keyWidthHD, k?.keyWidthFHD))
      );
      for (const [column, key] of keys.entries()) {
        const label = typeof key?.label === 'string' ? key.label : '';
        const out = typeof key?.strOut === 'string' ? key.strOut : label;
        const { start, span: w } = slots[column];
        const x = horizontal[section].start + start;
        cells.push({
          section,
          row,
          column,
          x,
          y: vertical[row].start,
          width: w,
          height: vertical[row].span,
          label,
          out,
          disabled: !out || !!key?.disabled || !w || !vertical[row].span,
        });
      }
    }
  }
  return { width, height, cells };
}

// Prefer aligned rows when crossing sections. If the adjacent section is
// shorter, its closest key is still reachable. Wrap only at a real boundary.
export function neighbor(cells: Iterable<KeyCell>, disabled: Set<string>, from: KeyCell, key: string, wrap = false) {
  const horizontal = key === 'left' || key === 'right';
  const sign = key === 'left' || key === 'up' ? -1 : 1;
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  let best: KeyCell | undefined;
  let aligned = false;
  let distance = Infinity;
  for (const cell of cells) {
    if (cell === from || cell.disabled || disabled.has(cell.out)) continue;
    if (horizontal && from.section === cell.section && from.row !== cell.row) continue;
    const sameRow = !horizontal || (y >= cell.y && y < cell.y + cell.height);
    if (!sameRow && aligned) continue;
    const dx = cell.x + cell.width / 2 - x;
    const dy = cell.y + cell.height / 2 - y;
    const along = sign * (horizontal ? dx : dy);
    if (!wrap && along <= 1) continue;
    const score = along + 4 * Math.abs(horizontal ? dy : dx);
    if ((sameRow && !aligned) || score < distance) {
      aligned = sameRow;
      distance = score;
      best = cell;
    }
  }
  return best;
}

// Shift under caps lock rewrites the same mode twice. Observers see both
// writes. A subsequent explicit mode change cancels the one-key restoration.
export class KeyMode {
  private armed?: string;

  select(mode: string, key: string) {
    const upper = mode.endsWith('Upper');
    const shifted = mode.endsWith('Shift');
    const restore = this.armed === mode || shifted;
    this.armed = undefined;
    const page = mode.replace(/(Lower|Upper|Shift)$/, '');
    const suffix = upper ? 'Upper' : 'Lower';
    if (key === 'shift') {
      if (upper && !restore) this.armed = mode;
      return { next: page + (restore || upper ? suffix : 'Shift') };
    }
    if (key === 'capslock') return { next: page + (upper ? 'Lower' : 'Upper') };
    if (key === 'symbols' || key === 'accents' || key === 'abc123') {
      const next = key === 'symbols' ? 'Symbols' : key === 'accents' ? 'Accents' : 'ABC123';
      return { next: next + suffix };
    }
    return { restore: restore ? suffix : undefined };
  }
}
