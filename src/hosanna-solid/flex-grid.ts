import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { createEffect, createMemo, createRoot, createSignal, onCleanup, untrack } from '@hs-src/hosanna-solid/solid';
import { hsClearTimeout, hsSetInterval, hsSetTimeout, hsView } from '@hs-src/hosanna-solid/bindings';
import { hsInvoke, hsRead, type Child, type Component, type Props, type Read } from '@hs-src/hosanna-solid/properties';
import { bubble, onPress, useFocusable } from '@hs-src/hosanna-solid/navigation';

type Position = { row: number; col: number };
type Cell = Position & { x: number; y: number; width: number; height: number; template: string; item?: GridItem };
type GridItem = Props & { cellWidth?: number; cellHeight?: number };
type Row = GridItem[];
type FocusAxis = { strategy?: string | { name?: string } };
type FocusOptions = { horizontal?: FocusAxis; vertical?: FocusAxis };
type PluginOptions = Props & { height?: number };
type Plugin = { kind: string; options: PluginOptions; init?: Read; Counter?: unknown };
type Layout = { focusOffset?: number; rowPitch?: number; getRowY?: (row: number) => number };

// Roku examples pass both named modes and strategy objects. BrightScript
// cannot compare an associative array with a string.
function strategyName(axis?: FocusAxis): string {
  const strategy = axis?.strategy;
  if (typeof strategy === 'string') return strategy;
  return strategy?.name ?? 'fixed';
}

export const fixedFocusStrategy = {
  name: 'fixed',
  computeScrollY: (state: Position, config: Layout) =>
    (config.focusOffset ?? 0) - (config.getRowY ? hsInvoke<number>(config.getRowY, [state.row]) : state.row * (config.rowPitch ?? 0)),
  computeFocusY: (_state: Position, config: Layout) => config.focusOffset ?? 0,
};
export const fixedFocusWrapStrategy = 'wrap';
export const floatingFocusStrategy = 'floating';
export const floatingFocusYStrategy = 'floating';

export function createFocusHighlightPlugin(options: Props = {}) {
  return { kind: 'highlight', options };
}

export function withZoomFocus(component: Component, options: Props) {
  return (props: Props) => {
    const scale = options.scale ?? options.focusScale ?? 1;
    return hsView('Group', { scaleRotateCenter: [hsRead<number>(props, 'width') / 2, hsRead<number>(props, 'height') / 2] }, {
      scale: () => hsInvoke(props.focused, []) ? [scale, scale] : [1, 1],
    }, () => hsInvoke(component, [props]));
  };
}

export function createPerfPlugin(options: Props): Plugin & { handle?: unknown } {
  // The SDK's JS transaction stream doesn't exist on the BrightScript path.
  return { kind: 'perf', options };
}

interface Slot<T = Cell> {
  node: ISGNNode;
  template: string;
  move: (cell: T) => void;
  release: () => void;
}

export function createPool(config: Props | ((template: string) => Props), options?: Props) {
  const slots: Slot[] = [];
  return { config, options, slots, dispose: () => {
    while (slots.length) {
      const slot = slots.pop();
      if (slot) clearSlot(slot);
    }
  } };
}

function clearSlot<T>(slot: Slot<T>) {
  const release = slot.release;
  const parent = slot.node.getParent();
  if (parent) parent.removeChild(slot.node);
  release();
}

function createSlot(owner: ISGNNode, data: Cell, renderer: Component, current: Read<Position>): Slot {
  return createRoot(dispose => {
    const [cell, move] = createSignal<Cell>(data);
    const focused = () => current().row === cell().row && current().col === cell().col;
    const props = { focused };
    const fields = {
      item: () => cell().item, row: () => cell().row, col: () => cell().col,
      width: () => cell().width, height: () => cell().height,
    };
    const node = hsView('Group', {}, { translation: () => [cell().x, cell().y] },
      () => hsView(renderer, props, fields)) as ISGNNode;
    owner.appendChild(node);
    return { node, template: data.template, move, release: dispose };
  });
}

function titleSlot(owner: ISGNNode, options: Props, row: number, y: number, current: Read<Position>, columns: (r: number) => number): Slot<{ y: number }> {
  return createRoot(dispose => {
    const [offset, moveTo] = createSignal(y);
    const context = {
      isFocused: () => current().row === row, column: () => current().col,
      numCols: () => hsInvoke(columns, [row]),
    };
    const node = hsView('Group', {}, { translation: () => [0, offset()] },
      () => hsInvoke(options.renderRowTitle, [row, context])) as ISGNNode;
    owner.appendChild(node);
    return { node, template: row.toString(), move: value => { moveTo(value.y); }, release: dispose };
  });
}

function at(value: number[] | undefined, index: number, fallback: number): number {
  if (!value || value[index] === undefined) return fallback;
  return value[index];
}

function rowsFrom(props: Props): Row[] | undefined {
  const value = hsRead<Row[] | Read<Row[]>>(props, 'rows');
  if (typeof value === 'function') return hsInvoke<Row[]>(value, []);
  return value;
}

function prepareGrid(config: Props) {
  const initial = hsRead<number[]>(config, 'initialFocus') ?? [0, 0];
  const [current, select] = createSignal<Position>({ row: initial[0], col: initial[1] });
  const [revision, refresh] = createSignal(0);
  const size = hsRead<number[]>(config, 'cellSize') ?? [200, 200];
  const spacing = hsRead<number[]>(config, 'cellSpacing') ?? [20, 20];
  const width = hsRead<number>(config, 'width') ?? 1920;
  const height = hsRead<number>(config, 'height') ?? 1080;
  const focus = hsRead<FocusOptions>(config, 'focus');
  const horizontal = strategyName(focus?.horizontal);
  const vertical = strategyName(focus?.vertical);
  const state = { count: hsRead<number>(config, 'numRows') ?? 0, heights: hsRead<number[]>(config, 'rowHeights'),
    first: 0, closed: false };
  const store = { rows: rowsFrom(config) ?? [] };
  const cellHeight = (r: number) => at(state.heights, r, size[1]);
  const cellWidth = (r: number) => at(hsRead<number[]>(config, 'rowCellWidths'), r, size[0]);
  const columns = (r: number) => at(hsRead(config, 'rowNumCols'), r, hsRead<number>(config, 'numCols') ?? store.rows[r]?.length ?? 0);
  const positions: number[] = [];
  positions[initial[0]] = initial[1];
  const jumpTo = (r: number, col: number, _animate?: boolean) => {
    if (state.closed || r < 0 || r >= state.count) return false;
    const length = columns(r);
    if (!length) return false;
    const c = Math.max(0, Math.min(length - 1, col));
    positions[r] = c;
    const old = current();
    if (old.row !== r || old.col !== c) select({ row: r, col: c });
    return true;
  };
  const pressed = (dy: number, dx: number, repeating: boolean) => {
    const old = current();
    let r = old.row + dy;
    while (dy !== 0 && r >= 0 && r < state.count && !columns(r)) r += dy;
    if (r < 0 || r >= state.count) {
      const edge = hsRead(config, 'onEdgeReached') ?? hsRead(config, 'onEdge');
      if (edge && !repeating) hsInvoke(edge, [dy < 0 ? 'top' : 'bottom']);
      return bubble;
    }
    const length = columns(r);
    let c = old.col + dx;
    // Fixed focus remembers each row independently. Floating focus follows the column.
    if (dy !== 0) c = Math.min(length - 1, positions[r] ?? (horizontal === 'floating' ? old.col : 0));
    if (horizontal === 'wrap' && length > 0) c = (c + length) % length;
    if (c < 0 || c >= length) {
      const edge = hsRead(config, 'onEdgeReached') ?? hsRead(config, 'onEdge');
      if (edge && !repeating) hsInvoke(edge, [dx < 0 ? 'left' : 'right']);
      return bubble;
    }
    jumpTo(r, c);
    return undefined;
  };
  const choose = () => {
    const cell = current();
    hsInvoke(hsRead(config, 'onItemSelected'), [cell.row, cell.col, store.rows[cell.row]?.[cell.col]]);
  };
  // Repeat logical steps with SceneGraph timers. A press which bubbles to a
  // different focus target must never arm a timer waiting for a lost release.
  const smooth = hsRead<boolean>(config, 'smoothScroll');
  const timing = hsRead<{ holdDelay?: number; msPerStep?: number }>(config, 'smoothScrollConfig');
  const hold: { key?: string; timer?: ISGNNode } = {};
  const cancelHold = () => {
    if (hold.timer) hsClearTimeout(hold.timer);
    hold.timer = undefined;
    hold.key = undefined;
  };
  const direction = (key: string, dy: number, dx: number) => (down: boolean) => {
    if (!down) {
      if (hold.key === key) cancelHold();
      return undefined;
    }
    if (hold.key === key) return undefined;
    cancelHold();
    const declined = pressed(dy, dx, false);
    if (declined || !smooth || state.closed) return declined;
    hold.key = key;
    const repeatStep = () => {
      if (hold.key === key && pressed(dy, dx, true)) cancelHold();
    };
    hold.timer = hsSetTimeout(() => {
      repeatStep();
      if (hold.key === key) hold.timer = hsSetInterval(repeatStep, timing?.msPerStep ?? 333);
    }, timing?.holdDelay ?? 400);
    return undefined;
  };
  const onKey: Props = {
    up: direction('up', -1, 0), down: direction('down', 1, 0),
    left: direction('left', 0, -1), right: direction('right', 0, 1), OK: onPress(choose),
  };
  const additional = hsRead<string[]>(config, 'handleAdditionalKeyEvents') ?? [];
  const additionalHandler = (key: string) => (press: boolean) => {
    hsInvoke(hsRead(config, 'onUnhandledAdditionalKey'), [key, press]);
  };
  for (let i = 0; i < additional.length; i++) {
    const key = additional[i];
    if (!onKey[key]) onKey[key] = additionalHandler(key);
  }
  const focusable = useFocusable({ focusId: hsRead(config, 'focusId'), onKey, onFocusLost: cancelHold });
  const plugins: Plugin[] = hsRead<Plugin[]>(config, 'plugins') ?? [];
  const adornments: Record<string, PluginOptions> = {};
  for (let i = 0; i < plugins.length; i++) {
    const plugin = plugins[i];
    if (plugin?.kind) adornments[plugin.kind] = plugin.options;
    if (plugin?.init && plugin.Counter) {
      hsInvoke(plugin.init, [{ focus: { row: () => current().row, col: () => current().col } }]);
    }
  }
  const slots: Slot[] = [];
  const titles: Slot<{ y: number }>[] = [];
  const element = hsView('Group', { id: hsRead(config, 'id'), translation: hsRead(config, 'translation') }) as ISGNNode;
  const titleGap = adornments.title?.height ?? 0;
  const extra = adornments.details?.height ?? 0;
  const [cursor, change] = createSignal<{ x: number; y: number; width: number; height: number; item?: GridItem }>({ x: 0, y: 0, width: size[0], height: size[1] });
  // Grids without a highlight plugin paint focus inside the cell template.
  // A default filled rectangle would obscure text on transparent cells.
  const frame = adornments.highlight ? hsView('Group', {}, {
    visible: () => {
      const visible = adornments.highlight?.visible;
      if (typeof visible === 'function') return hsInvoke(visible, []);
      return hsInvoke(focusable.isFocused, []);
    },
    translation: () => [cursor().x, cursor().y],
  }, () => {
    const w = createMemo(() => cursor().width);
    const h = createMemo(() => cursor().height);
    const renderer = adornments.highlight?.render;
    if (renderer) return hsInvoke(renderer, [{ width: w, height: h }]);
    return hsView('Rectangle', { color: '0xFFFFFFFF', translation: [-6, -6] },
      { width: () => w() + 12, height: () => h() + 12 });
  }) as ISGNNode : undefined;
  if (adornments.details) {
    const details = hsView('Group', {}, {
      visible: () => cursor().item !== undefined, translation: () => [0, cursor().y + cursor().height],
    }, () => hsInvoke(adornments.details.render, [{
      item: () => cursor().item, focusedRow: () => current().row, focusedCol: () => current().col,
    }])) as ISGNNode;
    element.appendChild(details);
  }
  if (frame) element.appendChild(frame);
  const place = (index: number, data: Cell) => {
    const existing = slots[index];
    if (existing && existing.template === data.template) {
      const move = existing.move;
      move(data);
      return;
    }
    if (existing) clearSlot(existing);
    const renderer = data.template === 'hsEmpty' ? (props: Props) => hsInvoke<Child>(adornments.placeholder.renderEmptyPlaceholder, [{
      width: () => hsRead<number>(props, 'width'), height: () => hsRead<number>(props, 'height'),
    }]) : hsInvoke<Component>(hsRead(config, 'getCellComponent'), [data.template]);
    slots[index] = createSlot(element, data, renderer, current);
  };
  const sync = () => {
    if (state.closed) return;
    const selection = current();
    const rows = store.rows;
    const maxRow = state.count;
    let first = selection.row;
    let y = 0;
    if (vertical === 'floating') {
      let used = cellHeight(first);
      while (first > 0 && first > state.first && used + cellHeight(first - 1) + spacing[1] <= height) {
        first -= 1;
        used += cellHeight(first) + spacing[1];
      }
    }
    state.first = first;
    let index = 0;
    let titleIndex = 0;
    for (let r = first; r < maxRow && y < height && index < 120; r += 1) {
      if (titleGap) {
        const title = titles[titleIndex];
        if (title && title.template === r.toString()) {
          const move = title.move;
          move({ y });
        } else {
          if (title) clearSlot(title);
          titles[titleIndex] = titleSlot(element, adornments.title, r, y, current, columns);
        }
        y += titleGap;
        titleIndex++;
      }
      const rowHeight = Math.max(1, cellHeight(r));
      const span = Math.max(1, cellWidth(r));
      const len = columns(r);
      let firstCol = r === selection.row ? selection.col : positions[r] ?? 0;
      if (horizontal === 'floating') {
        const visible = Math.max(1, Math.floor((width + spacing[0]) / (span + spacing[0])));
        firstCol = Math.max(0, firstCol - visible + 1);
      }
      let x = 0;
      for (let c = firstCol; c < len && x < width && index < 120; c += 1) {
        const item = rows[r]?.[c];
        const w = item?.cellWidth ?? at(hsRead<number[]>(config, 'colWidths'), c, span);
        const h = item?.cellHeight ?? rowHeight;
        const template = item === undefined && adornments.placeholder ? 'hsEmpty' :
          hsInvoke<string>(hsRead(config, 'getCellTemplateId'), [item, r, c]) ?? 'default';
        const cell = { x, y, row: r, col: c, width: w, height: h, item, template };
        if (selection.row === r && selection.col === c) change(cell);
        place(index, cell);
        x += w + spacing[0];
        index++;
      }
      y += rowHeight + spacing[1] + (selection.row === r ? extra : 0);
    }
    while (titles.length > titleIndex) {
      const title = titles.pop();
      if (title) clearSlot(title);
    }
    while (slots.length > index) {
      const last = slots.pop();
      if (last) clearSlot(last);
    }
  };
  createEffect(() => {
    current();
    revision();
    const supplied = rowsFrom(config);
    if (supplied) store.rows = supplied;
    untrack(sync);
  });
  const onFocusChanged = hsRead(config, 'onFocusChanged');
  if (onFocusChanged) createEffect(() => {
    const { row, col } = current();
    untrack(() => hsInvoke(onFocusChanged, [row, col, store.rows[row]?.[col]]));
  });
  const invalidate = () => refresh(previous => previous + 1);
  const updateRows = (start: number, rows: Row[]) => {
    for (let i = 0; i < rows.length; i++) store.rows[start + i] = rows[i];
    invalidate();
  };
  const setNumRows = (n: number) => { state.count = n; invalidate(); };
  const setRowHeights = (values: number[]) => { state.heights = values; invalidate(); };
  const resetRowPosition = (r: number) => { positions[r] = 0; invalidate(); };
  const handleRef = hsRead(config, 'gridHandleRef');
  const dispose = () => {
    if (state.closed) return;
    state.closed = true;
    cancelHold();
    hsInvoke(handleRef, [undefined]);
    while (titles.length) {
      const title = titles.pop();
      if (title) clearSlot(title);
    }
    while (slots.length) {
      const slot = slots.pop();
      if (slot) clearSlot(slot);
    }
  };
  onCleanup(dispose);
  const handle = { element, store, jumpTo, updateRows, setNumRows, setRowHeights, resetRowPosition, dispose,
    focusedRow: () => current().row, focusedCol: () => current().col };
  hsInvoke(handleRef, [handle]);
  return handle;
}

export function createFlexGrid(config: Props) {
  return untrack(() => prepareGrid(config));
}

export function defineFlexGrid() {
  return (config: Props) => createFlexGrid(config).element;
}

export function matchRow(index: number) {
  return (row: number) => row === index;
}

export function matchRowWhen(predicate: (row: number) => boolean) {
  return predicate;
}

export function createPinnedFocusXExtension(matches: (row: number) => boolean, offset: number) {
  return { matches, offset };
}

export function composeHorizontalStrategy(base: unknown, extensions: unknown[], options: Props) {
  return { base, extensions, name: options.name };
}

export function createRowTitlePlugin(options: Props) {
  return { kind: 'title', options };
}
export function createBobPlugin(options: Props) {
  return { kind: 'details', options };
}
export function createEmptyPlaceholderPlugin(options: Props) {
  return { kind: 'placeholder', options };
}
export function createRowBackdropPlugin(options: Props) {
  return { kind: 'backdrop', options };
}
export function createRowCardsClipPlugin(options: Props) {
  const wrapRowCards = (row: number, children: Child) => hsView('Group', {}, {
    clippingRect: () => hsInvoke(options.getClipRect, [row]),
  }, () => children);
  return { kind: 'clip', options, wrapRowCards };
}
export function createSmoothScrollBridgePlugin() {
  return { kind: 'smooth' };
}
export function isGridSmoothScrolling(grid: Props) {
  return !!grid?.scrolling;
}
