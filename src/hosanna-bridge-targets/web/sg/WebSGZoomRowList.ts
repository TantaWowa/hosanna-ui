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
import { WebSGGroup } from './WebSGGroup';
import { perRow, type Pair } from './WebSGGridLayout';
import { gridProgress, gridStepMs, wrapIndex, weight } from './WebSGGridMotion';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { getResolvableFont } from './WebSGFont';
import { WebSGZoomRow, type ZoomRowHost } from './WebSGZoomRow';
import type { WebSGContentNode } from './WebSGContentNode';
import type { ISGNNode } from '../../common/sg-api';

interface Slide {
  row: number;
  from: number;
  to: number;
  position: number;
  start: number;
  held?: string;
  repeat: boolean;
  entered?: boolean;
}

// The system face uses two extra pixels on the smaller named sizes and
// one on large/custom sizes (Ultra OS 16.0.4 and Express OS 16.1.4).
function lineHeight(size: number, scale: number) {
  return size + ([16, 18, 22, 24].includes(size / scale) ? 2 : 1);
}

export class WebSGZoomRowList extends WebSGGroup {
  private readonly layoutScale = getWebDesignWidthFromGlobalAa() / 1280;

  @sgField content?: WebSGContentNode;
  @sgField wrap = true;
  @sgField wrapDividerHeight = 36 * this.layoutScale;
  @sgField itemsPerMs = 0.003;
  @sgField drawFocusFeedback = true;
  @sgField showRowCounterForShortRows = false;
  @sgField fadeOutAboveFocus = 'focusisattop';
  @sgField remainZoomedAboveFocus = 'focusisattop';
  @sgField rowHeight: number[] = [];
  @sgField rowZoomHeight: number[] = [];
  @sgField rowItemHeight: number[] = [];
  @sgField rowItemZoomHeight: number[] = [];
  @sgField rowItemAspectRatio = [16 / 9];
  @sgField rowItemYOffset: number[] = [];
  @sgField rowItemZoomYOffset: number[] = [];
  @sgField spacingAfterRowItem: number[] = [];
  @sgField spacingAfterRow = 0;
  @sgField rowWidth = 0;
  @sgField rowTitleOffset: Pair[] = [];
  @sgField rowCounterOffset: Pair[] = [];
  @sgField rowDecorationComponentName: string[] = [];
  @sgField itemComponentName = '';
  @sgField showRowTitle: boolean[] = [];
  @sgField showRowCounter: boolean[] = [];
  @sgField itemClippingRect = { x: 0, y: 0, width: 0, height: 0 };
  @sgField rowTitleFont = getResolvableFont('font:SmallestSystemFont');
  @sgField rowCounterFont = getResolvableFont('font:SmallestSystemFont');
  @sgField currFocusRow = -1;
  @sgField rowFocused = -1;
  @sgField rowUnfocused = -1;
  @sgField rowSelected = -1;
  @sgField rowItemSelected: number[] = [];
  @sgField rowItemFocused: number[] = [];
  @sgField scrollingStatus = false;
  @sgField jumpToRow = -1;
  @sgField animateToRow = -1;
  @sgField jumpToRowItem: number[] = [];

  host?: ZoomRowHost;
  private readonly viewport = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly divider = document.createElement('div');
  private readonly live = new Map<number, WebSGZoomRow>();
  private slide?: Slide;
  private current = 0;
  private columns: number[] = [];
  private count = 0;
  private rowRequest?: number;
  private columnRequest?: number;
  private destination?: number;
  private revision = 0;
  private changingRow = false;

  constructor() {
    super();
    this.focusable = false;
    this.rowTitleFont.size = this.rowCounterFont.size = 18 * this.layoutScale;
    this.viewport.style.position = 'absolute';
    this.ring.className = 'hs-zoom-ring';
    this.ring.style.cssText =
      'position:absolute;box-sizing:border-box;border:solid #eee;border-radius:7px;pointer-events:none';
    this.ring.hidden = true;
    this.divider.className = 'hs-zoom-divider';
    this.divider.style.cssText = 'position:absolute;height:1px;background:#ffffff88';
    this.viewport.append(this.divider);
  }

  override get _subType() {
    return 'ZoomRowList';
  }

  override mount() {
    super.mount();
    if (this.div && this.ring.parentNode !== this.div) {
      this.div.append(this.viewport, this.ring);
      this.paint();
    }
  }

  protected override prepareRenderAfterFieldChange(key?: string) {
    if (!this.live) return; // Initial field values are installed before the viewport.
    if (key === 'content') this.rebind();
    else if (key === 'jumpToRowItem') this.move(this.jumpToRowItem[0], this.jumpToRowItem[1]);
    else if (key === 'jumpToRow') this.move(this.jumpToRow);
    else if (key === 'animateToRow') this.move(this.animateToRow, undefined, true);
    else if (key === 'rowDecorationComponentName' || key === 'itemComponentName') this.rebuildRows();
    else if (
      key &&
      ![
        'currFocusRow',
        'rowFocused',
        'rowUnfocused',
        'rowItemFocused',
        'rowSelected',
        'rowItemSelected',
        'scrollingStatus',
      ].includes(key)
    )
      this.paint();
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
    return this.rowWidth || this.layoutScale * 1024;
  }

  private get spacing() {
    return this.spacingAfterRow || 28 * this.layoutScale;
  }

  private get clip() {
    const clip = this.itemClippingRect;
    return clip.width > 0 && clip.height > 0 ? clip : this.localBoundingRect();
  }

  private frame(index: number, zoom: number) {
    const s = this.layoutScale;
    const title = perRow(this.showRowTitle, index, true) ? lineHeight(this.rowTitleFont.size, s) : 0;
    const counter = perRow(this.showRowCounter, index, true) ? lineHeight(this.rowCounterFont.size, s) : 0;
    const band = Math.max(title, counter);
    const base = Math.max(1, perRow(this.rowItemHeight, index, 136 * s));
    const full = Math.max(1, perRow(this.rowItemZoomHeight, index, 214 * s));
    const normal = perRow(this.rowHeight, index, 0) || base + (band ? band + 6 * s : 0);
    const expanded = perRow(this.rowZoomHeight, index, 0) || full + (band ? band + 14 * s : 0);
    const offset = perRow(this.rowItemYOffset, index, normal - base);
    const zoomOffset = perRow(this.rowItemZoomYOffset, index, expanded - full);
    const itemHeight = base + (full - base) * zoom;
    const itemWidth = itemHeight * perRow(this.rowItemAspectRatio, index, 16 / 9);
    const pitch = itemWidth + (perRow(this.spacingAfterRowItem, index, 14 * s) * itemHeight) / base;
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
    const pitchZoom = this.applies(this.remainZoomedAboveFocus) && !this.fits(true) ? 1 : 0;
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

  private commitColumn(slide: Slide) {
    this.columns[slide.row] = wrapIndex(slide.to, this.lastColumn(slide.row) + 1);
    this.slide = undefined;
  }

  private cancelColumn() {
    if (this.columnRequest !== undefined) cancelAnimationFrame(this.columnRequest);
    this.columnRequest = this.slide = undefined;
  }

  private cancel(keepColumn = false) {
    if (this.rowRequest !== undefined) cancelAnimationFrame(this.rowRequest);
    if (!keepColumn) this.cancelColumn();
    this.rowRequest = this.destination = undefined;
    this.revision++;
  }

  private lastColumn(index: number) {
    return Math.max(0, (this.content?.getChild(index)?.getChildCount() ?? 0) - 1);
  }

  private itemFocus(row = this.current, column = this.columns[row] ?? 0) {
    if (this.isFocused) this.rowItemFocused = [row, column];
  }

  override setFocus(on: boolean) {
    const before = this.isFocused;
    // Losing focus ends repeat, but the current step still lands. Its item
    // is announced only when the list regains focus.
    if (!on) this.releaseKey();
    const result = super.setFocus(on);
    this.paint();
    if (this.count && on && !before && !this.slide) this.itemFocus();
    return result;
  }

  override setParent(parent: ISGNNode, index?: number) {
    // Detaching mid-step is different from a blur. The Ultra delivers a
    // final focus handoff synchronously and no trailing timer callbacks.
    const detached = this.parent && !parent;
    super.setParent(parent, index);
    if (detached) {
      const slide = this.slide;
      this.cancel();
      if (slide) {
        this.commitColumn(slide);
        const column = this.columns[slide.row];
        const row = this.live.get(slide.row);
        row?.setItemFocus(column, true);
        this.rowItemFocused = [slide.row, column];
        row?.setItemFocus(column, false);
      }
      this.clear();
    } else if (parent && this.count && !this.live.size) {
      if (this.scrollingStatus && !this.slide && this.destination === undefined) this.scrollingStatus = false;
      this.paint();
    }
  }

  // During a structural edit, a nested jump sees no settled source row.
  // A position supplied by a rowFocused observer wins the item notification.
  private enterRow(index: number, edit: boolean) {
    this.current = index;
    this.columns[index] = Math.min(this.columns[index] ?? 0, this.lastColumn(index));
    this.currFocusRow = index;
    if (!edit || this.count > 1) {
      this.changingRow = edit;
      try {
        this.rowFocused = index;
      } finally {
        this.changingRow = false;
      }
    }
    this.itemFocus(this.destination ?? this.current);
  }

  // An insertion/removal follows the old top row while remembered columns
  // stay at absolute indices. An edit below it need not interrupt a scroll.
  rebind(change?: { operation: string; index1: number; index2: number }) {
    const count = this.content?.getChildCount() ?? 0;
    const previous = this.count;
    const pending = this.destination;
    const top = Math.floor(this.currFocusRow);
    this.clear();
    this.count = count;
    this.columns.length = count;
    this.focusable = count > 0;
    if (!change) {
      this.cancel();
      if (this.scrollingStatus) this.scrollingStatus = false;
      if (count) this.enterRow(Math.min(this.current, count - 1), false);
      else {
        this.current = 0;
        this.currFocusRow = -1;
        this.rowFocused = 0;
        this.itemFocus();
      }
    } else if (!count) {
      this.cancel();
      if (this.scrollingStatus) this.scrollingStatus = false;
    } else if (!previous) {
      this.currFocusRow = this.current = 0;
    } else if (change.index1 <= top && (change.operation === 'insert' || change.operation === 'remove')) {
      const removed = change.operation === 'remove' && change.index2 >= top;
      const next = removed ? 0 : top + count - previous;
      this.cancel();
      if (this.scrollingStatus) this.scrollingStatus = false;
      if (pending !== undefined) {
        this.rowUnfocused = -1;
        this.enterRow(Math.min(pending, count - 1), true);
        this.cancel();
      } else if (count > 1 && this.current !== next) this.rowUnfocused = this.rowFocused;
      if (pending === undefined && this.current === next) this.itemFocus();
      else this.enterRow(next, true);
    } else if (pending !== undefined && pending >= count) {
      this.cancel();
      if (this.scrollingStatus) this.scrollingStatus = false;
      this.enterRow(count - 1, true);
    }
    if (this.isFocused || change) this.paint();
    else queueMicrotask(() => this.paint());
  }

  move(index: number, column?: number, animate = false, target = index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return;
    const from = this.currFocusRow;
    const previous = this.current;
    const changed = index !== previous;
    const scrolling = animate && changed && this.isFocused && from !== target;
    this.cancel(scrolling);
    const generation = this.revision;
    // A short row parks its ring at the start when it leaves focus. Reset
    // only once that row is visible, either now or as it re-enters.
    const parking = scrolling && this.columns[previous] > 0 && !this.wraps(previous);
    if (scrolling) {
      if (parking) this.live.get(previous)?.setItemFocus(this.columns[previous], false);
      if (generation !== this.revision) return;
      this.destination = index;
      this.scrollingStatus = true;
      if (generation !== this.revision) return;
      this.paint();
    }
    if (changed) this.rowUnfocused = this.changingRow ? -1 : previous;
    if (generation !== this.revision) return;
    if (scrolling && this.columns[index] > 0 && !this.wraps(index)) {
      this.columns[index] = 0;
      this.scrollingStatus = true;
      if (generation === this.revision) this.itemFocus(index);
      if (generation !== this.revision) return;
    }
    const land = () => {
      this.destination = undefined;
      this.current = index;
      this.currFocusRow = index;
      // The two axes can finish in either order. Each completion publishes
      // whether the other axis is still active before its focus callback.
      if (this.slide?.row === index) {
        this.slide.entered = true;
        this.columns[index] = wrapIndex(this.slide.to, this.lastColumn(index) + 1);
      }
      if (this.scrollingStatus) this.scrollingStatus = !!this.slide;
      if (generation !== this.revision) return;
      if (changed) {
        this.paint();
        this.rowFocused = index;
      }
      if (generation !== this.revision) return;
      if (changed || column !== undefined) this.itemFocus();
      if (generation !== this.revision) return;
      if (parking && this.live.get(previous)?.visibleIn(this.clip.y)) {
        this.columns[previous] = 0;
        this.scrollingStatus = !!this.slide;
        if (generation === this.revision) this.itemFocus(index, 0);
        if (generation !== this.revision) return;
      }
      if (column !== undefined && Number.isInteger(column)) {
        const clamped = Math.max(0, Math.min(column, this.lastColumn(index)));
        if (clamped !== (this.columns[index] ?? 0)) this.live.get(index)?.setItemFocus(this.columns[index] ?? 0, false);
        if (generation !== this.revision) return;
        this.columns[index] = clamped;
        this.paint();
        this.itemFocus();
      }
      this.paint();
    };
    if (!scrolling) return land();
    const start = performance.now();
    // Long jumps on the Ultra settle in about two single-row intervals,
    // even when the destination is another ten rows away.
    const duration = Math.min(2, Math.abs(target - from)) / (this.itemsPerMs > 0 ? this.itemsPerMs : 0.003);
    const step = (now: number) => {
      if (generation !== this.revision) return;
      this.rowRequest = undefined;
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return land();
      // Approximate the measured slow start and cubic deceleration.
      const remaining = (1 - t) ** 3 * (1 + 2 * t * (1 - t) ** 2);
      this.currFocusRow = wrapIndex(target + (from - target) * remaining, this.count);
      this.paint();
      if (generation === this.revision) this.rowRequest = requestAnimationFrame(step);
    };
    this.rowRequest = requestAnimationFrame(step);
  }

  // Short rows fit in the viewport. Their ring moves across stationary
  // cells. Longer rows slide beneath the ring, including at the wrap seam.
  private wraps(index: number) {
    const frame = this.frame(index, 1);
    return this.lastColumn(index) * frame.pitch + frame.itemWidth > frame.width;
  }

  private slideTo(row: number, to: number, key: string, held: boolean) {
    const active = this.slide?.row === row ? this.slide : undefined;
    const from = active?.position ?? this.columns[row] ?? 0;
    this.cancelColumn();
    const slide: Slide = {
      row,
      from,
      to,
      position: from,
      start: performance.now(),
      held: held ? key : undefined,
      repeat: false,
    };
    this.slide = slide;
    if (!active) this.scrollingStatus = true;
    if (this.slide !== slide) return;
    this.paint();
    if (this.slide === slide) this.columnRequest = requestAnimationFrame(this.tickColumn);
  }

  private readonly tickColumn = () => {
    this.columnRequest = undefined;
    const slide = this.slide;
    if (!slide) return;
    const { row, held } = slide;
    // A held direction pauses on its first destination without dropping
    // scrollingStatus. The Ultra then travels three items per second.
    const step = this.itemsPerMs > 0 ? 1 / this.itemsPerMs : gridStepMs;
    const duration = Math.abs(slide.to - slide.from) * step;
    // A key can arrive after the frame timestamp was sampled. Read the
    // animation clock here to avoid an extra frame before first motion.
    const elapsed = Math.max(0, performance.now() - slide.start);
    const progress = gridProgress(elapsed, duration, slide.repeat ? 'repeat' : 'step');
    slide.position = slide.from + (slide.to - slide.from) * progress;
    if (progress === 1) {
      const delay = slide.repeat ? duration : Math.max(500, duration);
      const next = slide.to + (held === 'left' ? -1 : 1);
      const last = this.lastColumn(row);
      const repeat = held && (this.wraps(row) || (next >= 0 && next <= last));
      if (repeat && elapsed >= delay) {
        slide.start += delay;
        slide.from = slide.to;
        slide.to = next;
        slide.repeat = true;
      } else if (!repeat) {
        this.commitColumn(slide);
        const generation = this.revision;
        this.scrollingStatus = this.destination !== undefined;
        if (generation !== this.revision || this.slide) return;
        this.itemFocus(this.destination ?? row, this.columns[row]);
        if (generation !== this.revision || this.slide) return;
        if (this.destination !== undefined && this.isFocused) this.live.get(row)?.setItemFocus(this.columns[row], true);
        this.paint();
        return;
      }
    }
    // Only one row changes horizontally. Avoid walking and binding the
    // other rows on every frame of a long press.
    const ringX = this.live.get(row)?.advance(slide.position);
    if (ringX !== undefined) this.ring.style.left = ringX - 8 * this.layoutScale + 'px';
    if (this.slide === slide) this.columnRequest = requestAnimationFrame(this.tickColumn);
  };

  releaseKey(key?: string) {
    if (this.slide && (!key || key === this.slide.held)) this.slide.held = undefined;
  }

  handleKey(key: string, held = false) {
    if (!this.count) return false;
    const index = this.destination ?? this.current;
    if (key === 'up' || key === 'down') {
      const next = index + (key === 'up' ? -1 : 1);
      if ((next < 0 || next >= this.count) && !this.wrap) return false;
      this.move(wrapIndex(next, this.count), undefined, true, next);
      return true;
    }
    const column = this.columns[index] ?? 0;
    const slide = this.slide?.row === index ? this.slide : undefined;
    if (key === 'OK') {
      if (!this.content?.getChild(index)?.getChildCount()) return false;
      // Early OK selects the destination while the counter and focused
      // item still identify the previous landing.
      const generation = this.revision;
      this.rowItemSelected = [index, slide ? wrapIndex(slide.to, this.lastColumn(index) + 1) : column];
      if (generation === this.revision) this.rowSelected = index;
      return true;
    }
    if (key !== 'left' && key !== 'right') return false;
    const last = this.lastColumn(index);
    const next = (slide?.to ?? column) + (key === 'left' ? -1 : 1);
    if (!last || ((next < 0 || next > last) && !this.wraps(index))) return false;
    this.slideTo(index, next, key, held);
    return true;
  }

  paint() {
    if (!this.div || !this.count) {
      this.ring.hidden = this.divider.hidden = true;
      return;
    }
    const clip = this.clip;
    const position = this.currFocusRow;
    const stationary = this.fits(true);
    const first = stationary ? 0 : Math.floor(position);
    const fraction = stationary ? 0 : position - first;
    const moving = this.destination !== undefined;
    const retain = !stationary && this.applies(this.remainZoomedAboveFocus);
    const fade = !stationary && this.applies(this.fadeOutAboveFocus);
    const edge = this.frame(first, moving && !retain ? 1 - fraction : 1);
    let y = -fraction * (edge.height + this.spacing);
    let ringY = 0;
    // A negative clip only reveals previous rows on a long list.
    const top = clip.y < 0 && this.fits(false) ? 0 : clip.y;
    const bottom = clip.y + clip.height;
    const cellLimit = this.itemClippingRect.height > 0 ? bottom : bottom - this.translation[1];
    const { style } = this.viewport;
    style.clip =
      'rect(' + top + 'px,' + (clip.x + clip.width) + 'px,' + (clip.y + clip.height) + 'px,' + clip.x + 'px)';
    this.divider.hidden = true;
    const painted = new Set<number>();
    const row = (i: number, top: number, zoom: number, focus: number) => {
      const frame = this.frame(i, zoom);
      let renderer = this.live.get(i);
      if (!renderer) {
        renderer = new WebSGZoomRow(this, this.content!.getChild(i), i, this.viewport);
        this.live.set(i, renderer);
      }
      painted.add(i);
      if (stationary && i === this.current) ringY = top;
      const slide = this.slide?.row === i ? this.slide : undefined;
      renderer.paint({
        position: slide?.position ?? frame.column,
        direction: !slide || slide.entered ? 0 : slide.to < slide.from ? -1 : 1,
        wraps: this.wraps(i),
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
        if (!this.wrap) break;
        this.divider.hidden = false;
        this.divider.style.width = this.widthLimit + 'px';
        this.divider.style.top = y + (this.wrapDividerHeight - this.spacing) / 2 + 'px';
        y += this.wrapDividerHeight;
      }
      const focus = weight(i, position, this.count);
      const previous = this.wrap && n === this.count - 1 && this.remainZoomedAboveFocus === 'always';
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
        (!this.wrap || this.remainZoomedAboveFocus === 'always') &&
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
    this.ring.hidden = !(this.isFocused && this.drawFocusFeedback);
    Object.assign(this.ring.style, {
      left: (this.wraps(this.current) ? 0 : (this.slide?.position ?? ring.column)) * ring.pitch - outset + 'px',
      top: ringY + ring.itemY - outset + 'px',
      borderWidth: 5 * this.layoutScale + 'px',
      width: ring.itemWidth + 2 * outset + 'px',
      height: ring.itemHeight + 2 * outset + 'px',
    });
  }
}
