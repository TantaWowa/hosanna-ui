---
id: solid-catalog
title: Shelves and grids
description: Display a Task result in a recycled CollectionView and keep the selected movie and scroll position across a refresh, a dialog and Back.
---

# Shelves and grids

Use a **shelf** for a single horizontal row of items and a **grid** to
browse a longer list across several rows. Hosanna’s `CollectionView`
scrolls both and reuses cells as items leave the screen. A stable item ID
lets it keep focus on the same movie even when the title or position changes.

Choose this approach when your Solid component already has arrays of
items. For an existing Hosanna data source or a Roku SDK FlexGrid, see
[the other collection APIs](./solid-collections.md).

## Build the catalog

1. [Add the Movies screen and menu button](./solid-first-screen.md) in the
   starter.
2. [Register the movie command](./solid-tasks.md#register-the-command).
   You need `Movie.d.ts`, `MovieCommands.ts` and the `cinema` pool. You
   can skip the Task guide’s screen example.
3. Replace `solid/Movies.tsx` with the component below. Keep the menu
   button and `hosanna.json` settings.

The shelf and grid share a movie list. The example opens a details page
and refreshes the list in the background so you can check that the
updated movie stays focused when you return.

```tsx
import type { Movie } from '../src/app/Movie';
import { createSignal } from '@roku-sdk/solid';
import { onPress } from '@roku-sdk/navigation';
import { Catalog } from '@hs-generated-async/AsyncManagerCommands';
import {
  CollectionView, Grid, NavController, Shelf, createTaskResource,
  useCollection, useCommand, useDialog, useFocus, useNavigation, useScreen,
  type CollectionCellProps, type CollectionPosition,
} from '@tantawowa/hosanna-solid';

function Card(props: CollectionCellProps<Movie>) {
  return (
    <group>
      <rectangle width={props.width} height={props.height}
        color={props.focused() ? '#FBC45B' : '#24344F'} />
      <poster translation={[6, 6]} width={props.width - 12} height={props.height - 70}
        loadDisplayMode="scaleToZoom" uri={props.item.poster} />
      <label translation={[18, props.height - 60]} text={props.item.title}
        color={props.focused() ? '#101C32' : '#FFFFFF'} />
    </group>
  );
}

function Details(props: { movie: Movie; refresh: () => void }) {
  const dialog = useDialog();
  useFocus({ onKey: {
    OK: onPress(() => {
      if (dialog.open({ title: 'Refreshing the catalog', message: 'Back returns to details.' })) {
        props.refresh();
      }
    }),
  } });
  return (
    <group>
      <label translation={[120, 180]} text={props.movie.title} />
      <label translation={[120, 260]} text="OK to refresh. Back to the grid." />
    </group>
  );
}

function Gallery() {
  const nav = useNavigation();
  const list = useCollection<Movie>();
  const [categoryId, select] = createSignal('Coast');
  const loadMovies = useCommand<string, Movie[]>(Catalog.LoadMovies, 'cinema');
  const [movies] = createTaskResource(() => categoryId(), loadMovies);
  const empty: Movie[] = [];
  const choose = (entry: CollectionPosition<Movie>) => {
    nav.push(() => <Details movie={list.selected()?.item ?? entry.item}
      refresh={() => select('Revised')} />);
  };
  const screen = useScreen();
  screen.onKey((key, down) => {
    if (!down) return false;
    if (key === 'play') list.jumpTo('Grid', 'film-47');
    else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  return (
    <group>
      <label translation={[120, 110]} text={movies.loading ? 'Loading…'
        : list.selected()?.item.title ?? 'Play jumps to film 47'} />
      <CollectionView id="gallery" controller={list}
        translation={[120, 220]} width={1680} height={620}
        rowSpacing={24} onItemSelected={choose}>
        <Shelf id="Shelf" items={movies() ?? empty} cell={Card}
          cellSize={[402, 298]} spacing={24}
          focus={{ animation: 'hybrid', entry: 'previous' }} />
        <Grid id="Grid" items={movies() ?? empty} cell={Card}
          cellSize={[402, 298]} spacing={24} columns={4} />
      </CollectionView>
    </group>
  );
}

export function Movies() {
  return <NavController screen={Gallery} transition="slide" />;
}
```

## Check the return path

1. Run `npm run setup` and `npm run dev`. Open Movies. Move **Right** on
   the shelf, **Down** into the grid, then **Up**. The shelf remembers
   its last card.
2. Press **Play** (**Space** in the emulator). The controller jumps to
   **Low tide 47** in the grid. Note the row, column and neighboring cards.
3. Press **OK** to open Details, then **OK** again to refresh. The first
   **Back** closes only the dialog. Wait for **High tide 47** in Details.
4. Press **Back** again. Check that the same card is focused, its label
   and the selection above the grid have changed, and the grid hasn’t
   jumped to the top. Repeat on the [two Roku builds](./solid-first-screen.md#build-for-brightscript).

The gallery owns the resource and the collection. Pushing Details retains
that page. A replacement or a new gallery would discard its controller.
The `movie` prop reads the live selection so Details can see the new title.

## Identify the control, row and item

| Part | Contract |
| --- | --- |
| `CollectionView` | Supply `id`, `width`, `height` and a fixed set of row children. Optional `translation` positions the viewport. `rowSpacing` separates rows. The surrounding [focus manager](./solid-focus.md) uses `focusId` or the collection’s `id`. |
| `Shelf` and `Grid` | Each uses `CollectionRowProps<T>` with a stable row `id`, `items`, a `cell` component, `cellSize` and optional `spacing`. Row IDs must be nonempty and unique ignoring case. A grid also needs a positive integer `columns`. |
| `CollectionItem` | Give every item a nonempty string `id` unique within its row. The same film can appear on a shelf and a grid. |
| `CollectionPosition<T>` | `rowId` and `item.id` identify the target. `row` and `index` are zero-based. The grid index runs through the entire items array. |
| `CollectionCellProps<T>` | A position plus `width`, `height` and `focused()`. Read the current item and focus inside JSX so recycled cards display the right data. |

Call `useCollection<T>()` once per mounted collection. Pass the returned
`CollectionController<T>` as `controller`. Read `focused()` for the retained
logical focus and `selected()` for the last **OK** choice. Either can be
`undefined`. The optional `onItemFocus` and `onItemSelected` callbacks
receive positions. `jumpTo(rowId, itemId)` returns `false` for missing IDs or
an unmounted collection.

### Change how a shelf receives focus

For `ShelfFocus`, pair `animation: 'hybrid'` with `entry: 'previous'`
(the default) or `'leadingEdge'` for the first fully visible card. Pair
`animation: 'floating'` with `'previous'` or `'closest'` for the nearest
horizontal position. Set `verticalFocus` on the collection to `'floating'`
(the default), `'hybrid'` or `'fixed'`.

## Refresh without losing selection

- Provide a new array and new objects for changed entries. Use `map` to
  replace an item. Keep IDs stable when titles change or items move.
- Keep the last successful items during a refresh. Use one empty array
  before the first result. A successful empty result hides the row.
- Removing a selected ID from its row clears the selection even if another
  row still contains it. If the last grid item goes away, focus can move
  to the last valid item in that grid. Avoid a second jump in `onAppear`
  when checking where Back restores focus.

## Measure recycling and scroll

Use the native collection for long rows. Avoid starting a request per
cell. Store durable state on the page and release cell subscriptions with
`onCleanup`. Count cleanups separately from allocations and frames.

Hold a direction until the first cards scroll off screen. Release, reverse,
open Details, return and repeat. Record the final ID and position before
comparing [timing and memory on Roku](./roku-runtime-performance.md#profile-solid-separately).
Use the same device and data. Omit Hermes diagnostics when measuring.
Compare refresh work separately from the Task delay and slide duration.

For an existing Hosanna data source or Roku FlexGrid component,
[compare the other collection APIs](./solid-collections.md).
