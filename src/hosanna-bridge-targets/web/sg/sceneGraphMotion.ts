/*!
 * Easing and array interpolation adapted from SGTransition.ts, SGUtil.ts,
 * nodes/Interpolator.ts and nodes/FloatArrayFieldInterpolator.ts under src/extensions/scenegraph in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158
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

// PanelSet slides settle more quickly than list focus at the same duration.
export function panelSlide(progress: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, progress)), 5);
}

export function listFocus(progress: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, progress)), 3);
}

export function inOutExpo(progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const distance = 0.5 * 2 ** (-20 * Math.abs(progress - 0.5));
  return progress < 0.5 ? distance : 1 - distance;
}

// A keyed field can be driven by a clock or a direct fraction write.
// Resolve a late frame against the active interval and clamp outside it.
export function fieldTrack<T, R>(keys: number[], values: T[], blend: (a: T, b: T, t: number) => R) {
  if (keys.length < 2 || keys.length !== values.length || keys.some((key, i) => i && key <= keys[i - 1]))
    throw Error('Invalid animation keys');
  return (fraction: number) => {
    let end = 1;
    while (end < keys.length - 1 && fraction > keys[end]) end++;
    const start = end - 1;
    const t = Math.max(0, Math.min(1, (fraction - keys[start]) / (keys[end] - keys[start])));
    return blend(values[start], values[end], t);
  };
}

export function inOutQuad(progress: number): number {
  return progress < 0.5 ? 2 * progress * progress : 1 - 2 * (1 - progress) ** 2;
}

// Preserve key/value pairing for descending tracks. Validate once on a
// field change and allocate just the resulting array on each frame.
export function floatArrayTrack(keys: number[], values: number[][]) {
  if (!values.length || values.some(row => !Array.isArray(row) || !row.length || !row.every(Number.isFinite)))
    return undefined;
  if (values.length === 1) return () => values[0].slice();
  if (!keys.length && values.length === 2) keys = [0, 1];
  if (keys.length !== values.length) return undefined;
  if (keys[0] > keys[keys.length - 1]) {
    keys = keys.slice().reverse();
    values = values.slice().reverse();
  }
  if (keys.some((key, i) => !Number.isFinite(key) || (i && key <= keys[i - 1]))) return undefined;
  return fieldTrack(keys, values, (start, end, t) => {
    if (start.length !== end.length) return undefined;
    return start.map((value, i) => Math.fround(value + (end[i] - value) * t));
  });
}
