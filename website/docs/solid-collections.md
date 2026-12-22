---
id: solid-collections
title: Solid cells, row focus and FlexGrid
description: Render TSX cells in a Hosanna CollectionView, choose shelf entry behavior or use the Roku FlexGrid API inside a hosted Solid screen.
---

# Solid cells, row focus and FlexGrid

A **cell** displays one item, such as a poster and its title. A
[CollectionView](./collections/collectionview-overview.md) scrolls the
rows, moves focus and recycles cells as they leave the visible area.
Use it for a large catalog so you only need to maintain a small set of
views.

In a [hosted screen](./solid-api.md), choose the API that matches where
you keep your data.

| If you already have… | Use |
| --- | --- |
| Typed arrays in TSX and the optional Hosanna SolidJS package | [Declare a Shelf and Grid](./solid-catalog.md) with `CollectionView` from `@tantawowa/hosanna-solid`. |
| A Hosanna data source, row settings or mixed cell styles | `mountSolidCollection` in the TypeScript host. Supply TSX components for the cells. |
| Roku FlexGrid components and arrays of rows | `defineFlexGrid` or `createFlexGrid` in TSX. The hosted adapter maps them to a CollectionView. |

The [standalone project generator](./solid-standalone.md) uses a separate
grid implementation. The options below apply to hosted screens.

## mountSolidCollection

Use this helper when a Hosanna data source already defines your rows
and you want to draw their cells in Solid. The host supplies the data
and layout. The TSX component supplies a template for each kind of cell.

Start with a [fresh starter and the Solid dependencies](./solid-install.md#new-hosanna-app).
Create `src/app/Place.d.ts` so both the component and the host can use
the same type. Generated TSX modules omit type declarations from the
Roku build.

```ts
export interface Place {
  id: string;
  title: string;
}
```

Create a `solid` folder next to `src` and add `Shelf.tsx` inside it.
The card changes color when it receives focus.

```tsx
import type { Component, JSX } from '@roku-sdk/solid';
import type { Place } from '../src/app/Place';

type CardProps = {
  item: Place;
  width: number;
  height: number;
  focused: () => boolean;
};

const Card: Component<CardProps> = props => (
  <group>
    <rectangle width={props.width} height={props.height}
      color={props.focused() ? '#295E69' : '#20354B'} />
    <label translation={[20, 20]} text={props.item.title} />
  </group>
);

type Props = { mount: (card: Component<CardProps>) => JSX.Element };
export const Shelf: Component<Props> = props => <group>{props.mount(Card)}</group>;
```

In `hosanna.json`, set `solid-entry` to `solid/Shelf.tsx` and run
`npm run setup`. If you have an entry already, [export Shelf from
it](./solid.md#register-the-entry).

Create `src/app/ShelfScreen.ts`. Call `mountSolidCollection` during
the hosted render. It takes a `CollectionViewState`
and a record of `SolidCellTemplate<T>` functions and returns a SceneGraph
group. Use the same key for `cellSettingsKey` and the cell template.
Here `cells.starter.card` already exists in the starter’s
`assets/meta/app.config.json`. In your own app, use a key from your
configuration. The collection’s `id` identifies it in its focus boundary.

```ts
import { Shelf } from '@hs-generated/solid/Shelf';
import type { Place } from '@hs-src/app/Place';
import {
  ICollectionViewFocusIndicatorAppearance, VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { mountSolidCollection, withSolidRowFocus } from '@hs-src/hosanna-solid/SolidCollectionView';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';

export function ShelfScreen(items: Place[]) {
  return SolidScreen({
    component: () => {
      const dataSource = new CollectionViewDataSource([{
        id: 'places', data: {}, items,
        settings: withSolidRowFocus({
          rowType: 'HorizontalRow', cellSettingsKey: 'cells.starter.card', height: 180,
          cellSize: [320, 180], spacing: 24, viewportWidth: 1680,
          contentOffset: [0, 0], screenPosition: [0, 0], floatingFocusAreaWidth: 1680,
        }, { animation: 'hybrid', entry: 'previous' }),
      }]);
      return Shelf({
        mount: card => mountSolidCollection<Place>({
          id: 'placeShelf', dataSource, translation: [120, 240],
          viewportWidth: 1680, viewportHeight: 180, clippingRect: [0, 0, 1680, 180],
          verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid,
          focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.None,
        }, { 'cells.starter.card': card }),
      });
    },
  });
}
```

In `src/app/AppShell.ts`, import `ShelfScreen` from
`@hs-src/app/ShelfScreen`. Add a **Shelf** button after **Browse** in
`mainMenu` and [make room for three buttons](./solid-first-screen.md#add-the-movies-button).
Pass a nonempty list of places to the screen.

```ts
Button({ id: 'menuShelf', text: 'Shelf', styleKey: 'starter.menuButton' })
  .onClick(() => this.present(ShelfScreen([
    { id: 'one', title: 'Coast' },
    { id: 'two', title: 'City' },
  ]), { animated: false })),
```

Run `npm run setup` and `npm run dev`. Open **Shelf** from the starter
menu. Press **Right** to move the focus color from **Coast** to **City**.

### Cell props and reuse

The host module `@hs-src/hosanna-solid/SolidCollectionView` exports
`SolidCellTemplate<T>` and `SolidCellProps<T>`. A TSX component can declare
just the props it reads. Read them in JSX or in an effect so changes reach
the rendered cell.

| Prop | Meaning |
| --- | --- |
| `item` | The current item of type `T`. |
| `row`, `col` | Zero-based row and item indices. |
| `width`, `height` | The current cell dimensions. |
| `focused()` | Whether the item has focus, including the focused and selected state. |

With `useMixedCellStyleKeys: true`, an item's `cellSettingsKey` can override
the row key. Loading items use the row's `loadingCellStyleKey` when set.
Supply a template for each resolved key. An unknown key raises
`Missing Solid cell template`.

Updating the same item ID in the same row with the same template can update
the cell in place. When a holder is recycled for a different item, the old
Solid root is disposed first. Use `onCleanup` for cell subscriptions and keep
state that must survive scrolling in the data source or parent component.
Use [data source mutations and events](./collections/collectionview-datasource-and-events.md)
to refresh items and handle selection.

## withSolidRowFocus

Call `withSolidRowFocus(settings, focus?)` before constructing the data
source. The optional `SolidRowFocus` value pairs horizontal animation with
the card to focus when entering a shelf from above or below.

| `animation` | `entry` | Card selected on entry |
| --- | --- | --- |
| `'hybrid'` or `'floating'` | `'previous'` | The card last focused on that row. |
| `'hybrid'` | `'leadingEdge'` | The first fully visible card, skipping a partly visible one. |
| `'floating'` | `'closest'` | The card nearest the previous focus position on the horizontal axis. |

Omitting `focus` returns the original settings. A supplied pair updates
`focusStrategy` and `focusSettings.horizAnimSettings` on a copy, preserving
other [row settings](./collections/collectionview-rows-and-settings.md).
Configure vertical animation separately with `verticalFocusAnimationType`
on the collection.

## Hosted FlexGrid

Use the hosted FlexGrid adapter when your TSX already describes rows
with Roku’s FlexGrid API. The adapter uses Hosanna’s CollectionView to
scroll and reuse the cells.

In TSX, call `defineFlexGrid<T>()` to create a grid component. Place the
example inside a [tab page](./solid-api.md#mountsolidtabs) or a
`RootFocusBoundary`. Keep the `focusId`
stable for the life of the grid. The grid calls the host's `open` callback
only when a result is available.

```tsx
import {
  defineFlexGrid, floatingFocusStrategy, floatingFocusYStrategy, type CellRenderProps,
} from '@roku-sdk/flex-grid';
import type { Component } from '@roku-sdk/solid';

const Grid = defineFlexGrid<string>();
const Result: Component<CellRenderProps<string>> = props => (
  <label text={props.item ?? 'Loading…'} width={props.width}
    color={props.focused() ? '#83F2C9' : '#FFFFFF'} />
);

export function Search(props: { results: string[]; open: (title: string) => void }) {
  const focusId = {};
  return (
    <Grid focusId={focusId} numRows={1} numCols={props.results.length}
      width={1680} height={100} cellSize={[320, 100]} rows={[props.results]}
      focus={{
        horizontal: { strategy: floatingFocusStrategy },
        vertical: { strategy: floatingFocusYStrategy },
      }}
      getCellComponent={() => Result}
      onItemSelected={(_row, _col, item) => {
        if (item === undefined) return false;
        props.open(item);
        return true;
      }} />
  );
}
```

Use `createFlexGrid<T>(config)` to work with a handle directly. Call
`handle.updateRows(0, rows)` and render `handle.element`. For the declarative
component, `gridHandleRef` receives the handle on mount and clears it on
disposal. The SDK types include `FlexGridConfig<T>`, `FlexGridHandle<T>`
and `CellRenderProps<T>`.

### Data and navigation

- Supply `rows` and optional `rowsStartIndex` or call `updateRows(start, rows)`.
  Use a new array for a changed row and new objects for changed items. An
  `undefined` row renders loading cells. An empty array hides the loaded row.
  Use `setNumRows(count)` to grow or shrink the grid.
- Read `focusedRow()`, `focusedCol()` and `focusedItem()` from the handle.
  `onFocusChanged(row, col, item)` reports coordinate changes. Return
  `true` from `onItemSelected(row, col, item)` to consume OK or `false` to
  offer it to the navigation boundary.
- Set `initialFocus` or a reactive `jumpTo` prop to `[row, col]`. If a row
  through the target is still loading, the grid calls
  `onJumpToDataNeeded(row, col)` and retries when data arrives. Set
  `allowJumpOnEmpty` to allow a jump onto loading cells. A viewer's move
  supersedes a pending target. The imperative `handle.jumpTo(row, col, animate?)`
  returns `false` when it cannot move. Pass `false` for `animate` to jump
  immediately.
- `onEdgeReached(side)` reports the edge. FlexGrid 3.5.0 accepts
  `declineUnhandledNavigation={true}` so a parent can take over, for example
  to move Up to the tab bar. The 2.20.0 types omit this prop. With that
  version, call `setFocus` from `onEdgeReached` to move to a sibling.
  Use `handleAdditionalKeyEvents` with `onUnhandledAdditionalKey` for other
  keys. The module exports `Position` and `RemoteKey`.

### Layout and limits

Use `fixedFocusStrategy` on either axis, `floatingFocusStrategy` horizontally
or `floatingFocusYStrategy` vertically. Set geometry at mount. You can vary
`rowHeights`, `rowCellWidths`, `rowNumCols` and `rowHGap` by row. Use
`smoothScroll` for held directions. The hold threshold is 500 ms. A different
`smoothScrollConfig.holdDelay` produces a warning. Tune the fast scroll
duration with `msPerStep`.

The hosted adapter accepts one `createFocusHighlightPlugin` from
`@roku-sdk/flex-grid/focus-highlight`. A custom highlight can use `Tween`
from `@roku-sdk/components`. Check animated size changes on a physical Roku.

The adapter rejects nested grids, key delegates, shared pools, buffer
overrides, custom strategies or plugins, multiple highlights, `captureKeyPress`,
debug viewports, per-column widths, non-top alignment, `hideOnSmoothScroll`,
custom easing and live geometry changes. See the
[hosted walkthrough](./native-development-roku-solid.md) to check focus and
scroll restoration across a grid, native rows and independent tabs.
