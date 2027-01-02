import { WebSGGroup } from './WebSGGroup';
import { WebSGLabel } from './WebSGLabel';
import { perRow } from './WebSGGridLayout';
import { weight, wrapIndex } from './WebSGGridMotion';
import { SGHorizontalAlignment, type ISGNNode } from '../../common/sg-api';
import type { WebSGZoomRowList } from './WebSGZoomRowList';

// The language host creates custom components and supplies their own fields.
// Layout, focus, counters and the lifetime of visible slots belong to the node.
export interface ZoomRowHost {
  create(type: string, parent?: WebSGGroup): WebSGGroup;
  dispose(view: WebSGGroup): void;
  fields(view: WebSGGroup): ZoomCell;
  title(row: ISGNNode): string;
  watch(row: ISGNNode, update: () => void): () => void;
}

interface ZoomCell {
  index?: number;
  rowIndex?: number;
  itemContent?: ISGNNode;
  rowContent?: ISGNNode;
  width: number;
  height: number;
  translation: [number, number];
  rowFocusPercent?: number;
  rowHeightPercent?: number;
  rowHasFocus?: boolean;
  itemHasFocus?: boolean;
  zoomRowListHasFocus?: boolean;
  focusPercent?: number;
  rowCounterText?: string;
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
  position: number;
  direction: -1 | 0 | 1;
  wraps: boolean;
}

interface Cell {
  view: WebSGGroup;
  fields: ZoomCell;
}

function dispose(view: WebSGGroup) {
  for (const child of view.children) if (child instanceof WebSGGroup) dispose(child);
  view.unmount();
}

export class WebSGZoomRow {
  private readonly group: WebSGGroup;
  private readonly strip: WebSGGroup;
  private readonly label: WebSGLabel;
  private readonly counter: WebSGLabel;
  private readonly decoration?: ZoomCell;
  private readonly release?: () => void;
  private readonly cells = new Map<number, Cell>();
  private frame?: Frame;

  constructor(
    private readonly list: WebSGZoomRowList,
    private readonly data: ISGNNode & { title?: string },
    private readonly index: number,
    parent: HTMLElement
  ) {
    this.group = this.create('Group');
    parent.append(this.group.div!);
    this.strip = this.create('Group', this.group);
    this.label = this.create('Label', this.group) as WebSGLabel;
    this.counter = this.create('Label', this.group) as WebSGLabel;
    this.counter.horizAlign = SGHorizontalAlignment.Right;
    const name = perRow(list.rowDecorationComponentName, index, '');
    if (name) {
      const view = this.create(name, this.group);
      this.decoration = list.host?.fields(view) ?? view;
      this.decoration.rowContent = data;
    }
    this.release = list.host?.watch(data, () => list.paint());
  }

  private create(name: string, parent?: WebSGGroup) {
    if (this.list.host) return this.list.host.create(name, parent);
    const view =
      name === 'Group'
        ? new WebSGGroup()
        : name === 'Label'
          ? new WebSGLabel()
          : CreateObject<WebSGGroup>('roSGNode', name);
    if (parent) parent.appendChild(view);
    view.render();
    return view;
  }

  visibleIn(top: number) {
    return this.frame && !this.frame.parked && this.frame.y + this.frame.height > top;
  }

  setItemFocus(column: number, focused: boolean) {
    const item = this.cells.get(column)?.fields;
    if (item?.itemHasFocus !== undefined && item.itemHasFocus !== focused) item.itemHasFocus = focused;
  }

  private size(component: ZoomCell, frame: Frame, cell: boolean) {
    // Offscreen wrapped cells receive percentage and offset changes.
    // Commit their actual dimensions when they enter the clip.
    if (!cell) {
      if (component.height !== frame.height) component.height = frame.height;
    } else {
      const height = frame.parked ? frame.baseHeight : frame.itemHeight;
      if ((!frame.parked || !component.height) && component.height !== height) component.height = height;
      if ((!frame.parked || !component.width) && component.width !== frame.itemWidth) component.width = frame.itemWidth;
      if (component.translation[1] !== frame.itemY) component.translation = [0, frame.itemY];
    }
    if (component.rowFocusPercent !== undefined && component.rowFocusPercent !== frame.focus)
      component.rowFocusPercent = frame.focus;
    if (component.rowHeightPercent !== undefined && component.rowHeightPercent !== frame.zoom)
      component.rowHeightPercent = frame.zoom;
    if (component.rowHasFocus !== undefined && component.rowHasFocus !== frame.selected)
      component.rowHasFocus = frame.selected;
  }

  paint(frame: Frame) {
    const { list, data, index, label, counter, decoration } = this;
    const count = data.getChildCount();
    const style = this.group.div!.style;
    style.marginTop = frame.y + 'px';
    style.opacity = String(frame.opacity);
    const text = count ? frame.column + 1 + ' of ' + count : '';
    const display =
      perRow(list.showRowCounter, index, true) &&
      (list.showRowCounterForShortRows || count * frame.pitch > frame.width);
    const title = perRow(list.showRowTitle, index, true) ? (list.host?.title(data) ?? data.title ?? '') : '';
    if (label.text !== title) label.text = title;
    if (label.font !== list.rowTitleFont) label.font = list.rowTitleFont;
    if (counter.font !== list.rowCounterFont) counter.font = list.rowCounterFont;
    const [titleX, titleY] = perRow(list.rowTitleOffset, index, [0, 0]);
    const [x, y] = label.translation;
    if (x !== titleX || y !== titleY) label.translation = [titleX, titleY];
    const [width, counterY] = perRow(list.rowCounterOffset, index, [0, 0]);
    if (counter.width !== (width || frame.width)) counter.width = width || frame.width;
    if (counter.translation[1] !== counterY) counter.translation = [0, counterY];
    if (counter.opacity !== frame.focus) counter.opacity = frame.focus;
    if (counter.text !== (display ? text : '')) counter.text = display ? text : '';
    if (decoration) {
      this.size(decoration, frame, false);
      if (decoration.rowCounterText !== undefined) decoration.rowCounterText = text;
    }
    // An outgoing row can finish its horizontal step during a vertical
    // scroll. Preserve that final item flag until it owns focus again.
    const clear = !list.hasFocus() || (!!this.frame?.selected && !frame.selected);
    this.frame = frame;
    this.paintCells(frame, clear);
  }

  advance(position: number) {
    if (!this.frame) return undefined;
    this.frame.position = position;
    this.paintCells(this.frame, false, true);
    return this.frame.wraps ? undefined : position * this.frame.pitch;
  }

  private paintCells(frame: Frame, clearFocus: boolean, moving = false) {
    const { list, data, index } = this;
    if (!list.itemComponentName) return;
    const count = data.getChildCount();
    // Keep the outgoing cell until its last visible pixel, including when
    // crossing zero. A fractional first slot exposes one more cell at right.
    const offset = frame.wraps ? frame.position : 0;
    const slots = frame.pitch > 0 ? Math.ceil(frame.width / frame.pitch) : 0;
    const entering = frame.direction !== 0 && frame.wraps && count > slots;
    // Start loading a left neighbor on key-down. Waiting until the first
    // fractional frame leaves its newly exposed edge empty for one paint.
    const first = entering && frame.direction < 0 ? Math.ceil(offset) - 1 : Math.floor(offset);
    const length = slots ? Math.min(count, slots + Number(entering)) : 0;
    for (let slot = first; slot < first + length; slot++) {
      const column = wrapIndex(slot, count);
      let cell = this.cells.get(column);
      const bind = !moving || !cell;
      if (!cell) {
        const view = this.create(list.itemComponentName, this.strip);
        cell = { view, fields: list.host?.fields(view) ?? view };
        this.cells.set(column, cell);
        cell.fields.index = column;
        cell.fields.rowIndex = index;
      }
      const item = cell.fields;
      if (bind) {
        this.size(item, frame, true);
        const content = data.getChild(column);
        if (item.itemContent !== content) item.itemContent = content;
        if (item.zoomRowListHasFocus !== undefined && item.zoomRowListHasFocus !== list.hasFocus())
          item.zoomRowListHasFocus = list.hasFocus();
        if (frame.selected || clearFocus)
          this.setItemFocus(column, frame.selected && !frame.direction && column === frame.column);
      }
      if (item.focusPercent !== undefined) {
        const percent = frame.focus * weight(column, wrapIndex(frame.position, count), count);
        if (item.focusPercent !== percent) item.focusPercent = percent;
      }
      cell.view.div!.style.marginLeft = (slot - offset) * frame.pitch + 'px';
    }
    for (const [column, item] of this.cells) {
      if (count && column < count && wrapIndex(column - first, count) < length) continue;
      this.strip.removeChild(item.view);
      (list.host?.dispose ?? dispose)(item.view);
      this.cells.delete(column);
    }
  }

  dispose() {
    this.release?.();
    (this.list.host?.dispose ?? dispose)(this.group);
    this.group.div?.remove();
  }
}
