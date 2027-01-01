/*!
 * Grid layout informed by the ArrayGrid.ts, RowList.ts and PosterGrid.ts nodes in
 * src/extensions/scenegraph/nodes and the grid-rect device probes at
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
import { getWebDesignHeightFromGlobalAa, getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';
import type { CollectionRow, WebSGCollection } from './WebSGCollection';

export type Pair = [number, number];

export function perRow<T>(values: T[], row: number, fallback: T): T {
  return values[Math.min(row, values.length - 1)] ?? fallback;
}

// Uniform rows don't need a table of starts for every content item.
// A variable-width row has one additional entry for its trailing gap.
class Columns {
  private starts?: number[];

  constructor(
    readonly count: number,
    readonly width: number,
    readonly gap: number,
    readonly inset: number,
    readonly widths?: number[],
    readonly gaps?: number[]
  ) {
    if (widths?.length || gaps?.length) {
      this.starts = [0];
      for (let c = 0; c < count; c++) {
        this.starts.push(this.starts[c] + this.size(c) + (gaps?.[c] ?? gap));
      }
    }
  }

  size(column: number) {
    return this.widths?.[column] || this.width;
  }

  start(column: number) {
    return this.starts?.[column] ?? (this.width + this.gap) * column;
  }

  end(column: number) {
    return this.start(column) + this.size(column);
  }

  // Only traverse the cells that intersect the viewport. A fixed, wrapped
  // row can show its last item clipped to the left of its first one.
  *visible(first: number, width: number, wrap: boolean, scroll = this.start(first)) {
    const span = this.start(this.count);
    if (wrap && span > 0) scroll = ((scroll % span) + span) % span;
    const origin = scroll - this.inset;
    const start = wrap && origin < 0 ? this.at(origin + span) - this.count : this.at(origin);
    for (let offset = 0; offset < this.count; offset++) {
      const i = start + offset;
      const column = (i + this.count) % this.count;
      const x = this.start(column) + Math.floor(i / this.count) * span - origin;
      if (width > 0 && x >= width) break;
      if (width <= 0 || x + this.size(column) > 0) yield { column, x };
      if (!wrap && column === this.count - 1) break;
    }
  }

  at(x: number) {
    if (!this.count) return -1;
    if (!this.starts) return Math.max(0, Math.min(this.count - 1, Math.floor(x / Math.max(1, this.width + this.gap))));
    let low = 0;
    let high = this.count;
    while (low + 1 < high) {
      const mid = Math.floor((high + low) / 2);
      if (this.starts[mid] <= x) low = mid;
      else high = mid;
    }
    return low;
  }
}

// The OS 16 grid-rect measurements distinguish three things: the layout
// slot, the grid's reported extent, and the cells actually painted. Keep
// queries arithmetic, even when the item component hasn't been created.
export class WebSGGridLayout {
  readonly fhd = getWebDesignHeightFromGlobalAa() === 1080;
  readonly labelHeight = this.fhd ? 36 : 24;
  readonly tops = [0];
  readonly tracks: Columns[];
  readonly rowOffsets: Pair[];
  private heights: number[] = [];
  private itemHeights: number[] = [];
  readonly maxRows: number;
  readonly width: number;
  readonly height: number;
  readonly zoom: boolean;

  constructor(
    readonly grid: WebSGCollection,
    readonly rows: CollectionRow[]
  ) {
    const [width, height] = grid.size;
    const [dx, dy] = grid.itemSpacing;
    this.zoom = grid.kind === 'zoomrowlist';
    this.maxRows = Math.max(0, Math.min(grid.numRows, rows.length));
    const widths = grid.kind === 'postergrid' ? undefined : grid.columnWidths;
    const flat = new Columns(grid.numColumns, width, dx, 0, widths, grid.columnSpacings);
    // SG array fields are copied on read. Take one snapshot per layout,
    // never one copy per row or per remote event.
    const {
      rowHeight,
      rowHeights,
      rowSpacings,
      rowItemHeight,
      rowItemSize,
      rowItemAspectRatio,
      spacingAfterRowItem,
      rowItemSpacing,
      focusXOffset,
    } = grid;
    this.rowOffsets = grid.rowLabelOffset;
    this.tracks = rows.map((row, r) => {
      const h = this.zoom ? perRow(rowHeight, r, 0) : (rowHeights[r] ?? height);
      const gapY = this.zoom ? grid.spacingAfterRow : (rowSpacings[r] ?? dy);
      this.heights.push(h);
      this.tops.push(this.tops[r] + h + gapY);
      if (!grid.isRowList) {
        this.itemHeights.push(h);
        return flat;
      }
      const size = perRow<Pair>(rowItemSize, r, [width, height]);
      const itemHeight = this.zoom ? perRow(rowItemHeight, r, h) : size[1];
      this.itemHeights.push(itemHeight);
      const itemWidth = this.zoom ? itemHeight * perRow(rowItemAspectRatio, r, 1) : size[0];
      const gap = this.zoom ? perRow(spacingAfterRowItem, r, 0) : perRow<Pair>(rowItemSpacing, r, [0, 0])[0];
      return new Columns(row.cells.length, itemWidth, gap, perRow(focusXOffset, r, 0), row.widths);
    });
    this.width = grid.isRowList
      ? this.zoom
        ? grid.rowWidth
        : width
      : grid.numColumns > 1
        ? flat.start(grid.numColumns)
        : flat.size(0);
    this.height = this.tops[this.maxRows];
  }

  rowHeight(r: number) {
    return this.heights[r];
  }

  itemHeight(r: number) {
    return this.itemHeights[r];
  }

  heading(r: number) {
    const row = this.rows[r];
    if (!row?.label && !row?.counter) return 0;
    return this.labelHeight + perRow<Pair>(this.rowOffsets, r, [0, 0])[1];
  }

  extent(): I2DRectangle {
    const { kind, numRows, numColumns } = this.grid;
    if (this.zoom)
      return { x: 0, y: 0, width: getWebDesignWidthFromGlobalAa(), height: getWebDesignHeightFromGlobalAa() };
    const scale = this.fhd ? 1.5 : 1;
    if (this.grid.isList) {
      const wrap = this.grid.vertFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap';
      return {
        x: -24 * scale,
        y: -6 * scale,
        width: this.width + 48 * scale,
        height: this.height + 12 * scale + (wrap ? this.grid.wrapDividerHeight : 0),
      };
    }
    const outset = kind === 'postergrid' ? 14 * scale : 22;
    const strip = numRows === 1 && numColumns > 1;
    const bottom = this.grid.isRowList || strip ? 0 : 36 * scale;
    return { x: -outset, y: -outset, width: this.width + 2 * outset, height: this.height + 2 * outset + bottom };
  }

  fits(r: number) {
    const track = this.tracks[r];
    return !this.zoom && track.inset + track.end(track.count - 1) <= this.width;
  }

  firstColumn(r: number, column: number, previous: number) {
    if (!this.grid.isRowList || column < 0) return 0;
    const style = this.grid.rowFocusAnimationStyle.toLowerCase();
    if (style === 'fixedfocuswrap' && this.fits(r)) return 0;
    if (style.startsWith('fixed')) return column;
    const track = this.tracks[r];
    const edge = track.end(column) + track.inset - this.width;
    let first = Math.min(column, previous);
    if (track.start(first) < edge) {
      first = track.at(edge);
      if (first < column && track.start(first) < edge) first++;
    }
    return first;
  }

  cell(r: number, c: number, first: number, y: number): I2DRectangle {
    const track = this.tracks[r];
    // A departing item can still ask for its frame in its blur callback.
    if (!track || c < 0 || c >= this.rows[r].cells.length) return { x: 0, y, width: 0, height: 0 };
    return {
      x: track.inset + track.start(c) - track.start(first),
      y,
      width: track.size(c),
      height: this.itemHeight(r),
    };
  }
}
