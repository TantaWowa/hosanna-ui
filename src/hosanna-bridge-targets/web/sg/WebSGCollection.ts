import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { getWebDesignWidthFromGlobalAa, getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { WebSGGroup } from './WebSGGroup';
import type { WebSGLabel } from './WebSGLabel';

type Pair = [number, number];
export type CollectionKind = 'rowlist' | 'markuplist' | 'markupgrid' | 'postergrid';
export interface CollectionCell {
  view: WebSGGroup;
  focus(active: boolean, rowActive: boolean): void;
}
export interface CollectionRow {
  cells: (CollectionCell | (() => CollectionCell))[];
  label?: WebSGGroup;
  counter?: WebSGLabel;
}

function perRow<T>(values: T[], row: number, fallback: T): T {
  return values[Math.min(row, values.length - 1)] ?? fallback;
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
  @sgField rowLabelOffset: Pair[] = [];
  @sgField showRowLabel: boolean[] = [];
  @sgField showRowCounter: boolean[] = [];
  @sgField rowLabelColor = '#ffffff';
  @sgField caption1NumLines = 0;
  @sgField numColumns = 1;
  @sgField numRows = 0;
  @sgField drawFocusFeedback = true;
  @sgField rowFocusAnimationStyle = 'floatingFocus';
  @sgField vertFocusAnimationStyle = 'floatingFocus';
  @sgField itemFocused = -1;
  @sgField itemUnfocused = -1;
  @sgField itemSelected = -1;
  @sgField rowItemFocused: Pair = [-1, -1];
  @sgField rowItemSelected: Pair = [-1, -1];
  private rows: CollectionRow[] = [];
  private columns: number[] = [];
  private current = -1;
  private first = 0;
  private firstColumns: number[] = [];

  constructor(readonly kind: CollectionKind) {
    super();
    if (kind === 'rowlist') this.vertFocusAnimationStyle = 'fixedFocus';
    if (kind === 'postergrid') this.vertFocusAnimationStyle = 'fixedFocusWrap';
  }

  override get _subType(): string {
    return {
      rowlist: 'RowList',
      markuplist: 'MarkupList',
      markupgrid: 'MarkupGrid',
      postergrid: 'PosterGrid',
    }[this.kind];
  }
  get isRowList() {
    return this.kind === 'rowlist';
  }
  get size(): Pair {
    if (this.kind !== 'postergrid') return this.itemSize;
    return [this.basePosterSize[0], this.basePosterSize[1] + 32 * this.caption1NumLines];
  }

  setRows(rows: CollectionRow[]) {
    this.rows = rows;
    this.columns = rows.map(() => 0);
    this.firstColumns = rows.map(() => 0);
    this.first = 0;
    this.current = rows.findIndex(row => row.cells.length > 0);
    this.positionItems();
  }

  override setFocus(on: boolean) {
    const changed = this.isFocused !== on;
    const result = super.setFocus(on);
    if (changed) this.positionItems(on);
    return result;
  }

  handleKey(key: string): boolean {
    if (this.current < 0 || !this.rows.length) return false;
    const row = this.current;
    const col = this.columns[row];
    if (key === 'OK') {
      if (this.isRowList) this.rowItemSelected = [row, col];
      else this.itemSelected = this.itemFocused;
      return true;
    }
    const vertical = key === 'up' || key === 'down';
    if (!vertical && key !== 'left' && key !== 'right') return false;
    const step = key === 'down' || key === 'right' ? 1 : -1;
    const count = vertical ? this.rows.length : this.rows[row].cells.length;
    const style = vertical ? this.vertFocusAnimationStyle : this.rowFocusAnimationStyle;
    const wrap = style.toLowerCase().endsWith('wrap');
    let next = vertical ? row : col;
    do {
      next += step;
      if (wrap) next = (next + count) % count;
      if (next < 0 || next >= count || next === (vertical ? row : col)) return false;
    } while (vertical && !this.rows[next].cells.length);
    if (vertical) {
      this.current = next;
      if (!this.isRowList || this.rowFocusAnimationStyle.toLowerCase().startsWith('floating')) {
        // Floating focus preserves the visible slot. Each row owns its
        // scroll offset. See brs-engine RowList and sceneGraphMotion.ts.
        const slot = col - this.firstColumns[row];
        this.columns[next] = Math.min(this.firstColumns[next] + slot, this.rows[next].cells.length - 1);
      }
    } else this.columns[row] = next;
    this.positionItems();
    return true;
  }

  private positionItems(entering = false) {
    const [width, height] = this.size;
    const [dx, dy] = this.itemSpacing;
    const maxRows = this.numRows || this.rows.length;
    const visible = Math.max(
      1,
      Math.min(
        maxRows,
        Math.floor((getWebDesignHeightFromGlobalAa() - this.translation[1] + dy) / Math.max(1, height + dy))
      )
    );
    const fixed = this.vertFocusAnimationStyle.toLowerCase().startsWith('fixed');
    const wrapRows = this.vertFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap' && this.rows.length > maxRows;
    this.first = Math.max(
      0,
      fixed ? this.current : Math.min(this.current, Math.max(this.first, this.current - visible + 1))
    );
    // Reserve a heading above the first visible row. Later headings use the row gap.
    const header = this.rows[this.first];
    let y = header?.label || header?.counter ? 32 + perRow<Pair>(this.rowLabelOffset, this.first, [0, 0])[1] : 0;
    let right = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const r = wrapRows ? (i + this.first) % this.rows.length : i;
      const row = this.rows[r];
      const show = wrapRows ? i < maxRows : r >= this.first && r < this.first + maxRows;
      const [cw] = perRow(this.rowItemSize, r, this.size);
      const gap = this.isRowList ? perRow<Pair>(this.rowItemSpacing, r, [0, 0])[0] : dx;
      const col = this.columns[r];
      const step = cw + gap;
      const capacity = Math.max(
        1,
        Math.floor((Math.min(width, getWebDesignWidthFromGlobalAa() - this.translation[0]) + gap) / Math.max(1, step))
      );
      if (this.isRowList) {
        this.firstColumns[r] = this.rowFocusAnimationStyle.toLowerCase().startsWith('fixed')
          ? col
          : Math.min(col, Math.max(this.firstColumns[r], col - capacity + 1));
      }
      const [inset, offset] = perRow<Pair>(this.rowLabelOffset, r, [0, 0]);
      if (row.label) {
        row.label.translation = [inset, y - 32 - offset];
        row.label.visible = show;
      }
      if (row.counter) {
        row.counter.translation = [-inset, y - 32 - offset];
        row.counter.visible = show && r === this.current && row.cells.length > 0;
        if (row.counter.visible) row.counter.text = col + 1 + ' of ' + row.cells.length;
      }
      const rowActive = this.isFocused && r === this.current;
      const wrap = this.isRowList && this.rowFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap';
      for (const [c, slot] of row.cells.entries()) {
        const position = c - this.firstColumns[r];
        const x = (wrap && position < 0 ? position + row.cells.length : position) * step;
        const visible = show && x >= 0 && (!this.isRowList || width <= 0 || x < width);
        // XML item creation runs arbitrary script. Defer cold cells until
        // their slot enters the visible window, then reuse the instance.
        if (typeof slot === 'function' && !visible) continue;
        const cell = typeof slot === 'function' ? (row.cells[c] = slot()) : slot;
        const active = rowActive && c === col;
        if (cell.view.translation[0] !== x || cell.view.translation[1] !== y) cell.view.translation = [x, y];
        if (cell.view.visible !== visible) cell.view.visible = visible;
        if (cell.view.div) {
          cell.view.div.style.outline = active && this.drawFocusFeedback ? '4px solid white' : '';
          cell.view.div.style.zIndex = active ? '1' : '';
        }
        cell.focus(active, rowActive);
        right = Math.max(right, x + cw);
      }
      if (show) y += (this.rowHeights[r] ?? height) + dy;
    }
    this.width = this.isRowList ? width : right;
    this.height = Math.max(0, y - dy);
    const index =
      this.current < 0
        ? -1
        : this.isRowList
          ? this.current
          : this.current * this.numColumns + this.columns[this.current];
    if (index !== this.itemFocused) {
      this.itemUnfocused = this.itemFocused;
      this.itemFocused = index;
    }
    if (this.isRowList) {
      const column = this.columns[this.current] ?? -1;
      if (
        (entering && this.current >= 0) ||
        this.rowItemFocused[0] !== this.current ||
        this.rowItemFocused[1] !== column
      )
        this.rowItemFocused = [this.current, column];
    }
  }
}
