/*!
 * Zoom rules informed by ZoomRowList.ts in
 * src/extensions/scenegraph/nodes and the zoomrowlist device probes at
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

import { getWebDesignHeightFromGlobalAa, getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGGroup } from '../sg/WebSGGroup';
import { perRow } from '../sg/WebSGGridLayout';
import { wrapIndex, weight } from '../sg/WebSGGridMotion';

type Item = { getchildcount(): number };
interface Rows {
  getchildcount(): number;
  getchild(index: number): Item;
}

interface Fields {
  content?: Rows;
  rowheight: number[];
  rowzoomheight: number[];
  rowwidth: number;
  rowitemheight: number[];
  rowitemzoomheight: number[];
  rowitemyoffset: number[];
  rowitemzoomyoffset: number[];
  rowitemaspectratio: number[];
  showrowtitle: boolean[];
  showrowcounter: boolean[];
  rowtitlefont: { size: number };
  rowcounterfont: { size: number };
  spacingafterrow: number;
  spacingafterrowitem: number[];
  remainzoomedabovefocus: string;
  fadeoutabovefocus: string;
  currfocusrow: number;
  scrollingstatus: boolean;
  wrap: boolean;
  wrapdividerheight: number;
  drawfocusfeedback: boolean;
  itemclippingrect: { x: number; y: number; width: number; height: number };
  itemsperms: number;
  rowfocused: number;
  rowunfocused: number;
  rowselected: number;
  rowitemfocused: number[];
  rowitemselected: number[];
}

interface Frame {
  y: number;
  height: number;
  itemY: number;
  itemWidth: number;
  itemHeight: number;
  pitch: number;
  zoom: number;
  focus: number;
  opacity: number;
  column: number;
  width: number;
  selected: boolean;
  parked: boolean;
  baseHeight: number;
}

interface Renderer {
  paint(frame: Frame): void;
  dispose(): void;
}

// The system face uses two extra pixels on the smaller named sizes and
// one on large/custom sizes (Ultra OS 16.0.4 and Express OS 16.1.4).
function lineHeight(size: number, scale: number) {
  return size + ([16, 18, 22, 24].includes(size / scale) ? 2 : 1);
}

export class WebSGZoomRowList extends WebSGGroup {
  private readonly layoutScale = getWebDesignWidthFromGlobalAa() / 1280;
  private readonly viewport = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly divider = document.createElement('div');
  private readonly live = new Map<number, Renderer>();
  private fields!: Fields;
  private output!: Fields;
  private create!: (item: Item, row: number, parent: HTMLElement) => Renderer;
  private current = 0;
  private columns: number[] = [];
  private count = 0;
  private request?: number;
  private destination?: number;
  private revision = 0;
  private changingRow = false;

  constructor() {
    super();
    this.focusable = false;
    this.viewport.style.position = 'absolute';
    this.ring.className = 'hs-zoom-ring';
    this.divider.className = 'hs-zoom-divider';
    this.viewport.append(this.divider);
  }

  bind(fields: Fields, output: Fields, create: WebSGZoomRowList['create']) {
    this.fields = fields;
    this.output = output;
    this.create = create;
    this.div?.append(this.viewport, this.ring);
    this.ring.hidden = true;
  }

  override unmount() {
    this.cancel();
    this.clear();
    super.unmount();
  }

  rebuildRows() {
    this.clear();
    this.paint();
  }

  private clear() {
    for (const row of this.live.values()) row.dispose();
    this.live.clear();
  }

  private get widthLimit() {
    return this.fields.rowwidth || this.layoutScale * 1024;
  }

  private get spacing() {
    return this.fields.spacingafterrow || 28 * this.layoutScale;
  }

  private get clip() {
    const clip = this.fields.itemclippingrect;
    return clip.width > 0 && clip.height > 0 ? clip : this.localBoundingRect();
  }

  private frame(index: number, zoom: number) {
    const f = this.fields;
    const s = this.layoutScale;
    const title = perRow(f.showrowtitle, index, true) ? lineHeight(f.rowtitlefont.size, s) : 0;
    const counter = perRow(f.showrowcounter, index, true) ? lineHeight(f.rowcounterfont.size, s) : 0;
    const band = Math.max(title, counter);
    const base = Math.max(1, perRow(f.rowitemheight, index, 136 * s));
    const full = Math.max(1, perRow(f.rowitemzoomheight, index, 214 * s));
    const normal = perRow(f.rowheight, index, 0) || base + (band ? band + 6 * s : 0);
    const expanded = perRow(f.rowzoomheight, index, 0) || full + (band ? band + 14 * s : 0);
    const offset = perRow(f.rowitemyoffset, index, normal - base);
    const zoomOffset = perRow(f.rowitemzoomyoffset, index, expanded - full);
    const itemHeight = base + (full - base) * zoom;
    const itemWidth = itemHeight * perRow(f.rowitemaspectratio, index, 16 / 9);
    const pitch = itemWidth + (perRow(f.spacingafterrowitem, index, 14 * s) * itemHeight) / base;
    return {
      height: normal + (expanded - normal) * zoom,
      itemY: offset + (zoomOffset - offset) * zoom,
      itemWidth,
      itemHeight,
      baseHeight: base,
      pitch,
      zoom,
      width: this.widthLimit,
      column: this.columns[index] ?? 0,
    };
  }

  override localBoundingRect() {
    return { x: 0, y: 0, width: getWebDesignWidthFromGlobalAa(), height: getWebDesignHeightFromGlobalAa() };
  }

  private applies(mode: string) {
    return mode === 'always' || (mode !== 'never' && this.clip.y === 0);
  }

  // Roku tests total content height against the design surface, before
  // translation and item clipping. Stop as soon as the rows no longer fit.
  private fits(expandFocus: boolean) {
    const limit = getWebDesignHeightFromGlobalAa();
    let height = 0;
    for (let i = 0; i < this.count; i++) {
      height += this.frame(i, expandFocus && i === this.current ? 1 : 0).height;
      if (height > limit) return false;
      height += this.spacing;
    }
    return true;
  }

  // itemN is the row's expanded slot even when N is not focused. The
  // itemN_M and focusItem queries use different horizontal origins.
  override subBoundingRect(part: string) {
    const focus = part.toLowerCase() === 'focusitem';
    const match = /^item(\d+)(?:_(\d+))?$/i.exec(part);
    const row = focus ? this.current : Number(match?.[1]);
    if (!(row >= 0 && row < this.count)) return { x: 0, y: 0, width: 0, height: 0 };
    const frame = this.frame(row, 1);
    let y = 0;
    // The slot sequence wraps even when navigation does not.
    const pitchZoom = this.applies(this.fields.remainzoomedabovefocus) && !this.fits(true) ? 1 : 0;
    const end = row < this.current ? row + this.count : row;
    for (let i = this.current; i < end; i++) y += this.frame(i % this.count, pitchZoom).height + this.spacing;
    if (!focus && !match?.[2]) return { x: 0, y, width: frame.width, height: frame.height };
    const column = focus ? frame.column : Number(match?.[2]) - frame.column;
    return { x: column * frame.pitch, y: y + frame.itemY, width: frame.itemWidth, height: frame.itemHeight };
  }

  override localSubBoundingRect(part: string) {
    const { width, height } = this.subBoundingRect(part);
    return { x: 0, y: 0, width, height };
  }

  private cancel() {
    if (this.request !== undefined) cancelAnimationFrame(this.request);
    this.request = this.destination = undefined;
    this.revision++;
  }

  private lastColumn(index: number) {
    return Math.max(0, (this.fields.content?.getchild(index)?.getchildcount() ?? 0) - 1);
  }

  private itemFocus(row = this.current) {
    if (this.isFocused) this.output.rowitemfocused = [row, this.columns[row] ?? 0];
  }

  override setFocus(on: boolean) {
    const before = this.isFocused;
    const result = super.setFocus(on);
    if (this.count && on && !before) this.itemFocus();
    this.paint();
    return result;
  }

  // During a structural edit, a nested jump sees no settled source row.
  // A position supplied by a rowFocused observer wins the item notification.
  private enterRow(index: number, edit: boolean) {
    this.current = index;
    this.columns[index] = Math.min(this.columns[index] ?? 0, this.lastColumn(index));
    this.output.currfocusrow = index;
    if (!edit || this.count > 1) {
      this.changingRow = edit;
      try {
        this.output.rowfocused = index;
      } finally {
        this.changingRow = false;
      }
    }
    this.itemFocus(this.destination ?? this.current);
  }

  // An insertion/removal follows the old top row while remembered columns
  // stay at absolute indices. An edit below it need not interrupt a scroll.
  rebind(change?: { operation: string; index1: number; index2: number }) {
    const count = this.fields.content?.getchildcount() ?? 0;
    const previous = this.count;
    const pending = this.destination;
    const top = Math.floor(this.fields.currfocusrow);
    this.clear();
    this.count = count;
    this.columns.length = count;
    this.focusable = count > 0;
    if (!change) {
      this.cancel();
      this.output.scrollingstatus = false;
      if (count) this.enterRow(Math.min(this.current, count - 1), false);
      else {
        this.current = 0;
        this.output.currfocusrow = -1;
        this.output.rowfocused = 0;
        this.itemFocus();
      }
    } else if (!count) {
      this.cancel();
      this.output.scrollingstatus = false;
    } else if (!previous) {
      this.output.currfocusrow = this.current = 0;
    } else if (change.index1 <= top && (change.operation === 'insert' || change.operation === 'remove')) {
      const removed = change.operation === 'remove' && change.index2 >= top;
      const next = removed ? 0 : top + count - previous;
      this.cancel();
      this.output.scrollingstatus = false;
      if (pending !== undefined) {
        this.output.rowunfocused = -1;
        this.enterRow(Math.min(pending, count - 1), true);
        this.cancel();
      } else if (count > 1 && this.current !== next) this.output.rowunfocused = this.fields.rowfocused;
      if (pending === undefined && this.current === next) this.itemFocus();
      else this.enterRow(next, true);
    } else if (pending !== undefined && pending >= count) {
      this.cancel();
      this.output.scrollingstatus = false;
      this.enterRow(count - 1, true);
    }
    if (this.isFocused || change) this.paint();
    else queueMicrotask(() => this.paint());
  }

  move(index: number, column?: number, animate = false, target = index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return;
    this.cancel();
    const generation = this.revision;
    const from = this.fields.currfocusrow;
    const changed = index !== this.current;
    if (changed) this.output.rowunfocused = this.changingRow ? -1 : this.current;
    if (generation !== this.revision) return;
    const land = () => {
      this.destination = undefined;
      this.current = index;
      this.output.currfocusrow = index;
      this.output.scrollingstatus = false;
      if (changed) this.output.rowfocused = index;
      if (generation !== this.revision) return;
      if (changed || column !== undefined) this.itemFocus();
      if (generation !== this.revision) return;
      if (column !== undefined && Number.isInteger(column)) {
        const clamped = Math.max(0, Math.min(column, this.lastColumn(index)));
        this.columns[index] = clamped;
        this.itemFocus();
      }
      this.paint();
    };
    if (!animate || !changed || !this.isFocused || from === target) return land();
    this.destination = index;
    this.output.scrollingstatus = true;
    const start = performance.now();
    // Long jumps on the Ultra settle in about two single-row intervals,
    // even when the destination is another ten rows away.
    const duration =
      Math.min(2, Math.abs(target - from)) / (this.fields.itemsperms > 0 ? this.fields.itemsperms : 0.003);
    const step = (now: number) => {
      this.request = undefined;
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return land();
      // Approximate the measured slow start and cubic deceleration.
      const remaining = (1 - t) ** 3 * (1 + 2 * t * (1 - t) ** 2);
      this.output.currfocusrow = wrapIndex(target + (from - target) * remaining, this.count);
      this.paint();
      if (generation === this.revision) this.request = requestAnimationFrame(step);
    };
    this.request = requestAnimationFrame(step);
  }

  handleKey(key: string) {
    if (!this.count) return false;
    const index = this.destination ?? this.current;
    if (key === 'up' || key === 'down') {
      const next = index + (key === 'up' ? -1 : 1);
      if ((next < 0 || next >= this.count) && !this.fields.wrap) return false;
      this.move(wrapIndex(next, this.count), undefined, true, next);
      return true;
    }
    const column = this.columns[index] ?? 0;
    if (key === 'OK') {
      this.output.rowselected = index;
      this.output.rowitemselected = [index, column];
      return true;
    }
    if (key !== 'left' && key !== 'right') return false;
    const last = this.lastColumn(index);
    const next = column + (key === 'left' ? -1 : 1);
    if (!last || ((next < 0 || next > last) && !this.fields.wrap)) return false;
    this.columns[index] = wrapIndex(next, last + 1);
    this.itemFocus();
    this.paint();
    return true;
  }

  paint() {
    const f = this.fields;
    if (!this.div || !f || !this.count) {
      this.ring.hidden = this.divider.hidden = true;
      return;
    }
    const clip = this.clip;
    const position = f.currfocusrow;
    const stationary = this.fits(true);
    const first = stationary ? 0 : Math.floor(position);
    const fraction = stationary ? 0 : position - first;
    const moving = this.destination !== undefined;
    const retain = !stationary && this.applies(f.remainzoomedabovefocus);
    const fade = !stationary && this.applies(f.fadeoutabovefocus);
    const edge = this.frame(first, moving && !retain ? 1 - fraction : 1);
    let y = -fraction * (edge.height + this.spacing);
    let ringY = 0;
    // A negative clip only reveals previous rows on a long list.
    const top = clip.y < 0 && this.fits(false) ? 0 : clip.y;
    const bottom = clip.y + clip.height;
    const cellLimit = f.itemclippingrect.height > 0 ? bottom : bottom - this.translation[1];
    const { style } = this.viewport;
    style.clip =
      'rect(' + top + 'px,' + (clip.x + clip.width) + 'px,' + (clip.y + clip.height) + 'px,' + clip.x + 'px)';
    this.divider.hidden = true;
    const painted = new Set<number>();
    const row = (i: number, top: number, zoom: number, focus: number) => {
      const frame = this.frame(i, zoom);
      let renderer = this.live.get(i);
      if (!renderer) {
        renderer = this.create(f.content!.getchild(i), i, this.viewport);
        this.live.set(i, renderer);
      }
      painted.add(i);
      if (stationary && i === this.current) ringY = top;
      renderer.paint({
        ...frame,
        y: top,
        focus,
        opacity: moving && i === first && fade ? focus : 1,
        parked: top >= cellLimit,
        selected: this.isFocused && !moving && i === this.current,
      });
      return frame.height;
    };
    // Rows receive decoration and size updates just beyond the visible
    // window. Rendering does not require a component for every item.
    for (let n = 0; n < this.count; n++) {
      const i = (first + n) % this.count;
      if (i === 0 && n) {
        if (!f.wrap) break;
        this.divider.hidden = false;
        this.divider.style.width = this.widthLimit + 'px';
        this.divider.style.top = y + (f.wrapdividerheight - this.spacing) / 2 + 'px';
        y += f.wrapdividerheight;
      }
      const focus = weight(i, position, this.count);
      const previous = f.wrap && n === this.count - 1 && f.remainzoomedabovefocus === 'always';
      const height = row(i, y, (n === 0 && retain) || previous ? 1 : focus, focus);
      if (y > bottom) break;
      y += height + this.spacing;
    }
    // A jump can expose previously unseen rows above focus. Beyond the
    // clip, update only rows that are still live from the previous frame.
    let above = -fraction * (edge.height + this.spacing);
    for (let i = first - 1; i >= 0; i--) {
      if (painted.has(i) || (above <= top && !this.live.has(i))) break;
      const zoom =
        retain &&
        (!f.wrap || f.remainzoomedabovefocus === 'always') &&
        this.frame(i, 0).height !== this.frame(i, 1).height
          ? 1
          : 0;
      above -= this.frame(i, zoom).height + this.spacing;
      if (above < -getWebDesignHeightFromGlobalAa()) break;
      row(i, above, zoom, 0);
    }
    for (const [i, renderer] of this.live) {
      if (painted.has(i)) continue;
      renderer.dispose();
      this.live.delete(i);
    }
    const ring = this.frame(this.current, 1);
    const outset = 8 * this.layoutScale;
    this.ring.hidden = !(this.isFocused && f.drawfocusfeedback);
    Object.assign(this.ring.style, {
      left: -outset + 'px',
      top: ringY + ring.itemY - outset + 'px',
      borderWidth: 5 * this.layoutScale + 'px',
      width: ring.itemWidth + 2 * outset + 'px',
      height: ring.itemHeight + 2 * outset + 'px',
    });
  }
}
