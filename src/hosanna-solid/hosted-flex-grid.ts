import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionEventType, ICollectionViewFocusIndicatorAppearance, RowFocusAnimationStrategy, VerticalFocusAnimationType,
  type ICollectionViewDataSourceRow,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { solidCollection, type SolidCellTemplate } from './SolidCollectionView';
import { hsView } from './bindings';
import { currentSolidHost } from './host';
import { bubble, useFocusable, type HostedNavigation } from './navigation';
import { hsInvoke, hsRead, type Child, type Component, type Props, type Read } from './properties';
import { contextValue, createEffect, createMemo, createSignal, onCleanup, solidValueEqual, untrack, withContext } from './solid';

// Only hst's hosted import path uses these identities. A custom strategy with
// the same name cannot silently turn into a standard CollectionView row.
export const fixedFocusStrategy = { name: 'fixed' };
export const floatingFocusStrategy = { name: 'floating' };
export const floatingFocusYStrategy = { name: 'floatingY' };

type Pair = [number, number];
interface GridOwner {
  view?: CollectionViewView;
  disposed?: boolean;
  declared?: Pair;
  applied?: Pair;
  waiting?: Pair;
  command?: Pair;
  navigated?: boolean;
}

function matches(pair: Pair | undefined, row: number, col: number) {
  return pair?.[0] === row && pair?.[1] === col;
}

type Axis = { strategy: unknown; options?: { focusOffset?: number } };
type Row = unknown[] | undefined;
type Card = { id: string; cellSettingsKey: string; value: unknown };
type Shelf = ICollectionViewDataSourceRow<unknown, Card>;
type Highlight = { render?: Component; layer?: string; visible?: Read<boolean>; color?: string; renderNode?: boolean; hideOnSmoothScroll?: boolean };

const highlightPlugin = {};

export function createFocusHighlightPlugin(options: Highlight = {}) {
  return { kind: highlightPlugin, options };
}

function unsupported(feature: string): never {
  throw new Error('Hosted FlexGrid does not support ' + feature);
}

function resolve<T>(value: T | Read<T>): T {
  return typeof value === 'function' ? hsInvoke<T>(value, []) : value;
}

function getHighlight(config: Props): Highlight | undefined {
  const plugins = hsRead<{ kind?: object; options?: Highlight }[]>(config, 'plugins');
  if (!plugins?.length) return undefined;
  if (plugins.length !== 1 || !solidValueEqual(plugins[0].kind, highlightPlugin) || !plugins[0].options) {
    unsupported('custom or multiple plugins. Use createFocusHighlightPlugin');
  }
  const highlight = plugins[0].options;
  if (highlight.hideOnSmoothScroll) unsupported('hideOnSmoothScroll');
  return highlight.renderNode === false ? undefined : highlight;
}

// The same reactive root as the pooled SolidCell owns the occupant and its
// decoration. No renderer, focus cursor or frame timer sits beside the row.
function cardTemplate(component: Component, gridKey: object, highlight?: Highlight): SolidCellTemplate<Card> {
  return input => withContext('flex-grid-cell', true, () => {
    const props = input as unknown as Props;
    const lifetime = { active: true };
    onCleanup(() => { lifetime.active = false; });
    const focused = input.focused;
    const visible = highlight?.visible;
    const showHighlight = () => focused() && (!visible || visible());
    const width = () => hsRead<number>(props, 'width');
    const height = () => hsRead<number>(props, 'height');
    const row = () => hsRead<number>(props, 'row');
    const cell = hsView(component, {
      focused, gridKey, isActive: () => lifetime.active,
      setKeyDelegate: () => unsupported('nested grid key delegates'),
      setFocusBoundary: () => unsupported('nested grid focus boundaries'),
    }, { ...props.hsBindings, item: () => hsRead<Card>(props, 'item').value });
    if (!highlight) return cell;
    const frame = hsView('Show', {}, { when: showHighlight }, () => {
      if (highlight.render) return hsInvoke<Child>(highlight.render, [{ width, height, focusedRow: row }]);
      return hsView('rectangle', { color: highlight.color ?? '0xCC0000AA' }, { width, height });
    });
    return highlight.layer === 'back' ? [frame, cell] : [cell, frame];
  });
}

function mountGrid(config: Props) {
  const mount = currentSolidHost()?.mountView;
  if (!mount) throw new Error('Hosted FlexGrid requires a SolidScreen');
  const focusId = hsRead(config, 'focusId');
  if (!focusId || contextValue<boolean>('flex-grid-cell') === true) unsupported('nested or bare grids. Supply a top-level focusId');
  if (hsRead(config, 'pool')) unsupported('shared pools');
  for (const option of ['colWidths', 'poolBuffer', 'viewportBuffer', 'debugViewport', 'debugViewportColor', 'captureKeyPress']) {
    if (hsRead(config, option)) unsupported(option);
  }
  const align = hsRead<string>(config, 'cellVAlign');
  if (align && align !== 'top') unsupported('cellVAlign ' + align);
  const focus = hsRead<{ horizontal: Axis; vertical: Axis }>(config, 'focus');
  const floatingX = solidValueEqual(focus.horizontal.strategy, floatingFocusStrategy);
  const floatingY = solidValueEqual(focus.vertical.strategy, floatingFocusYStrategy);
  if (!floatingX && !solidValueEqual(focus.horizontal.strategy, fixedFocusStrategy)) unsupported('custom horizontal strategies');
  if (!floatingY && !solidValueEqual(focus.vertical.strategy, fixedFocusStrategy)) unsupported('custom vertical strategies');
  const highlight = getHighlight(config);
  const size = hsRead<Pair>(config, 'cellSize');
  const spacing = hsRead<Pair>(config, 'cellSpacing') ?? [20, 20];
  const width = hsRead<number>(config, 'width') ?? 1920;
  const height = hsRead<number>(config, 'height') ?? 1080;
  const columns = hsRead<number>(config, 'numCols');
  const rowColumns = hsRead<number[]>(config, 'rowNumCols');
  const rowHeights = hsRead<number[]>(config, 'rowHeights');
  const rowWidths = hsRead<number[]>(config, 'rowCellWidths');
  const rowGaps = hsRead<number[]>(config, 'rowHGap');
  const smooth = hsRead<boolean>(config, 'smoothScroll');
  const timing = hsRead<{ holdDelay?: number; msPerStep?: number; focusSettleEase?: string }>(config, 'smoothScrollConfig');
  if (timing?.focusSettleEase && timing.focusSettleEase !== 'linear') unsupported('custom scroll easing');
  if (timing?.holdDelay !== undefined && timing.holdDelay !== 500) {
    console.warn('Hosted FlexGrid uses the Hosanna remote hold threshold (500 ms) instead of holdDelay', timing.holdDelay);
  }
  const templateId = hsRead(config, 'getCellTemplateId');
  const getComponent = hsRead(config, 'getCellComponent');
  const gridKey = {};
  const templates: Record<string, SolidCellTemplate<Card>> = {};
  const makeCard = (row: number, col: number, value: unknown): Card => {
    const key = hsInvoke<string>(templateId, [value, row]) ?? 'default';
    const style = 'grid.' + key;
    if (!templates[style]) templates[style] = cardTemplate(hsInvoke<Component>(getComponent, [key]), gridKey, highlight);
    return { id: row + '-' + col, value, cellSettingsKey: style };
  };
  const count = (index: number, row: Row) => {
    const maximum = rowColumns?.[index] ?? columns;
    return Math.min(maximum, row?.length ?? maximum);
  };
  const shelf = (index: number, row: Row): Shelf => {
    const h = rowHeights?.[index] ?? size[1];
    const items: Card[] = [];
    const length = count(index, row);
    for (let col = 0; col < length; col++) items.push(makeCard(index, col, row?.[col]));
    return {
      id: 'shelf' + index, data: {}, items, isHidden: !length,
      settings: {
        rowType: 'HorizontalRow', height: h, cellSize: [rowWidths?.[index] ?? size[0], h],
        cellSettingsKey: 'grid.default', useMixedCellStyleKeys: true, spacing: rowGaps?.[index] ?? spacing[0],
        viewportWidth: width, floatingFocusAreaWidth: width,
        contentOffset: [focus.horizontal.options?.focusOffset ?? 0, 0],
        screenPosition: [0, focus.vertical.options?.focusOffset ?? 0],
        focusSettings: { horizAnimSettings: floatingX ? RowFocusAnimationStrategy.Floating : RowFocusAnimationStrategy.Fixed, canLongPress: !!smooth },
      },
    };
  };

  const supplied = () => resolve(hsRead<Row[] | Read<Row[]>>(config, 'rows'));
  const first = hsRead<number>(config, 'rowsStartIndex') ?? 0;
  const initial = supplied();
  const store = { rows: [] as Row[], version: 0 };
  const shelves: Shelf[] = [];
  const total = hsRead<number>(config, 'numRows');
  for (let i = 0; i < total; i++) {
    const data = i >= first ? initial?.[i - first] : undefined;
    store.rows.push(data);
    shelves.push(shelf(i, data));
  }
  const source = new CollectionViewDataSource(shelves);
  const owner: GridOwner = {};
  const [position, select] = createSignal<Pair>([-1, -1]);
  const [version, revise] = createSignal(0);
  const focusedRow = createMemo(() => position()[0]);
  const focusedCol = createMemo(() => position()[1]);
  const focusedItem = createMemo(() => {
    version();
    return store.rows[focusedRow()]?.[focusedCol()];
  });
  const change = (row: number, col: number) => {
    if (owner.disposed || row < 0 || col < 0) return;
    const previous = untrack(position);
    if (matches(previous, row, col)) return;
    // A viewer who moved while a requested row was loading owns the new
    // position. Do not pull them back when that row eventually arrives.
    if (owner.declared && !matches(owner.command, row, col)) owner.navigated = true;
    owner.command = undefined;
    select([row, col]);
    hsInvoke(hsRead(config, 'onFocusChanged'), [row, col, store.rows[row]?.[col]]);
  };

  // These keys reach the SDK boundary only when CollectionView declines
  // movement. Never repeat or move a selection in the adapter.
  const edge = (side: string) => (pressed: boolean) => {
    if (pressed) hsInvoke(hsRead(config, 'onEdgeReached'), [side]);
    return hsRead(config, 'declineUnhandledNavigation') ? bubble : undefined;
  };
  const onKey: Props = { left: edge('left'), right: edge('right'), up: edge('top'), down: edge('bottom') };
  const extra = hsRead<string[]>(config, 'handleAdditionalKeyEvents') ?? [];
  const additional = (key: string) => (press: boolean) => hsInvoke(hsRead(config, 'onUnhandledAdditionalKey'), [key, press]);
  for (let i = 0; i < extra.length; i++) {
    const key = extra[i];
    if (!onKey[key] && key !== 'OK') onKey[key] = additional(key);
  }
  const navigation = contextValue<HostedNavigation>('hosted-navigation');
  const branch = useFocusable({ focusId, onKey });
  const element = mount(solidCollection<Card>({
    id: hsRead<string>(config, 'id') ?? source.id,
    dataSource: source, translation: hsRead(config, 'translation') ?? [0, 0],
    ...(hsRead(config, 'enableClipping') ? { clippingRect: [0, 0, width, height] as [number, number, number, number] } : {}),
    viewportWidth: width, viewportHeight: height, floatingFocusAreaHeight: height, rowSpacing: spacing[1],
    verticalFocusAnimationType: floatingY ? VerticalFocusAnimationType.Floating : VerticalFocusAnimationType.Fixed,
    focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.None,
    fastScrollDuration: smooth ? timing?.msPerStep ?? 333 : 100,
    onItemFocus: event => {
      if (event.type === CollectionEventType.ItemFocused && event.itemIndex !== undefined) change(event.rowIndex, event.itemIndex);
    },
    onItemSelected: event => {
      const row = event.rowIndex;
      const col = event.itemIndex ?? -1;
      const handled = hsInvoke(hsRead(config, 'onItemSelected'), [row, col, store.rows[row]?.[col]]);
      if (!handled) hsInvoke(navigation?.root, ['OK', true]);
    },
  }, templates), branch.isFocused, view => { owner.view = view as CollectionViewView; });

  const publish = () => {
    source.applyUpdates();
    store.version++;
    revise(store.version);
  };
  const updateRows = (start: number, rows: Row[]) => {
    if (owner.disposed) return;
    let changed = false;
    for (let i = 0; i < rows.length; i++) {
      const index = start + i;
      const row = rows[i];
      const target = source.getRow(index) as Shelf;
      if (!target || solidValueEqual(store.rows[index], row)) continue;
      changed = true;
      store.rows[index] = row;
      const length = count(index, row);
      const before = target.items.length;
      const added: Card[] = [];
      for (let col = 0; col < length; col++) {
        const value = row?.[col];
        if (col >= before) added.push(makeCard(index, col, value));
        else if (!solidValueEqual(target.items[col].value, value)) source.updateItem(target.id, col, makeCard(index, col, value));
      }
      if (added.length) source.appendItemsToRow(target.id, added);
      if (length < before) source.removeItemsFromRow(target.id, length, before - 1);
      if ((length === 0) !== (before === 0)) source.ChangeRowHidden(target.id, !length);
    }
    if (changed) publish();
  };
  const setNumRows = (amount: number) => {
    if (owner.disposed || amount < 0 || amount === store.rows.length) return;
    while (store.rows.length > amount) {
      store.rows.pop();
      source.removeRow('shelf' + store.rows.length);
    }
    const added: Shelf[] = [];
    while (store.rows.length < amount) {
      added.push(shelf(store.rows.length, undefined));
      store.rows.push(undefined);
    }
    if (added.length) source.appendRows(added);
    publish();
  };
  const allowEmpty = () => resolve(hsRead<boolean | Read<boolean>>(config, 'allowJumpOnEmpty'));
  const clampCol = (row: number, col: number) => Math.max(0, Math.min(col, count(row, store.rows[row]) - 1));
  const jumpTo = (row: number, column: number, animate?: boolean) => {
    const view = owner.view;
    if (!view || row < 0 || row >= store.rows.length) return false;
    const col = clampCol(row, column);
    if (!allowEmpty()) {
      for (let i = 0; i <= row; i++) {
        if (store.rows[i] === undefined) {
          if (!matches(owner.waiting, row, col)) {
            owner.waiting = [row, col];
            hsInvoke(hsRead(config, 'onJumpToDataNeeded'), [row, col]);
          }
          return false;
        }
      }
    }
    if (!count(row, store.rows[row])) return false;
    // A declarative initial target can be ready before the first app tick
    // commits the CollectionView data source. Flush that pending state once.
    if (!view.getRowForIndex(row)) view.applyStateChanges();
    if (!view.getRowForIndex(row)) return false;
    owner.waiting = undefined;
    owner.command = [row, col];
    if (animate !== false && Math.abs(view.focusedIndices[0] - row) <= 1) view.scrollToRow(row, col);
    else {
      view.jumpToRow(row, col);
      change(view.focusedIndices[0], view.focusedIndices[1]);
    }
    return true;
  };
  const handle = {
    element, store, focusedRow, focusedCol, focusedItem, jumpTo, updateRows, setNumRows,
    forwardKeyEvent: () => unsupported('nested grids and forwarded keys'),
    setRowHeight: () => unsupported('changing row heights after mounting'),
    setRowHeights: () => unsupported('changing row heights after mounting'),
    setRowGeometry: () => unsupported('changing row geometry after mounting'),
    resetRowPosition: () => unsupported('resetRowPosition'),
  };
  const ref = hsRead(config, 'gridHandleRef');
  onCleanup(() => {
    owner.disposed = true;
    owner.view = undefined;
    hsInvoke(ref, [undefined]);
  });
  hsInvoke(ref, [handle]);
  if (owner.view) change(owner.view.focusedIndices[0], owner.view.focusedIndices[1]);
  createEffect(() => {
    const rows = supplied();
    const start = hsRead<number>(config, 'rowsStartIndex') ?? 0;
    if (rows) untrack(() => updateRows(start, rows));
  });
  createEffect(() => {
    const target = resolve(hsRead<Pair | Read<Pair>>(config, 'jumpTo')) ?? hsRead<Pair>(config, 'initialFocus');
    if (!target) return;
    version();
    allowEmpty();
    const [row, column] = target;
    if (!matches(owner.declared, row, column)) {
      owner.declared = [row, column];
      owner.navigated = false;
    }
    // Data can arrive late, be empty, or clamp the requested column. Only
    // deduplicate a successful declarative jump to the resolved destination.
    const col = clampCol(row, column);
    if (owner.navigated || matches(owner.applied, row, col)) return;
    if (untrack(() => jumpTo(row, col, !!owner.applied))) owner.applied = [row, col];
  });
  return handle;
}

export function createFlexGrid(config: Props) {
  return untrack(() => mountGrid(config));
}

export function defineFlexGrid() {
  return (config: Props) => createFlexGrid(config).element;
}
