import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import type { ISGROSGNode } from '../../common/sg-api';
import { extent, toAncestor, transform } from './WebSGBounds';
import { WebSGGroup } from './WebSGGroup';
import { WebSGGridLayout, perRow, type Pair } from './WebSGGridLayout';
import { GridHold, WebSGGridMotion, type GridFrame, gridStepMs, weight, wrapIndex } from './WebSGGridMotion';
import type { WebSGLabel } from './WebSGLabel';

export type CollectionKind = 'rowlist' | 'labellist' | 'markuplist' | 'markupgrid' | 'postergrid';
export interface CollectionCell {
  view: WebSGGroup;
  progress?(percent: number, rowPercent: number): void;
  focus(active: boolean, rowActive: boolean, focusDistance?: number): void;
}
type CellFactory = (width: number, height: number, initialFocus: boolean, recycled?: WebSGGroup) => CollectionCell;
export interface CollectionRow {
  cells: (CollectionCell | CellFactory)[];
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
  @sgField skipFocusAnimations = false;
  @sgField currFocusRow = 0;
  @sgField currFocusColumn = 0;
  @sgField scrollingStatus = false;
  @sgField vertFocusDirection = 'none';
  @sgField horizFocusDirection = 'none';
  @sgField focusRow: number[] = [0];
  @sgField focusColumn: number[] = [0];
  @sgField wrapDividerHeight = 36;
  @sgField itemFocused = -1;
  @sgField itemUnfocused = -1;
  @sgField itemSelected = -1;
  @sgField rowItemFocused: Pair | [] = [];
  @sgField rowItemSelected: Pair = [-1, -1];

  private rows: CollectionRow[] = [];
  private columns: number[] = [];
  private current = -1;
  private first = 0;
  private firstColumns: number[] = [];
  private layout: WebSGGridLayout;
  private ring?: HTMLElement;
  private divider?: HTMLElement;
  private motion?: WebSGGridMotion;
  private frame?: GridFrame;
  private request?: number;
  private held?: GridHold;
  private rowInFocus = -1;
  private rowCells = new Set<CollectionCell>();
  private panelWidth?: number;
  private explicitSize = false;
  onPanelResize?: () => void;
  private displayed = new Map<WebSGGroup, CollectionCell>();
  private headings = new Set<WebSGGroup>();
  private readonly realized = new Map<CollectionCell, { reset(): void; visited: boolean }>();
  private windowSize = 0;
  private pendingContent = false;

  override mount() {
    super.mount();
    if (!this.div || this.ring?.parentNode === this.div) return;
    // Clip the content to the viewport, not the focus border to the cell.
    // The item component may scale or draw outside its assigned slot.
    const content = document.createElement('div');
    content.id = 'childrenDiv-' + this._hid;
    content.style.cssText = 'position:absolute;inset:0';
    content.style.overflow = 'hidden';
    this.ring = document.createElement('span');
    this.ring.style.cssText = 'position:absolute;display:none;pointer-events:none;z-index:2';
    if (this.kind !== 'labellist') this.div.append(content);
    if (this.isList) {
      this.divider = document.createElement('span');
      this.divider.className = 'hs-list-divider';
      this.div.append(this.divider);
      this.ring.className = 'hs-list-indicator';
      this.ring.style.zIndex = '0';
    } else {
      const stroke = this.toCssPx(this.layout.fhd ? 8 : 5) + 'px';
      this.ring.style.boxSizing = 'border-box';
      this.ring.style.border = stroke + ' solid #e4e4e4';
      this.ring.style.borderRadius = stroke;
    }
    this.div.append(this.ring);
  }

  constructor(readonly kind: CollectionKind) {
    super();
    if (this.isList) {
      this.wrapDividerHeight = getWebDesignHeightFromGlobalAa() === 1080 ? 36 : 24;
      this.numRows = 12;
      this.itemSize = getWebDesignHeightFromGlobalAa() === 1080 ? [510, 72] : [340, 48];
    }
    if (kind === 'rowlist') {
      this.vertFocusAnimationStyle = 'fixedfocus';
      this.currFocusColumn = -1;
    }
    this.layout = new WebSGGridLayout(this, []);
  }

  override get _subType(): string {
    return {
      rowlist: 'RowList',
      markuplist: 'MarkupList',
      labellist: 'LabelList',
      markupgrid: 'MarkupGrid',
      postergrid: 'PosterGrid',
    }[this.kind];
  }
  get isRowList() {
    return this.kind === 'rowlist';
  }
  get customCells() {
    return (
      !!this.itemComponentName && (this.kind === 'markupgrid' || this.kind === 'markuplist' || this.kind === 'rowlist')
    );
  }
  get implicitPanel() {
    return this.panelWidth !== undefined && !this.explicitSize;
  }

  setPanelWidth(width?: number) {
    if (this.panelWidth === width) return;
    this.panelWidth = width;
    if (!this.explicitSize) this.onPanelResize?.();
  }

  setItemSize(size: Pair) {
    this.explicitSize = true;
    this.itemSize = size;
  }

  get size(): Pair {
    if (this.implicitPanel) return [this.panelWidth!, this.itemSize[1]];
    if (this.kind !== 'postergrid') return this.itemSize;
    const [width, height] = this.basePosterSize;
    const lines = Math.max(0, this.caption1NumLines);
    // The default caption padding is 23 at both resolutions. Only the
    // line height scales (postergrid-captions-probe, Roku OS 16).
    const lineHeight = getWebDesignHeightFromGlobalAa() === 1080 ? 31 : 21;
    return [width, height + (lines ? 23 + lineHeight * lines : 0)];
  }

  setRows(rows: CollectionRow[], { edit = false, defer = false, resize = false } = {}) {
    this.cancelMotion();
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
    this.rowCells.clear();
    this.realized.clear();
    this.windowSize = 0;
    this.pendingContent = defer && !edit && !!rows.length && this.customCells;
    this.rows = rows;
    if (!edit) this.first = 0;
    this.layout = new WebSGGridLayout(this, rows);
    this.positionItems({ defer, edit: edit && !resize });
  }

  override setFocus(on: boolean) {
    const changed = this.isFocused !== on;
    const result = super.setFocus(on);
    if (!changed) return result;
    if (on && this.pendingContent) {
      if (!this.isRowList) this.itemFocused = this.index;
      return result;
    }
    if (!on) {
      this.releaseKey();
      if (this.isRowList) this.blurRow(true);
    }
    if (this.motion) {
      this.motion.regained = on;
      this.paint();
      if (on) this.itemFocused = this.index;
    } else this.positionItems({ entering: on });
    return result;
  }

  // When content and focus arrive in one script turn, Roku publishes the
  // initial index first. It announces the bound item after the turn returns.
  finishContent() {
    if (!this.pendingContent) return;
    this.pendingContent = false;
    if (this.isFocused) this.positionItems({ entering: true, binding: true });
  }

  override unmount() {
    this.cancelMotion();
    super.unmount();
  }

  cancelMotion() {
    if (this.request !== undefined) cancelAnimationFrame(this.request);
    this.request = this.held = this.motion = this.frame = undefined;
    if (this.scrollingStatus) this.scrollingStatus = false;
    this.directions('none', 'none');
  }

  private target(value: number | Pair): Pair | undefined {
    const row = Array.isArray(value) ? value[0] : this.isRowList ? value : Math.floor(value / this.numColumns);
    const col = Array.isArray(value) ? value[1] : this.isRowList ? 0 : value % this.numColumns;
    const target = this.rows[row];
    if (!target || !Number.isInteger(col) || col < 0) return;
    return [row, Math.min(col, target.cells.length - 1)];
  }

  jump(value: number | Pair) {
    this.finishContent();
    const target = this.target(value);
    if (!target) return;
    const [row, col] = target;
    if (row === this.current && col === this.columns[row]) {
      if (this.motion) {
        this.axes(row, col);
        this.settle();
      }
      return;
    }
    const interrupted = !!this.motion;
    this.cancelMotion();
    if (this.isRowList) this.blurRow(row !== this.current);
    else if (this.isFocused && !interrupted) this.depart();
    const forward = row > this.current;
    this.current = row;
    this.columns[row] = col;
    this.place();
    this.axes(row, col);
    if (this.isRowList) this.rowItemFocused = [row, col];
    const cold = !this.isRowList && typeof this.rows[row].cells[col] === 'function' && this.customCells;
    if (cold) this.itemFocused = this.index;
    this.paint(cold);
    if (!this.isRowList && !cold) this.itemFocused = this.index;
    if (this.customCells && !this.isRowList && this.isFocused) this.warmNextPage(forward);
  }

  animate(value: number | Pair) {
    this.finishContent();
    const target = this.target(value);
    if (!target) return;
    const [row, column] = target;
    if (row === this.current && column === this.columns[row]) return;
    this.held = undefined;
    this.move(row, column, this.wrapRows ? 'down' : '');
  }

  protected get hasRows() {
    return this.rows.length > 0;
  }

  get isList() {
    return this.kind === 'labellist' || this.kind === 'markuplist';
  }

  private get wrapRows() {
    return (
      this.vertFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap' &&
      (this.isList || this.rows.length > this.layout.maxRows)
    );
  }

  private get fixedTitles() {
    return this.standaloneLabelList && this.wrapRows;
  }

  // The focused item is announced one animation frame after landing.
  private get listStepMs() {
    return this.fixedTitles ? 185 : 200;
  }

  private get index() {
    if (this.current < 0) return -1;
    return this.isRowList ? this.current : this.current * this.numColumns + this.columns[this.current];
  }

  private get cursor(): GridFrame {
    const row = this.current;
    const column = this.columns[row];
    return {
      row,
      column,
      first: this.first,
      left: this.layout.tracks[row].start(this.firstColumns[row]),
      ring: this.cellRect(row, column),
    };
  }

  private axes(row: number, column: number) {
    if (row !== this.currFocusRow) this.currFocusRow = row;
    if (column !== this.currFocusColumn && !this.isList) this.currFocusColumn = column;
  }

  private directions(horizontal: string, vertical: string) {
    if (horizontal !== this.horizFocusDirection) this.horizFocusDirection = horizontal;
    if (vertical !== this.vertFocusDirection) this.vertFocusDirection = vertical;
  }

  private depart() {
    const cell = this.rows[this.current]?.cells[this.columns[this.current]];
    if (cell && typeof cell !== 'function') cell.focus(false, true);
    if (this.itemFocused >= 0) this.itemUnfocused = this.itemFocused;
  }

  // Keep the leaving row's focus even if the last visible pixel has
  // already scrolled offscreen. RowList publishes a row swap at settle.
  private blurRow(changed: boolean) {
    const old = this.rows[this.current]?.cells[this.columns[this.current]];
    if (old && typeof old !== 'function') old.focus(false, this.current === this.rowInFocus);
    if (changed) this.releaseRow();
  }

  private releaseRow() {
    for (const cell of this.rowCells) cell.focus(false, false);
    this.rowCells.clear();
    this.rowInFocus = -1;
  }

  private move(row: number, column: number, key: string, repeat?: ReturnType<GridHold['advance']>) {
    const prior = this.current;
    const priorColumn = this.columns[prior];
    const previous = this.motion;
    const sameDirection = key === this.vertFocusDirection || key === this.horizFocusDirection;
    const queued = !repeat && previous && sameDirection && !previous.landed ? previous : undefined;
    const from = { ...(queued?.to ?? this.frame ?? this.cursor) };
    const vertical = prior !== row;
    const rowChange = this.isRowList && vertical;
    const instant = this.skipFocusAnimations && (!this.isRowList || vertical);
    const now = repeat?.start ?? performance.now();
    const start = queued?.nextStep(now) ?? now;
    const opening = !previous;
    const old = this.rows[prior].cells[this.columns[prior]];
    this.current = row;
    this.columns[row] = column;
    this.place();
    const to = this.cursor;
    if (rowChange) {
      // RowList's column is local to a row. Only the indicator glides
      // between rows, without a column observer on the way across.
      from.column = to.column;
      from.left = to.left;
    }
    if (this.wrapRows) {
      const delta = key === 'up' && row > prior ? -1 : key === 'down' && row < prior ? 1 : 0;
      const priorTurn = !repeat && previous ? previous.to.row - prior : 0;
      to.row += priorTurn + delta * this.rows.length;
      if (to.row !== from.row) to.first = from.first + to.row - from.row;
    }
    if (!vertical && this.isRowList && this.rowFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap') {
      const track = this.layout.tracks[row];
      const priorTurn = !repeat && previous ? (previous.to.column - priorColumn) / track.count : 0;
      const turn =
        priorTurn + (key === 'left' && column > priorColumn ? -1 : key === 'right' && column < priorColumn ? 1 : 0);
      to.column += turn * track.count;
      to.left += turn * track.start(track.count);
    }
    const step = repeat?.duration ?? (this.isList ? this.listStepMs : gridStepMs);
    const rowMs = !repeat && this.wrapRows && !this.isList ? 315 : step;
    const pace = repeat?.pace ?? 'step';
    const motion = new WebSGGridMotion(from, to, start, rowMs, step, pace, queued);
    this.motion = motion;
    if (!queued) this.frame = from;
    const horiz = motion.horizontal && !this.isRowList ? (to.column > from.column ? 'right' : 'left') : 'none';
    const vert = motion.vertical ? (to.row > from.row ? 'down' : 'up') : 'none';
    if (opening) {
      this.scrollingStatus = true;
      if (this.motion !== motion) return;
      // A fixed title keeps its current face until its first moving frame.
      if (old && typeof old !== 'function' && !this.fixedTitles) old.focus(false, true);
      if (this.motion !== motion) return;
      if (!this.isRowList || vertical) this.itemUnfocused = this.itemFocused;
      if (this.motion !== motion) return;
    }
    if (instant || (!motion.vertical && !motion.horizontal)) {
      this.axes(row, column);
      if (this.motion !== motion) return;
      this.settle();
      this.directions(horiz, vert);
      if (this.isRowList && vertical && this.isFocused) this.rowItemFocused = [row, column];
      this.directions('none', 'none');
      return;
    }
    this.directions(horiz, vert);
    this.schedule();
  }

  private schedule() {
    if (this.request === undefined && this.motion) this.request = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    this.request = undefined;
    this.repeat(now);
    const motion = this.motion;
    if (!motion) return;
    if (motion.landed) {
      if (!this.held) this.settle();
      else if (!this.held.blocked) {
        if (this.isRowList && !motion.regained && motion.pace === 'step') {
          motion.regained = true;
          this.rowItemFocused = [this.current, this.columns[this.current]];
          this.paint();
        }
        this.schedule();
      }
      return;
    }
    const frame = motion.sample(now);
    if (!frame) return this.schedule();
    this.frame = frame;
    const row = wrapIndex(frame.row, this.rows.length);
    const column = motion.horizontal
      ? wrapIndex(frame.column, this.rows[this.current].cells.length)
      : this.currFocusColumn;
    this.axes(row, column);
    if (this.motion !== motion) return;
    if (!motion.landed && motion.horizontal && now - motion.start >= motion.columnMs) {
      this.directions('none', this.vertFocusDirection);
    }
    if (!motion.landed && motion.vertical && now - motion.start >= motion.rowMs) {
      this.directions(this.horizFocusDirection, 'none');
    }
    this.paint();
    this.schedule();
  };

  private repeat(now: number) {
    const held = this.held;
    if (!held || held.blocked || now < held.next) return;
    const next = this.next(held.key);
    if (!next) {
      held.blocked = true;
      return;
    }
    const divider =
      this.isList && Math.abs(next[0] - this.current) > 1 ? this.wrapDividerHeight / this.layout.labelHeight : 0;
    if (this.isRowList && this.motion?.regained) this.blurRow(false);
    this.frame = undefined;
    this.move(next[0], next[1], held.key, held.advance(divider));
  }

  releaseKey(key?: string) {
    if (!this.held || (key && key !== this.held.key)) return;
    const now = performance.now();
    if (key) this.repeat(now);
    this.held = undefined;
    const motion = this.motion;
    if (!motion) return;
    if (motion.landed) this.settle();
    else {
      if (motion.pace !== 'step' && this.frame) {
        const step = this.isList ? this.listStepMs : 315;
        this.motion = new WebSGGridMotion(this.frame, motion.to, now, step, step, 'release');
      }
      this.schedule();
    }
  }

  private settle(interrupted = false) {
    const motion = this.motion;
    if (!motion) return;
    if (this.request !== undefined) cancelAnimationFrame(this.request);
    this.request = this.motion = this.frame = this.held = undefined;
    const row = this.current;
    const column = this.columns[row];
    if (this.isRowList && this.isFocused) {
      if (motion.vertical) {
        this.itemFocused = row;
        if (this.motion || row !== this.current) return;
        this.swapRow(row);
        this.scrollingStatus = false;
      }
      if (this.motion || row !== this.current) return;
      this.rowItemFocused = [row, column];
    }
    this.paint();
    if (!this.isRowList && this.isFocused) this.itemFocused = this.index;
    // Field observers run synchronously. Never close the next move if a
    // callback has already started one or redirected the selection.
    if (this.motion || row !== this.current || column !== this.columns[row]) return;
    if (this.scrollingStatus) this.scrollingStatus = false;
    if (this.motion) return;
    this.directions('none', 'none');
    if (interrupted) {
      this.axes(row, column);
      if (!this.isRowList && this.isFocused) this.itemFocused = this.index;
    }
  }

  private swapRow(row: number) {
    const prior = this.rowInFocus;
    const previous = this.rowCells;
    this.rowCells = new Set();
    const blur = () => {
      for (const cell of previous) cell.focus(false, false);
    };
    // The device walks rows in index order, including upward moves.
    if (prior < row) blur();
    this.paint(false, true);
    if (prior > row) blur();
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

  private next(key: string): [row: number, column: number, remaining: number] | undefined {
    const row = this.current;
    const col = this.columns[row];
    const vertical = key === 'up' || key === 'down';
    if (!vertical && key !== 'left' && key !== 'right') return;
    const step = key === 'down' || key === 'right' ? 1 : -1;
    const count = vertical ? this.rows.length : this.rows[row].cells.length;
    const horizontal = this.isRowList ? this.rowFocusAnimationStyle : this.horizFocusAnimationStyle;
    const style = vertical ? this.vertFocusAnimationStyle : horizontal;
    const wrap = style.toLowerCase().endsWith('wrap') && (vertical || !this.layout.fits(row));
    if (count < 2) return;
    let next = (vertical ? row : col) + step;
    if (wrap) next = (next + count) % count;
    if (next < 0 || next >= count) return;
    const remaining = wrap ? Infinity : step > 0 ? count - next - 1 : next;
    return vertical ? [next, this.destination(next), remaining] : [row, next, remaining];
  }

  handleKey(key: string, pressed = false): boolean {
    this.finishContent();
    if (this.current < 0) return false;
    if (key === 'OK') {
      this.settle(true);
      const col = this.columns[this.current];
      if (!(col >= 0)) return false;
      const selected = this.isRowList ? this.current : this.itemFocused;
      if (this.isRowList) this.rowItemSelected = [selected, col];
      return this.selectItem(selected);
    }
    if (this.held?.key === key) return true;
    const next = this.next(key);
    if (!next) return false;
    this.held = pressed ? new GridHold(key, this.isList, next[2], this.fixedTitles) : undefined;
    this.move(next[0], next[1], key);
    return true;
  }

  protected selectItem(index: number) {
    this.itemSelected = index;
    return true;
  }

  override localBoundingRect(): I2DRectangle {
    return this.layout.extent();
  }

  override boundingRect(): I2DRectangle {
    const rect = this.localBoundingRect();
    return rect.width || rect.height ? extent([rect], transform(this)) : rect;
  }

  override sceneBoundingRect(scene = this.getScene()): I2DRectangle {
    const rect = this.boundingRect();
    return rect.width || rect.height ? toAncestor(rect, this.getParent(), scene) : rect;
  }

  override ancestorBoundingRect(ancestor?: ISGROSGNode | null): I2DRectangle {
    const rect = this.boundingRect();
    return ancestor && (rect.width || rect.height) ? toAncestor(rect, this.getParent(), ancestor) : rect;
  }

  override sceneSubBoundingRect(part: string, scene = this.getScene()): I2DRectangle {
    return toAncestor(this.subBoundingRect(part), this, scene);
  }

  override ancestorSubBoundingRect(part: string, ancestor: ISGROSGNode): I2DRectangle {
    const rect = this.subBoundingRect(part);
    return ancestor ? toAncestor(rect, this, ancestor) : rect;
  }

  private rowTop(row: number) {
    const { tops } = this.layout;
    const wrap = this.isList && this.wrapRows && row < this.first ? tops[this.rows.length] + this.wrapDividerHeight : 0;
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
      const x = this.cellRect(this.current, this.columns[this.current]).x;
      return { x, y: this.rowTop(row), width: this.layout.width, height: this.layout.rowHeight(row) };
    }
    const column = focus ? this.columns[row] : this.isRowList ? Number(match?.[2]) : index % this.numColumns;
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

  private place() {
    const { maxRows, width, height } = this.layout;
    const style = this.vertFocusAnimationStyle.toLowerCase();
    const fixed = style.startsWith('fixed');
    this.first = Math.max(
      0,
      fixed ? this.current : Math.min(this.current, Math.max(this.first, this.current - maxRows + 1))
    );
    if (this.current >= 0) {
      if (this.isList && this.wrapRows)
        this.first = wrapIndex(this.current - (this.focusRow[0] || 0), this.rows.length);
      const row = this.current;
      this.firstColumns[row] = this.layout.firstColumn(row, this.columns[row], this.firstColumns[row]);
    }
    if (this.width !== width) this.width = width;
    if (this.height !== height) this.height = height;
  }

  private positionItems({ entering = false, defer = false, edit = false, binding = false } = {}) {
    this.place();
    const index = this.index;
    const cold = entering && !this.displayed.size;
    if (cold && !(binding && this.isRowList)) this.itemFocused = index;
    if (!this.motion && this.current >= 0)
      this.axes(this.current, this.isRowList ? this.currFocusColumn : this.columns[this.current]);
    if (entering && this.isRowList && this.current >= 0) {
      // Empty rows announce [row, -1] before binding the next row's cells.
      if (this.columns[this.current] >= 0) this.paint(false, true);
      this.rowItemFocused = [this.current, this.columns[this.current]];
    }
    if (!defer) this.paint(cold);

    if (!entering && index !== this.itemFocused && this.itemFocused >= 0) this.itemUnfocused = this.itemFocused;
    if (!cold && (index !== this.itemFocused || (!this.isRowList && (entering || edit)))) this.itemFocused = index;
    if (binding && this.isRowList) this.itemFocused = index;
    if (this.isRowList && !this.pendingContent) {
      const column = this.columns[this.current] ?? -1;
      if (this.rowItemFocused[0] !== this.current || this.rowItemFocused[1] !== column)
        this.rowItemFocused = [this.current, column];
    }
  }

  // Allow five windows of recent items. This is a browser memory budget,
  // independent of the device's speculative creation count.
  private get cacheFull() {
    return this.windowSize > 0 && this.realized.size >= 5 * this.windowSize;
  }

  // Keep the jump target and prefer recycling items that never received
  // focus. If every hidden item has been visited, reuse the oldest one.
  private recycle() {
    const target = this.rows[this.current]?.cells[this.columns[this.current]];
    let candidate: CollectionCell | undefined;
    for (const [cell, entry] of this.realized) {
      if (cell === target || cell.view.visible || this.displayed.has(cell.view)) continue;
      if (!entry.visited) {
        candidate = cell;
        break;
      }
      candidate ??= cell;
    }
    if (!candidate) return;
    this.realized.get(candidate)!.reset();
    this.realized.delete(candidate);
    if (this.rowCells.delete(candidate)) candidate.focus(false, false);
    return candidate.view;
  }

  private realize(r: number, c: number, slot: CellFactory, active: boolean) {
    const row = this.rows[r];
    const recycled = this.cacheFull ? this.recycle() : undefined;
    const cell = slot(this.layout.tracks[r].size(c), this.layout.itemHeight(r), active, recycled);
    row.cells[c] = cell;
    if (this.customCells) this.realized.set(cell, { reset: () => (row.cells[c] = slot), visited: false });
    return cell;
  }

  private warmNextPage(forward: boolean) {
    const { maxRows } = this.layout;
    const start = this.first + (forward ? maxRows : -maxRows);
    for (let r = Math.max(0, start); r < Math.min(this.rows.length, start + maxRows); r++) {
      const row = this.rows[r];
      for (let c = 0; c < row.cells.length; c++) {
        // Speculative work must never displace an existing item.
        if (this.cacheFull) return;
        const slot = row.cells[c];
        if (typeof slot === 'function') this.realize(r, c, slot, false).view.visible = false;
      }
    }
  }

  protected get standaloneLabelList() {
    return false;
  }

  protected paintWrappedTitle?(first: WebSGGroup | undefined, span: number): void;

  private showRing({ x, y, width, height }: I2DRectangle) {
    if (!this.drawFocusFeedback || !this.ring || width <= 0 || height <= 0) return;
    const style = this.ring.style;
    const poster = this.kind === 'postergrid';
    const { fhd } = this.layout;
    if (this.isList) {
      if (this.kind === 'labellist') this.ring.toggleAttribute('data-footprint', !this.isFocused);
      const edge = this.implicitPanel ? -4 : fhd ? 30 : 20;
      x -= edge;
      width += edge * 2;
      y -= this.implicitPanel ? 0 : 2;
      height += fhd ? 6 : 4;
    } else {
      // The measured outer edge includes both the stroke and the gap.
      // Keep that decoration out of the item and its reported bounds.
      const outset = poster ? (fhd ? 11 : 7) : fhd ? 12 : 15;
      x -= outset;
      y -= outset;
      width += 2 * outset;
      height += 2 * outset;
    }
    style.display = 'block';
    style.left = this.toCssPx(x) + 'px';
    style.top = this.toCssPx(y) + 'px';
    style.width = this.toCssPx(width) + 'px';
    style.height = this.toCssPx(height) + 'px';
  }

  paint(entering = false, deferItemFocus = false) {
    const { maxRows, width, tracks, tops, rowOffsets, labelHeight } = this.layout;
    const wrapRows = this.wrapRows;
    const fixedTitles = this.fixedTitles;
    let wrappedTitle: WebSGGroup | undefined;
    const wrapColumns = this.isRowList && this.rowFocusAnimationStyle.toLowerCase() === 'fixedfocuswrap';
    const previous = this.displayed;
    const headings = this.headings;
    this.displayed = new Map();
    this.headings = new Set();
    const frame = this.frame;
    const moving = frame && !this.motion?.regained;
    if (this.isRowList && !this.motion) this.rowInFocus = this.isFocused ? this.current : -1;
    const first = Math.floor(frame?.first ?? this.first);
    const start = this.rows.length ? wrapIndex(first, this.rows.length) : 0;
    const fraction = frame ? frame.first - first : 0;
    const extra = fraction > 0 && maxRows < this.rows.length ? 1 : 0;
    const divider = this.isList ? this.wrapDividerHeight : 0;
    const span = tops[this.rows.length] + divider;
    const pitch = tops[start + 1] - tops[start] + (start === this.rows.length - 1 ? divider : 0);
    const scroll = tops[start] + fraction * pitch;
    const cursor = frame ? wrapIndex(frame.row, this.rows.length) : this.current;
    const hide = (!this.isFocused && !this.standaloneLabelList) || !this.drawFocusFeedback || this.current < 0;
    if (hide && this.ring) this.ring.style.display = 'none';
    if (this.divider) {
      const y = span - scroll - divider / 2;
      const crossing = fixedTitles && fraction > 0;
      this.divider.hidden =
        !wrapRows || !divider || (!start && !crossing) || (fixedTitles && y < 0) || y > this.height + divider;
      if (!this.divider.hidden) {
        this.divider.style.top = this.toCssPx(y) + 'px';
        this.divider.style.zIndex = fixedTitles ? '1' : '';
        this.divider.style.insetInline = this.implicitPanel ? this.toCssPx(24) + 'px' : '';
      }
    }
    const labelTop = this.layout.heading(start);
    for (let offset = 0; offset < maxRows + extra; offset++) {
      const index = start + offset;
      if (index >= this.rows.length && !wrapRows) break;
      const r = index % this.rows.length;
      const row = this.rows[r];
      const y = tops[r] + (r < start ? span : 0) - scroll + labelTop;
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
      const rowActive = this.isFocused && r === (this.isRowList ? this.rowInFocus : this.current);
      const rowWeight = this.isFocused ? weight(r, cursor, this.rows.length) : 0;
      const track = tracks[r];
      const wrap = wrapColumns && !this.layout.fits(r);
      const scrolling = r === this.current && this.motion?.horizontal;
      const left = scrolling ? frame?.left : undefined;
      const focus = frame && (scrolling || !this.isRowList) ? wrapIndex(frame.column, track.count) : col;
      for (const { column: c, x } of track.visible(this.firstColumns[r], this.isRowList ? width : 0, wrap, left)) {
        const slot = row.cells[c];
        if (!slot) break;
        const active = !deferItemFocus && this.isFocused && !moving && r === this.current && c === col;
        const cell = typeof slot === 'function' ? this.realize(r, c, slot, entering && active) : slot;
        this.displayed.set(cell.view, cell);
        const [oldX, oldY] = cell.view.translation;
        if (oldX !== x || oldY !== y) cell.view.translation = [x, y];
        if (active || !cell.view.visible) {
          const entry = this.realized.get(cell);
          if (entry && active) entry.visited = true;
          if (entry && !cell.view.visible) {
            this.realized.delete(cell);
            this.realized.set(cell, entry);
          }
          if (!cell.view.visible) cell.view.visible = true;
        }
        if (cell.view.div) {
          const z = active || this.isList ? '1' : '';
          if (cell.view.div.style.zIndex !== z) cell.view.div.style.zIndex = z;
          if (this.kind === 'labellist') {
            const clip = y < 0 ? 'inset(' + this.toCssPx(-y) + 'px 0 0)' : '';
            if (cell.view.div.style.clipPath !== clip) cell.view.div.style.clipPath = clip;
          }
        }
        const percent =
          this.motion?.vertical && this.motion.horizontal && !this.isRowList
            ? (r === this.current && c === col) || (r === this.motion.from.row && c === this.motion.from.column)
              ? rowWeight
              : 0
            : rowWeight * weight(c, focus, track.count);
        cell.progress?.(percent < 0.05 ? 0 : percent, rowWeight);
        if (this.isRowList && rowActive) this.rowCells.add(cell);
        if (fixedTitles && frame && this.isFocused) {
          const distance = Math.abs(y - frame.ring.y);
          cell.focus(percent > 0.5, rowActive, distance);
          if (!offset && fraction && maxRows === this.rows.length) wrappedTitle = cell.view;
        } else cell.focus(this.kind === 'labellist' ? percent > 0.5 : active, rowActive);
      }
    }
    this.paintWrappedTitle?.(wrappedTitle, span);
    if (!this.motion && this.customCells) this.windowSize = Math.max(this.windowSize, this.displayed.size);
    for (const heading of headings) if (!this.headings.has(heading)) heading.visible = false;
    for (const [view, cell] of previous) {
      if (this.displayed.has(view)) continue;
      view.visible = false;
      cell.progress?.(0, 0);
      if (!this.isRowList || !this.motion) cell.focus(false, false);
    }
    if (!hide) {
      const rect = frame?.ring ?? this.cellRect(this.current, this.columns[this.current]);
      if (this.ring && (!rect.width || !rect.height)) this.ring.style.display = 'none';
      this.showRing(rect);
    }
  }
}
