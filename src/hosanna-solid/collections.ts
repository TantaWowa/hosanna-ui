import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionEventType, ICollectionViewFocusIndicatorAppearance, VerticalFocusAnimationType,
  type ICollectionViewDataSourceItem, type ICollectionViewDataSourceRow,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { solidCollection, type SolidCellTemplate, type SolidRowFocus, withSolidRowFocus } from './SolidCollectionView';
import { hsView } from './bindings';
import { currentSolidHost } from './host';
import { useFocusable } from './navigation';
import { hsDictionary, hsInvoke, hsRead, type Child, type Component, type Props } from './properties';
import { batch, contextValue, createEffect, createSignal, onCleanup, solidValueEqual, untrack, withContext } from './solid';

type Item = IIdentifiable & { title?: string; audioGuideLabel?: string };
type Position = { rowId: string; row: number; index: number; item: Item };
type Card = ICollectionViewDataSourceItem & { value: Item };
type Row = ICollectionViewDataSourceRow<{ input: Item[] }, Card>;
type Declaration = { props: Props; grid: boolean };
type Jump = (rowId: string, itemId: string) => boolean;

/** Read native focus and OK selection independently of a recycled cell's lifetime. */
export function useCollection() {
  const [focused, setFocused] = createSignal<Position>();
  const [selected, setSelected] = createSignal<Position>();
  const owner: { jump?: Jump } = {};
  const jumpTo = (rowId: string, itemId: string) => {
    const jump = owner.jump;
    return jump ? jump(rowId, itemId) : false;
  };
  return { focused, selected, jumpTo, owner, setFocused, setSelected };
}

function declareRow(props: Props, grid: boolean): Child {
  const declarations = contextValue<Declaration[]>('collection-rows');
  if (!declarations) throw new Error('Shelf and Grid require a CollectionView');
  declarations.push({ props, grid });
  return undefined;
}

export function Shelf(props: Props) {
  return declareRow(props, false);
}

export function Grid(props: Props) {
  return declareRow(props, true);
}

// CollectionViewDataSource stamps its own content revision on update. Keep that
// bookkeeping off the app's objects, including items shared by several rows.
function makeCard(value: Item): Card {
  return { id: value.id, value, audioGuideLabel: value.audioGuideLabel ?? value.title };
}

function template(rowId: string, cell: Component): SolidCellTemplate<Card> {
  return input => {
    const props = input as unknown as Props;
    return hsView(cell, { rowId, focused: input.focused }, {
      ...props.hsBindings, item: () => hsRead<Card>(props, 'item').value, index: () => hsRead(props, 'col'),
    });
  };
}

function checkItems(items: Item[]) {
  // String keys in a BrightScript Set require a linear scan per lookup.
  const ids = hsDictionary();
  for (const item of items) {
    const key = '$' + (item.id ?? '');
    if (!item.id || ids[key]) throw new Error('Expected a unique, nonempty item id within each collection row');
    ids[key] = true;
  }
}

function createRow(declaration: Declaration, width: number, key: string): Row {
  const { props, grid } = declaration;
  const items = hsRead<Item[]>(props, 'items');
  checkItems(items);
  const size = hsRead<[number, number]>(props, 'cellSize');
  const columns = hsRead<number>(props, 'columns');
  if (grid && !(columns > 0 && columns === Math.floor(columns))) throw new Error('Grid requires a positive integer column count');
  const settings = {
    rowType: grid ? 'GridRow' : 'HorizontalRow', cellSettingsKey: key,
    cellSize: size, spacing: hsRead<number>(props, 'spacing') ?? 0, viewportWidth: width, floatingFocusAreaWidth: width,
    contentOffset: [0, 0] as [number, number], screenPosition: [0, 0] as [number, number],
  };
  return {
    id: hsRead(props, 'id'), data: { input: items }, items: items.map(makeCard), isHidden: items.length === 0,
    settings: grid ? { ...settings, numCols: columns } :
      withSolidRowFocus({ ...settings, height: size[1] }, hsRead<SolidRowFocus>(props, 'focus') ?? { animation: 'hybrid', entry: 'previous' }),
  };
}

// Each UpdateItem triggers a native row render. Replace the contents in one
// batch, advancing revisions for changed occupants whose IDs stay the same.
function replaceRowItems(source: CollectionViewDataSource, row: Row, items: Item[]) {
  const cards: Card[] = [];
  for (let i = 0; i < items.length; i++) {
    const previous = row.items[i];
    if (previous && solidValueEqual(previous.value, items[i])) cards.push(previous);
    else {
      const card = makeCard(items[i]);
      card.__hsVersion = (previous?.__hsVersion ?? -1) + 1;
      cards.push(card);
    }
  }
  source.removeItemsFromRow(row.id, 0, row.items.length - 1);
  source.appendItemsToRow(row.id, cards);
}

function updateRow(source: CollectionViewDataSource, row: Row, items: Item[]) {
  checkItems(items);
  row.data.input = items;
  const before = row.items.length;
  const count = Math.min(before, items.length);
  let changed = -1;
  for (let i = 0; i < count; i++) {
    if (solidValueEqual(row.items[i].value, items[i])) continue;
    if (changed !== -1) {
      replaceRowItems(source, row, items);
      return;
    }
    changed = i;
  }
  if (changed !== -1) source.updateItem(row.id, changed, makeCard(items[changed]));
  if (items.length > before) source.appendItemsToRow(row.id, items.slice(before).map(makeCard));
  if (items.length < before) source.removeItemsFromRow(row.id, items.length, before - 1);
  if ((before === 0) !== (items.length === 0)) source.ChangeRowHidden(row.id, items.length === 0);
}

function positionAt(rows: Row[], row: number, index: number): Position | undefined {
  if (row < 0 || index < 0) return undefined;
  const data = rows[row];
  const item = data?.items[index]?.value;
  if (item) return { row, rowId: data.id, index, item };
}

function restored(rows: Row[], previous?: Position): Position | undefined {
  if (!previous) return undefined;
  const row = rows[previous.row];
  const item = row.items[previous.index];
  if (item && solidValueEqual(item.value, previous.item)) return previous;
  const index = row.items.findIndex(entry => entry.id === previous.item.id);
  return positionAt(rows, previous.row, index);
}

/** Shelf and Grid are fixed row declarations. The existing SolidCell adapter
 * supplies their render roots, and the native collection receives input first. */
export function CollectionView(props: Props): Child {
  const mount = currentSolidHost()?.mountView;
  if (!mount) throw new Error('CollectionView requires a hosted SolidScreen');
  const declarations: Declaration[] = [];
  withContext('collection-rows', declarations, () => hsRead(props, 'children'));
  if (!declarations.length) throw new Error('CollectionView requires Shelf or Grid children');
  const id = hsRead<string>(props, 'id');
  const width = hsRead<number>(props, 'width');
  const height = hsRead<number>(props, 'height');
  const verticalFocus = hsRead<VerticalFocusAnimationType>(props, 'verticalFocus') ?? VerticalFocusAnimationType.Floating;
  const ids: string[] = [];
  const templates: Record<string, SolidCellTemplate<Card>> = {};
  const rows: Row[] = [];
  for (let i = 0; i < declarations.length; i++) {
    const key = 'solid.' + i;
    const row = createRow(declarations[i], width, key);
    // CollectionViewDataSource indexes row IDs in a case-insensitive Roku map.
    if (!row.id || ids.includes(row.id.toLowerCase())) throw new Error('Expected a unique, nonempty collection row id');
    ids.push(row.id.toLowerCase());
    templates[key] = template(row.id, hsRead(declarations[i].props, 'cell'));
    rows.push(row);
  }
  const source = new CollectionViewDataSource(rows);
  const controller = hsRead<ReturnType<typeof useCollection>>(props, 'controller') ?? useCollection();
  const { focused, selected, setFocused, setSelected, owner } = controller;
  if (owner.jump) throw new Error('A collection controller can only be mounted once');
  const lifetime: { view?: CollectionViewView; disposed?: boolean; updating?: boolean } = {};
  const publish = (value?: Position) => {
    if (lifetime.disposed) return;
    const previous = untrack(focused);
    if (previous && value && previous.row === value.row && previous.index === value.index) {
      if (solidValueEqual(previous.item, value.item)) return;
      if (previous.item.id === value.item.id) {
        setFocused(value);
        return;
      }
    }
    setFocused(value);
    if (value) hsInvoke(hsRead(props, 'onItemFocus'), [value]);
  };
  const focusId = hsRead(props, 'focusId') ?? id;
  const focus = useFocusable({ focusId });
  const element = mount(solidCollection<Card>({
    id, dataSource: source, translation: hsRead(props, 'translation') ?? [0, 0],
    viewportWidth: width, viewportHeight: height, floatingFocusAreaHeight: height,
    rowSpacing: hsRead(props, 'rowSpacing') ?? 0, clippingRect: [0, 0, width, height],
    verticalFocusAnimationType: verticalFocus,
    focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.None,
    onItemFocus: event => {
      if (!lifetime.updating && event.type === CollectionEventType.ItemFocused) {
        publish(positionAt(rows, event.rowIndex, event.itemIndex ?? -1));
      }
    },
    onItemSelected: event => {
      if (lifetime.disposed) return;
      const value = positionAt(rows, event.rowIndex, event.itemIndex ?? -1);
      if (value) {
        setSelected(value);
        hsInvoke(hsRead(props, 'onItemSelected'), [value]);
      }
    },
  }, templates), focus.isFocused, view => { lifetime.view = view as CollectionViewView; });
  const syncFocus = (target?: Position) => {
    const view = lifetime.view;
    if (!view) return;
    if (target && (view.focusedIndices[0] !== target.row || view.focusedIndices[1] !== target.index)) {
      if (!view.getRowForIndex(target.row)) view.applyStateChanges();
      view.jumpToRow(target.row, target.index);
    }
    publish(positionAt(rows, view.focusedIndices[0], view.focusedIndices[1]));
  };
  owner.jump = (rowId, itemId) => {
    const row = rows.findIndex(candidate => candidate.id === rowId);
    if (row === -1) return false;
    const index = rows[row].items.findIndex(item => item.id === itemId);
    if (index === -1) return false;
    syncFocus(positionAt(rows, row, index));
    const current = untrack(focused);
    return current?.row === row && current.index === index;
  };
  onCleanup(() => {
    lifetime.disposed = true;
    lifetime.view = undefined;
    owner.jump = undefined;
    setFocused(undefined);
    setSelected(undefined);
  });
  const defaultPosition = () => positionAt(rows, rows.findIndex(row => row.items.length > 0), 0);
  syncFocus(defaultPosition());
  createEffect(() => {
    const items = declarations.map(declaration => hsRead<Item[]>(declaration.props, 'items'));
    untrack(() => batch(() => {
      const before = focused();
      const chosen = selected();
      let changed = false;
      for (let i = 0; i < rows.length; i++) {
        if (solidValueEqual(rows[i].data.input, items[i])) continue;
        updateRow(source, rows[i], items[i]);
        changed = true;
      }
      if (!changed) return;
      lifetime.updating = true;
      source.applyUpdates();
      lifetime.updating = false;
      setSelected(restored(rows, chosen));
      // IDs are local to a row. If the last grid item disappears while
      // covered, clamp to its row before considering another row's focus.
      const view = lifetime.view;
      const native = before && view && positionAt(rows, view.focusedIndices[0], view.focusedIndices[1]);
      const target = restored(rows, before) ??
        (before && positionAt(rows, before.row, Math.min(before.index, rows[before.row].items.length - 1))) ?? native;
      syncFocus(target || defaultPosition());
    }));
  });
  return element;
}
