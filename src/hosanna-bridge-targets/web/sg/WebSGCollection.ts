import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGGroup } from './WebSGGroup';
import { WebSGGridLayout, perRow, type Pair } from './WebSGGridLayout';
import type { WebSGLabel } from './WebSGLabel';

export type CollectionKind = 'rowlist' | 'zoomrowlist' | 'markuplist' | 'markupgrid' | 'postergrid';
export interface CollectionCell {
  view: WebSGGroup;
  focus(active: boolean, rowActive: boolean): void;
}
export interface CollectionRow {
  cells: (CollectionCell | ((width: number, height: number) => CollectionCell))[];
  key?: object;
  widths?: number[];
  label?: WebSGGroup;
  counter?: WebSGLabel;
}

// The SG view owns cursor movement and geometry. The host supplies actual
// item components, including their field bindings and visual children.
export class WebSGCollection extends WebSGGroup {
  @sgField itemComponentName = '';
  @sgField itemSize: Pair = [0, 0];
  @sgField basePosterSize: Pair = [0, 0];
  @sgField itemSpacing: Pair = [0, 0];
  @sgField rowItemSize: Pair[] = [];
  @sgField rowItemSpacing: Pair[] = [];
  @sgField rowHeights: number[] = [];
  @sgField rowSpacings: number[] = [];
  @sgField columnWidths: number[] = [];
  @sgField columnSpacings: number[] = [];
  @sgField focusXOffset: number[] = [];
  @sgField variableWidthItems: boolean[] = [];
  @sgField rowLabelOffset: Pair[] = [];
  @sgField showRowLabel: boolean[] = [];
  @sgField showRowCounter: boolean[] = [];
  @sgField rowLabelColor = '#ffffff';
  @sgField caption1NumLines = 0;
  @sgField numColumns = 1;
  @sgField numRows = 1;
  @sgField drawFocusFeedback = true;
  @sgField horizFocusAnimationStyle = 'floatingfocus';
  @sgField rowFocusAnimationStyle = 'floatingfocus';
  @sgField vertFocusAnimationStyle = 'fixedfocuswrap';
  @sgField itemFocused = -1;
  @sgField itemUnfocused = -1;
  @sgField itemSelected = -1;
  @sgField rowItemFocused: Pair | [] = [];
  @sgField rowItemSelected: Pair = [-1, -1];

  // ZoomRowList is an ItemScrollerBase, but uses the same slot arithmetic.
  @sgField rowWidth = 0;
  @sgField rowHeight: number[] = [];
  @sgField rowItemHeight: number[] = [];
  @sgField rowItemAspectRatio: number[] = [];
  @sgField spacingAfterRowItem: number[] = [];
  @sgField spacingAfterRow = 0;

  private rows: CollectionRow[] = [];
  private columns: number[] = [];
  private current = -1;
  private first = 0;
  private firstColumns: number[] = [];
  private layout: WebSGGridLayout;
  private ring?: HTMLDivElement;
  private displayed = new Map<WebSGGroup, CollectionCell>();
  private headings = new Set<WebSGGroup>();

  override mount() {
    super.mount();
    if (!this.div || this.ring?.parentNode === this.div) return;
    // Clip the content to the viewport, not the focus border to the cell.
    // The item component may scale or draw outside its assigned slot.
    const content = document.createElement('div');
    content.id = 'childrenDiv-' + this._hid;
    content.style.cssText = 'position:absolute;inset:0';
    if (this.isRowList) content.style.overflow = 'hidden';
    this.ring = document.createElement('div');
    this.ring.style.cssText = 'position:absolute;display:none;pointer-events:none;z-index:2';
    this.div.append(content, this.ring);
  }

  constructor(readonly kind: CollectionKind) {
    super();
    if (kind === 'markuplist') {
      this.numRows = 12;
      this.itemSize = getWebDesignHeightFromGlobalAa() === 1080 ? [510, 72] : [340, 48];
    }
    if (kind === 'rowlist') this.vertFocusAnimationStyle = 'fixedfocus';
    if (kind === 'zoomrowlist') {
      this.focusable = false;
      this.rowFocusAnimationStyle = 'fixedfocuswrap';
    }
    this.layout = new WebSGGridLayout(this, []);
  }

  override get _subType(): string {
    return {
      rowlist: 'RowList',
      zoomrowlist: 'ZoomRowList',
      markuplist: 'MarkupList',
      markupgrid: 'MarkupGrid',
      postergrid: 'PosterGrid',
    }[this.kind];
  }
  get isRowList() {
    return this.kind === 'rowlist' || this.kind === 'zoomrowlist';
  }
  get size(): Pair {
    if (this.kind !== 'postergrid') return this.itemSize;
    const [width, height] = this.basePosterSize;
    const lines = Math.max(0, this.caption1NumLines);
    // The default caption padding is 23 at both resolutions. Only the
    // line height scales (postergrid-captions-probe, Roku OS 16).
    const lineHeight = getWebDesignHeightFromGlobalAa() === 1080 ? 31 : 21;
    return [width, height + (lines ? 23 + lineHeight * lines : 0)];
  }

  setRows(rows: CollectionRow[], { edit = false, defer = false, resize = false } = {}) {
    const prior = new Map(this.rows.map((row, i) => [row.key, i]));
    const index = (r: number) => (rows[r].key ? prior.get(rows[r].key) : r);
    const selected = this.rows[this.current]?.key;
    const moved = selected && edit ? rows.findIndex(row => row.key === selected) : -1;
    this.current = Math.min(rows.length - 1, moved >= 0 ? moved : edit ? Math.max(0, this.current) : 0);
    this.columns = rows.map((row, r) => {
      const old = edit ? index(r) : undefined;
      const col = old === undefined ? 0 : Math.max(0, this.columns[old] ?? 0);
      return Math.min(col, row.cells.length - 1);
    });
    this.firstColumns = rows.map((_, r) => {
      const old = edit ? index(r) : undefined;
      return old === undefined ? 0 : Math.min(this.firstColumns[old] ?? 0, Math.max(0, this.columns[r]));
    });
    for (const row of rows) {
      if (row.label) row.label.visible = false;
      if (row.counter) row.counter.visible = false;
    }
    this.rows = rows;
    if (!edit) this.first = 0;
    this.layout = new WebSGGridLayout(this, rows);
    this.positionItems(false, defer, edit && !resize);
  }

  override setFocus(on: boolean) {
    const changed = this.isFocused !== on;
    const result = super.setFocus(on);
    if (changed) this.positionItems(on);
    return result;
  }

  jump(value: number | Pair) {
    const row = Array.isArray(value) ? value[0] : this.isRowList ? value : Math.floor(value / this.numColumns);
    const col = Array.isArray(value) ? value[1] : this.isRowList ? 0 : value % this.numColumns;
    const target = this.rows[row];
    if (!target || !Number.isInteger(col) || col < 0) return;
    this.current = row;
    this.columns[row] = Math.min(col, target.cells.length - 1);
    this.positionItems();
  }

  private destination(row: number) {
    const col = this.columns[this.current];
    const last = this.rows[row].cells.length - 1;
    if (!this.isRowList) return Math.min(col, last);
    if (last < 0 || col < 0) return Math.min(0, last);
    const style = this.rowFocusAnimationStyle.toLowerCase();
    if (style.startsWith('fixed')) {
      if (style !== 'fixedfocuswrap' || !this.layout.fits(row)) return this.columns[row];
      // A wrapped row that fits floats within its own window. Re-entering
      // from a scrolling row puts focus back on its first item.
      if (!this.layout.fits(this.current)) return 0;
    }
    // Roku uses the center of the outgoing tile in the incoming row's
    // scroll window. A tile cut off at the right edge isn't a landing.
    const source = this.cellRect(this.current, col);
    const track = this.layout.tracks[row];
    const first = this.firstColumns[row];
    const origin = track.start(first) - track.inset;
    let target = track.at(source.x + source.width / 2 + origin);
    if (target > first && track.end(target) - origin > this.layout.width) target--;
    return Math.max(first, target);
  }

  handleKey(key: string): boolean {
    if (this.current < 0) return false;
    const row = this.current;
    const col = this.columns[row];
    if (key === 'OK') {
      if (col < 0) return false;
      if (this.isRowList) this.rowItemSelected = [row, col];
      else this.itemSelected = this.itemFocused;
      return true;
    }
    const vertical = key === 'up' || key === 'down';
    if (!vertical && key !== 'left' && key !== 'right') return false;
    const step = key === 'down' || key === 'right' ? 1 : -1;
    const count = vertical ? this.rows.length : this.rows[row].cells.length;
    const horizontal = this.isRowList ? this.rowFocusAnimationStyle : this.horizFocusAnimationStyle;
    const style = vertical ? this.vertFocusAnimationStyle : horizontal;
    const wrap = style.toLowerCase().endsWith('wrap') && (vertical || !this.layout.fits(row));
    if (count < 2) return false;
    let next = (vertical ? row : col) + step;
    if (wrap) next = (next + count) % count;
    if (next < 0 || next >= count) return false;
    if (vertical) {
      this.columns[next] = this.destination(next);
      this.current = next;
    } else this.columns[row] = next;
    this.positionItems();
    return true;
  }

  override localBoundingRect(): I2DRectangle {
    return this.layout.extent();
  }

  private rowTop(row: number) {
    const { tops, zoom } = this.layout;
    const wrap = zoom && row < this.first ? tops[this.rows.length] : 0;
    return tops[row] - tops[this.first] + wrap + this.layout.heading(this.first);
  }

  private cellRect(row: number, column: number) {
    return this.layout.cell(row, column, this.firstColumns[row], this.rowTop(row));
  }

  override subBoundingRect(part: string): I2DRectangle {
    const match = /^item(\d+)(?:_(\d+))?$/i.exec(part);
    const focus = part.toLowerCase() === 'focusitem';
    const index = match ? Number(match[1]) : -1;
    const row = focus ? this.current : this.isRowList ? index : Math.floor(index / this.numColumns);
    if (!this.rows[row]) return { x: 0, y: 0, width: 0, height: 0 };
    if (!focus && this.isRowList && !match?.[2]) {
      const x = this.layout.zoom ? 0 : this.cellRect(this.current, this.columns[this.current]).x;
      return { x, y: this.rowTop(row), width: this.layout.width, height: this.layout.rowHeight(row) };
    }
    const column = focus ? this.columns[row] : this.isRowList ? Number(match?.[2]) : index % this.numColumns;
    if (focus && this.layout.zoom) return this.layout.cell(row, column, 0, this.rowTop(row));
    return this.cellRect(row, column);
  }

  override localSubBoundingRect(part: string): I2DRectangle {
    const { width, height } = this.subBoundingRect(part);
    return { x: 0, y: 0, width, height };
  }

  // RowList components report bounds in their individual row renderer.
  // The active row's cached children expose their local size. The list's
  // own subBoundingRect is the location of the slot in the full layout.
  itemFrame(row: number, column: number) {
    const rect = this.layout.cell(row, column, this.firstColumns[row], this.layout.heading(row));
    if (row === this.current) return { ...rect, x: 0, y: 0, local: true };
    return { ...rect, local: false };
  }

  private positionItems(entering = false, defer = false, edit = false) {
    const { maxRows, width, height } = this.layout;
    const style = this.vertFocusAnimationStyle.toLowerCase();
    const fixed = style.startsWith('fixed');
    this.first = Math.max(
      0,
      fixed ? this.current : Math.min(this.current, Math.max(this.first, this.current - maxRows + 1))
    );
    if (this.current >= 0) {
      const row = this.current;
      this.firstColumns[row] = this.layout.firstColumn(row, this.columns[row], this.firstColumns[row]);
    }
    this.width = width;
    this.height = height;
    const index =
      this.current < 0
        ? -1
        : this.isRowList
          ? this.current
          : this.current * this.numColumns + this.columns[this.current];
    if (entering && this.isRowList && this.current >= 0) {
      this.rowItemFocused = [this.current, this.columns[this.current]];
    }
    if (!defer) this.paint();

    if (index !== this.itemFocused && this.itemFocused >= 0) this.itemUnfocused = this.itemFocused;
    if (index !== this.itemFocused || (!this.isRowList && (entering || edit))) this.itemFocused = index;
    if (this.isRowList) {
      const column = this.columns[this.current] ?? -1;
      if (this.rowItemFocused[0] !== this.current || this.rowItemFocused[1] !== column)
        this.rowItemFocused = [this.current, column];
    }
  }

  private showRing(x: number, y: number, width: number, height: number) {
    if (!this.drawFocusFeedback || !this.ring) return;
    const style = this.ring.style;
    const poster = this.kind === 'postergrid';
    const { fhd } = this.layout;
    const stroke = fhd ? 8 : poster ? 5 : 10;
    const gap = poster ? (fhd ? 3 : 2) : stroke / 2;
    style.display = 'block';
    style.outline = stroke + 'px solid white';
    style.outlineOffset = gap + 'px';
    style.left = this.toCssPx(x) + 'px';
    style.top = this.toCssPx(y) + 'px';
    style.width = this.toCssPx(width) + 'px';
    style.height = this.toCssPx(height) + 'px';
  }

  paint() {
    const { maxRows, width, tracks, tops, rowOffsets, labelHeight, zoom } = this.layout;
    const wrapRows = this.vertFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap' && this.rows.length > maxRows;
    const wrapColumns = this.isRowList && this.rowFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap';
    const previous = this.displayed;
    const headings = this.headings;
    this.displayed = new Map();
    this.headings = new Set();
    if (this.ring) this.ring.style.display = 'none';
    for (let offset = 0; offset < maxRows; offset++) {
      const index = this.first + offset;
      if (index >= this.rows.length && !wrapRows) break;
      const r = index % this.rows.length;
      const row = this.rows[r];
      const y = this.rowTop(r) + (r < this.first && !zoom ? tops[this.rows.length] : 0);
      const [inset, gap] = perRow<Pair>(rowOffsets, r, [0, 0]);
      const labelY = y - labelHeight - gap;
      if (row.label) {
        row.label.translation = [inset, labelY];
        row.label.visible = true;
        this.headings.add(row.label);
      }
      const col = this.columns[r];
      if (row.counter && r === this.current && row.cells.length) {
        row.counter.translation = [-inset, labelY];
        row.counter.visible = true;
        row.counter.text = col + 1 + ' of ' + row.cells.length;
        this.headings.add(row.counter);
      }
      const rowActive = this.isFocused && r === this.current;
      const track = tracks[r];
      const wrap = wrapColumns && !this.layout.fits(r);
      const height = this.layout.itemHeight(r);
      for (const { column: c, x } of track.visible(this.firstColumns[r], this.isRowList ? width : 0, wrap)) {
        const slot = row.cells[c];
        if (!slot) break;
        // A cold XML item can run arbitrary initialization script.
        const cell = typeof slot === 'function' ? (row.cells[c] = slot(track.size(c), height)) : slot;
        this.displayed.set(cell.view, cell);
        const active = rowActive && c === col;
        if (cell.view.translation[0] !== x || cell.view.translation[1] !== y) cell.view.translation = [x, y];
        if (!cell.view.visible) cell.view.visible = true;
        if (cell.view.div) cell.view.div.style.zIndex = active ? '1' : '';
        if (active) this.showRing(x, y, track.size(c), height);
        cell.focus(active, rowActive);
      }
    }
    for (const heading of headings) if (!this.headings.has(heading)) heading.visible = false;
    for (const [view, cell] of previous) {
      if (this.displayed.has(view)) continue;
      view.visible = false;
      cell.focus(false, false);
    }
  }
}
