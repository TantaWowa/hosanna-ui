/*!
 * Character pages adapted from Keyboard.ts, in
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

export type EntryKind = 'keyboard' | 'minikeyboard' | 'pinpad';
export type Page = 'letters' | 'symbols' | 'accents';

// In HD each control loses precisely one 48px strip when its display is
// hidden. The focus tile is wider than a key and moves on a separate grid.
export function entrySize(kind: EntryKind, fhd: boolean) {
  if (kind === 'pinpad') return fhd ? [408, 450] : [272, 300];
  if (kind === 'keyboard') return fhd ? [1416, 452] : [942, 302];
  return fhd ? [584, 704] : [390, 470];
}

export const entryPages = {
  letters: ['abcdefghijklmnopqrstuvwxyz-_123456789@.0', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-_123456789@.0'],
  symbols: ['!?*#$%^&,:;`\'"(){}[]~¡¿<>|\\/´ˆ˜¨¯¸=+×÷±‰', '•·¢£¥€§®©™«»‹›†‡ƒ¶¹²³º°ª…¼½¾“”„‘’‚–—'],
  accents: ['àáâãäåæèéêëìíîïòóôõöøœùúûüçñýÿšžðþß', 'ÀÁÂÃÄÅÆÈÉÊËÌÍÎÏÒÓÔÕÖØŒÙÚÛÜÇÑÝŸŠŽÐÞ'],
};

export interface EntryKey {
  name: string;
  left: number;
  width: number;
  focusLeft: number;
  focusWidth: number;
}

export function entryRows(kind: EntryKind, page: Page, upper: boolean) {
  // A module-level key binding shadows the original onKeyEvent argument in the debugger.
  function key(name: string, left: number, width: number, focusLeft: number, focusWidth: number): EntryKey {
    return { name, left, width, focusLeft, focusWidth };
  }

  if (kind === 'pinpad') {
    return [[...'123'], [...'456'], [...'789'], ['clear', '0', 'backspace']].map(row =>
      row.map((name, i) => key(name, 15 + i * 80.5, 80.5, 5 + i * 80, 102))
    );
  }
  if (kind === 'minikeyboard') {
    const rows = ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yz1234', '567890'].map(row =>
      [...row].map((name, i) => key(name, 12 + i * 61, 61, 4 + i * 60, 80))
    );
    rows.push(['clear', 'space', 'backspace'].map((name, i) => key(name, 12 + i * 122, 122, 4 + i * 120, 140)));
    return rows;
  }
  const chars = entryPages[page][upper ? 1 : 0].padEnd(40);
  return ['caps', 'letters', 'symbols', 'accents'].map((right, row) => [
    ...(row === 3
      ? [key('cursor-left', 13, 61, 4, 82), key('cursor-right', 74, 61, 64, 82)]
      : [key(['shift', 'space', 'backspace'][row], 13, 122, 4, 144)]),
    ...Array.from({ length: 7 }, (_, i) => key(chars[7 * row + i], 156 + i * 60.6, 60.6, 144 + i * 61, 82)),
    ...Array.from({ length: 3 }, (_, i) => key(chars[28 + 3 * row + i], 603 + i * 61, 61, 591 + i * 61, 82)),
    key(right, 806, 120, 793, 144),
  ]);
}
