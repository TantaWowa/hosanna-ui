import type { JSX } from '@roku-sdk/solid/jsx-runtime';
import type { FocusId } from './focus';

/** IDs are stable across replacements and unique within a row. */
export interface CollectionItem {
  readonly id: string;
}

/** Row and item indices are zero-based. A grid uses the flat index in its items array. */
export interface CollectionPosition<T extends CollectionItem> {
  readonly rowId: string;
  readonly row: number;
  readonly index: number;
  readonly item: T;
}

export interface CollectionCellProps<T extends CollectionItem> extends CollectionPosition<T> {
  readonly width: number;
  readonly height: number;
  focused(): boolean;
}

export interface CollectionController<T extends CollectionItem> {
  /** Current logical focus, retained when the screen is covered. */
  focused(): CollectionPosition<T> | undefined;
  /** Last item chosen with OK. Cleared when removed or unmounted. */
  selected(): CollectionPosition<T> | undefined;
  /** Move the native control immediately. Missing IDs or an unmounted view return false. */
  jumpTo(rowId: string, itemId: string): boolean;
}

/** Create one controller per CollectionView and pass it as the controller prop. */
export declare function useCollection<T extends CollectionItem>(): CollectionController<T>;

/** Declare a fixed set of Shelf and Grid children. The native CollectionView owns remote input and recycling. */
export declare function CollectionView<T extends CollectionItem>(props: {
  id: string;
  /** Identity in the surrounding focus boundary. Defaults to the collection's id. */
  focusId?: FocusId;
  controller?: CollectionController<T>;
  width: number;
  height: number;
  translation?: [number, number];
  rowSpacing?: number;
  verticalFocus?: 'floating' | 'hybrid' | 'fixed';
  onItemFocus?: (position: CollectionPosition<T>) => void;
  onItemSelected?: (position: CollectionPosition<T>) => void;
  children: JSX.Element;
}): JSX.Element;

export interface CollectionRowProps<T extends CollectionItem> {
  /** Stable, nonempty and unique across rows ignoring case. */
  id: string;
  /** Supply a new array and new objects for changed items. */
  items: readonly T[];
  cell: (props: CollectionCellProps<T>) => JSX.Element;
  cellSize: [number, number];
  spacing?: number;
}

export type ShelfFocus =
  | { animation: 'hybrid'; entry: 'previous' | 'leadingEdge' }
  | { animation: 'floating'; entry: 'previous' | 'closest' };

/** A horizontal rail that remembers its previous position on vertical re-entry. */
export declare function Shelf<T extends CollectionItem>(props: CollectionRowProps<T> & { focus?: ShelfFocus }): JSX.Element;
/** A vertically scrolling grid within the same native collection. */
export declare function Grid<T extends CollectionItem>(props: CollectionRowProps<T> & { columns: number }): JSX.Element;
