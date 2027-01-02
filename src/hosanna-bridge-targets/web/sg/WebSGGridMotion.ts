/*!
 * Timing and hold model informed by ArrayGrid.ts and RowList.ts in
 * src/extensions/scenegraph/nodes and the grid and list motion probes at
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

import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';

export interface GridFrame {
  row: number;
  column: number;
  first: number;
  left: number;
  ring: I2DRectangle;
}

// Keep continuous coordinates while traversing a wrap. Only the field
// readings and item lookup use the canonical index.
export function wrapIndex(value: number, length: number) {
  return value < 0 ? ((value % length) + length) % length : value % length;
}

export function weight(index: number, position: number, count: number) {
  if (!count) return 0;
  const distance = Math.abs(index - position);
  return Math.max(0, 1 - Math.min(distance, count - distance));
}

function interpolate(start: number, end: number, fraction: number) {
  return start + (end - start) * fraction;
}

type Pace = 'step' | 'repeat' | 'release' | { rise: number; fall: number };
export const gridStepMs = 1000 / 3;

// First repeat starts after a pause. Keep a single keydown clock across
// frames, independent of OS keyboard autorepeat and browser paint frequency.
export class GridHold {
  next: number;
  blocked: boolean;
  private first = true;
  private readonly cruiseMs: number;

  constructor(
    readonly key: string,
    readonly list: boolean,
    private remaining: number,
    private readonly fixedTitles = false
  ) {
    // A RowList announces the first landing during the hold only
    // when it can repeat. At an edge it waits for key-up.
    this.blocked = remaining === 0;
    const pause = list ? (fixedTitles ? 375 : 400) : Number.isFinite(remaining) ? 510 : 530;
    this.next = performance.now() + pause;
    // The Ultra traverses the remaining N cells in N / 3 seconds.
    // Acceleration and braking each take half a step at half speed
    // on average. The intervening cells share one constant velocity.
    this.cruiseMs = gridStepMs * (1 - 0.5 / Math.max(1, remaining));
  }

  advance(divider: number) {
    const start = this.next;
    this.remaining--;
    this.blocked = this.remaining === 0;
    let duration: number;
    let pace: Pace;
    if (this.list || !Number.isFinite(this.remaining)) {
      // The HD list probe crosses the wrap divider in about 280 ms,
      // compared with about 200 ms between ordinary positions.
      // A fixed LabelList on the Ultra reaches the second row at
      // ~575 ms, then takes ~175 ms per row and ~270 ms at the divider.
      if (this.fixedTitles) duration = (this.first ? 200 : 175) + 95 * divider;
      else duration = this.list ? 205 + 75 * divider : this.first ? 345 : 315;
      pace = this.blocked ? 'step' : this.first ? { rise: 0.3, fall: 0 } : 'repeat';
    } else {
      const rise = this.first ? gridStepMs / 2 : 0;
      const fall = this.blocked ? gridStepMs / 2 : 0;
      duration = this.cruiseMs + (rise + fall) / 2;
      pace = { rise: rise / duration, fall: fall / duration };
    }
    this.next += duration;
    this.first = false;
    return { start, duration, pace } as const;
  }
}

export function gridProgress(time: number, duration: number, pace: Pace) {
  if (!duration || time >= duration) return 1;
  const t = Math.max(0, time / duration);
  if (pace === 'repeat') return t;
  if (typeof pace === 'object') {
    const { rise, fall } = pace;
    const distance = 1 - (rise + fall) / 2;
    if (t < rise) return t ** 2 / (2 * rise * distance);
    if (t > 1 - fall) return 1 - (1 - t) ** 2 / (2 * fall * distance);
    return (t - rise / 2) / distance;
  }
  return 1 - (1 - t) ** (pace === 'release' ? 2 : 3);
}

// One transaction can change both axes. They finish independently, e.g.
// animateToItem moves two rows while the single column is already at rest.
export class WebSGGridMotion {
  readonly rowMs: number;
  readonly columnMs: number;
  readonly vertical: boolean;
  readonly horizontal: boolean;
  landed = false;
  regained = false;

  constructor(
    readonly from: GridFrame,
    readonly to: GridFrame,
    readonly start: number,
    rowMs: number,
    columnMs: number,
    readonly pace: Pace,
    private previous?: WebSGGridMotion
  ) {
    this.rowMs = Math.round(Math.abs(to.row - from.row) * rowMs);
    this.columnMs = Math.round(Math.abs(to.column - from.column) * columnMs);
    this.vertical = this.rowMs > 0;
    this.horizontal = this.columnMs > 0;
  }

  // A second tap can take over the ease-out near 97–98% of the
  // outgoing distance. Never stop or pulse focus at the shared boundary.
  nextStep(now: number) {
    return Math.max(now, this.start + 0.72 * Math.max(this.rowMs, this.columnMs));
  }

  sample(time: number): GridFrame | undefined {
    // A paint timestamp can precede the key that requested it. Publishing
    // the starting column would look like a landing before any movement.
    if (time <= this.start) return this.previous?.sample(time);
    this.previous = undefined;
    const elapsed = time - this.start;
    const y = gridProgress(elapsed, this.rowMs, this.pace);
    const x = this.horizontal ? gridProgress(elapsed, this.columnMs, this.pace) : y;
    const { from, to } = this;
    this.landed = x === 1 && y === 1;
    return {
      row: interpolate(from.row, to.row, y),
      column: interpolate(from.column, to.column, x),
      first: interpolate(from.first, to.first, y),
      left: interpolate(from.left, to.left, x),
      ring: {
        x: interpolate(from.ring.x, to.ring.x, x),
        y: interpolate(from.ring.y, to.ring.y, y),
        width: interpolate(from.ring.width, to.ring.width, x),
        height: interpolate(from.ring.height, to.ring.height, y),
      },
    };
  }
}
