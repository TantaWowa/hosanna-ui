# Plan: CollectionView layout-settled impressions

## Goal

Add a framework-level way to ask `CollectionView` which item cells are visibly settled on screen, and optionally receive a callback after the viewport becomes idle.

The feature is intended for analytics/impression use cases such as "fire when a card is at least 50% visible after scrolling settles", without coupling app code to focus events or private row/layout internals.

## Desired API

Add settled-layout APIs to `CollectionView`:

```ts
getSettledVisibleItems(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem[];
getSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem | undefined;
isSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;

getSettledVisibleRows(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow[];
getSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow | undefined;
isSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;

@state onLayoutSettled?: ViewEventHandler<CollectionViewLayoutSettledEvent>;
```

Recommended types:

```ts
export interface CollectionViewSettledVisibilityOptions {
  visibilityThreshold?: number; // default 0.5
}

export interface CollectionViewItemBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollectionViewVisibleItem {
  rowIndex: number;
  itemIndex: number;
  row: ICollectionViewDataSourceRow;
  item: IIdentifiable;
  cell: ICollectionViewCell;
  bounds: CollectionViewItemBounds;
  visibleBounds: CollectionViewItemBounds;
  visibilityRatio: number;
}

export interface CollectionViewVisibleRow {
  rowIndex: number;
  row: ICollectionViewDataSourceRow;
  rowView: IBaseCollectionViewRow;
  firstSettledVisibleItem: CollectionViewVisibleItem;
}

export interface CollectionViewLayoutSettledEvent extends ViewEvent<CollectionViewView> {
  type: CollectionEventType.LayoutSettled;
  firstVisibleRow: number;
  lastVisibleRow: number;
  reason?: string;
}
```

Use a separate `CollectionViewLayoutSettledEvent` instead of reusing `CollectionViewEvent`, because `CollectionViewEvent` currently represents single-row/single-item events and requires `rowIndex`.
Keep the event cheap: it is only an idle/settled signal. Consumers call the public getters synchronously inside the callback when they need item or row visibility data.

## Non-goals

- Do not add client- or provider-specific analytics fields to `hosanna-ui`.
- Do not dedupe impressions in the framework. App analytics owns once-per-page-view logic.
- Do not emit during every render frame.
- Do not require focus for an item to count as visible.
- Do not scan the full data source.
- Do not add app-shell scripts or sample app assets to this repo.

## Files to touch

Primary files:

- `src/hosanna-list/CollectionView.ts`
- `src/hosanna-list/CollectionViewAPI.ts`
- `src/hosanna-list/CollectionViewEventDispatcher.ts`
- `src/hosanna-list/BaseCollectionViewLayout.ts`
- `src/hosanna-list/HorizontalRowLayout.ts`
- `src/hosanna-list/GridRowLayout.ts`
- `src/hosanna-list/ListRowLayout.ts`
- `src/hosanna-list/CollectionView.test.ts`
- Layout-specific tests as needed:
  - `src/hosanna-list/BaseCollectionViewLayout.test.ts`
  - `src/hosanna-list/HorizontalRowLayout.test.ts`
  - `src/hosanna-list/GridRowLayout.test.ts`
  - `src/hosanna-list/ListRowLayout.test.ts`

Optional docs:

- `docs/list/README.md` or a short new list doc if this becomes a public feature.

## Architecture

Use the existing virtualization pipeline as the source of truth:

- `CollectionView` already tracks visible row range through `updateRowVisibility()`.
- Rows already know whether they are on screen through `row.isOnScreen`.
- Layouts already maintain `renderedCells`.
- Each layout already knows how it positions its cells.

The new feature should build on those facts:

1. Schedule a settled-layout signal when scrolling or focus movement may have stopped.
2. When the debounce fires, verify the view is still idle.
3. Dispatch the cheap layout-settled event with the current visible row window.
4. Let consumers explicitly request row or item visibility data when needed.
5. Inspect only on-screen rows and rendered cells for those getter calls.
6. Return entries whose visible area ratio is at or above the requested threshold.

## Step 1: Add public types

In `CollectionViewAPI.ts`:

1. Add `CollectionViewItemBounds`.
2. Add `CollectionViewSettledVisibilityOptions`.
3. Add `CollectionViewVisibleItem`.
4. Add new `ICollectionView` methods:

```ts
getSettledVisibleItems(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem[];
getSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem | undefined;
isSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;
getSettledVisibleRows(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow[];
getSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow | undefined;
isSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;
```

5. Add a layout API to `BaseCollectionViewLayout`'s public surface by adding a method to the class and, if helpful, to any relevant interface:

```ts
getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined;
```

6. Add `LayoutSettled = 'LayoutSettled'` to `CollectionEventType`.

In `CollectionView.ts`:

1. Add `CollectionViewLayoutSettledEvent`.
2. Add `onLayoutSettled?: ViewEventHandler<CollectionViewLayoutSettledEvent>` to `CollectionViewState`.
3. Add `@state onLayoutSettled?: ViewEventHandler<CollectionViewLayoutSettledEvent>`.
4. Optionally add state settings:

```ts
@state layoutSettledDelayMs = 200;
@state layoutSettledVisibilityThreshold = 0.5;
```

The delay and threshold should be app-configurable but have safe defaults.

## Step 2: Add layout-owned bounds helpers

Add this base method in `BaseCollectionViewLayout.ts`:

```ts
getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
  if (index < 0 || index >= this.numberOfItems) {
    return undefined;
  }

  const row = this.row;
  return {
    x: this.getHorizontalVirtualPositionForIndex(index) - this.virtualPosition + row.xOffset,
    y: row.lastRenderedY + row.headerHeight,
    width: row.getCellWidthForIndex(index),
    height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
  };
}
```

Then override where the base formula is not correct.

### HorizontalRowLayout

Use the row's horizontal virtual position and the row's last rendered Y:

```ts
getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
  if (index < 0 || index >= this.numberOfItems) return undefined;
  const row = this.row;
  return {
    x: this.getHorizontalVirtualPositionForIndex(index) - this.virtualPosition + row.xOffset,
    y: row.lastRenderedY + row.headerHeight,
    width: this.getCellWidth(index),
    height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
  };
}
```

### GridRowLayout

Mirror `GridRowLayout.render()`:

```ts
getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
  if (index < 0 || index >= this.numberOfItems) return undefined;
  const row = this.row;
  const itemWidthWithPadding = row.cellSize[0] + row.cellPadding;
  const itemHeightWithPadding = row.cellSize[1] + row.cellPadding;
  const colIndex = index % row.numCols;
  const virtualRowIndex = Math.floor(index / row.numCols);
  return {
    x: row.xOffset + colIndex * itemWidthWithPadding,
    y: row.lastRenderedY + row.headerHeight + virtualRowIndex * itemHeightWithPadding - this.virtualPosition,
    width: row.getCellWidthForIndex(index),
    height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
  };
}
```

### ListRowLayout

Mirror `ListRowLayout.render()`:

```ts
getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
  if (index < 0 || index >= this.numberOfItems) return undefined;
  const row = this.row;
  const itemHeightWithPadding = row.cellSize[1] + row.cellPadding;
  return {
    x: row.xOffset,
    y: row.lastRenderedY + row.headerHeight + index * itemHeightWithPadding,
    width: row.getCellWidthForIndex(index),
    height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
  };
}
```

Why this belongs in layouts:

- It keeps layout math near rendering math.
- It avoids `CollectionView` needing `instanceof HorizontalRowLayout` checks.
- New row layouts can support impressions by overriding one method.

## Step 3: Implement explicit settled visibility getters

Add explicit item and row methods to `CollectionViewView`. `getSettledVisibleItems()` should delegate to `getSettledVisibleItem()`, so consumers can cheaply check one item without scanning every rendered cell.
Rows are considered settled when at least one rendered item in that row is settled.

```ts
getSettledVisibleItems(options: CollectionViewSettledVisibilityOptions = {}): CollectionViewVisibleItem[] {
  const items: CollectionViewVisibleItem[] = [];

  for (let rowIndex = this.firstVisibleRow; rowIndex <= this.lastVisibleRow; rowIndex++) {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || !row.isOnScreen || row.isHidden || row.layout.numberOfItems <= 0) {
      continue;
    }

    for (const cell of row.layout.renderedCells) {
      const visibleItem = this.getSettledVisibleItem(rowIndex, cell.index, options);
      if (visibleItem) {
        items.push(visibleItem);
      }
    }
  }

  return items;
}

isSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean {
  return this.getSettledVisibleItem(rowIndex, itemIndex, options) !== undefined;
}

isSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean {
  return this.getSettledVisibleRow(rowIndex, options) !== undefined;
}
```

### Viewport intersection

Add helper methods in `CollectionView.ts`:

```ts
private getVisibleIntersection(bounds: CollectionViewItemBounds, row: IBaseCollectionViewRow): CollectionViewItemBounds {
  const viewportLeft = 0;
  const viewportTop = 0;
  const viewportRight = row.viewportWidth || this.getBoundsInApp().width || 1920;
  const viewportBottom = this.viewportHeight;

  const left = Math.max(bounds.x, viewportLeft);
  const top = Math.max(bounds.y, viewportTop);
  const right = Math.min(bounds.x + bounds.width, viewportRight);
  const bottom = Math.min(bounds.y + bounds.height, viewportBottom);

  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

private getVisibilityRatio(bounds: CollectionViewItemBounds, visibleBounds: CollectionViewItemBounds): number {
  const area = bounds.width * bounds.height;
  if (area <= 0) return 0;
  return (visibleBounds.width * visibleBounds.height) / area;
}
```

Notes:

- Use `row.viewportWidth` for horizontal clipping because rows already own their horizontal viewport width.
- Use `this.viewportHeight` for vertical clipping because CollectionView owns the vertical viewport.
- Return `0` for zero-size cells.
- Do not count buffer cells unless their actual bounds intersect the viewport enough to pass the threshold.

## Step 4: Add a debounced scheduler

Add private fields:

```ts
private layoutSettledTimerId: ReturnType<typeof setTimeout> | undefined;
private lastLayoutSettledReason = '';
```

Add scheduler methods:

```ts
private scheduleLayoutSettled(reason: string): void {
  if (!this.onLayoutSettled) {
    return;
  }

  this.clearLayoutSettledTimer();
  this.lastLayoutSettledReason = reason;
  const delay = Math.max(0, this.layoutSettledDelayMs ?? 200);
  this.layoutSettledTimerId = setTimeout(() => {
    this.dispatchLayoutSettled(this.lastLayoutSettledReason);
  }, delay);
}

private dispatchLayoutSettled(reason: string): void {
  this.layoutSettledTimerId = undefined;
  if (!this.onLayoutSettled) {
    return;
  }

  if (this.isAnimating || this.interactions.isInteracting || this.pendingInteractionReplay) {
    this.scheduleLayoutSettled(`${reason}:rescheduled`);
    return;
  }

  const visibleRowRange = this.getSettledVisibleRowRange();
  this.eventDispatcher.dispatchLayoutSettled(visibleRowRange.firstVisibleRow, visibleRowRange.lastVisibleRow, reason);
}
```

Important behavior:

- Scheduling should be cheap.
- No item or row scan happens automatically when the idle delay fires.
- If another interaction starts during the delay, the check reschedules.
- If there is no callback registered, do nothing.
- Do not do analytics work inside `_tick()` or `renderVisibleRows()`.
- Consumers that need visibility details call `getSettledVisibleItems()`, `getSettledVisibleRows()`, `isSettledVisibleItem()`, or `isSettledVisibleRow()` from the callback.

## Step 5: Add dispatcher support

In `CollectionViewEventDispatcher.ts`, add:

```ts
dispatchLayoutSettled(
  firstVisibleRow: number,
  lastVisibleRow: number,
  reason?: string
): void {
  if (!this.view.onLayoutSettled) {
    return;
  }

  this.view.onLayoutSettled({
    type: CollectionEventType.LayoutSettled,
    view: this.view,
    firstVisibleRow,
    lastVisibleRow,
    reason,
  });
}
```

Do not route this through `CollectionViewDSLManager` initially. This is an observation event, not a user intent trigger. If DSL support is later needed, add it deliberately as a separate follow-up.

## Step 6: Place scheduler calls

Call `scheduleLayoutSettled()` from settle points, not from every render.

### 1. Main focus/key animation completion

In `onInteractionComplete()`, schedule only when there are no queued interactions:

```ts
const nextInteraction = this.interactions.popInteraction();
if (nextInteraction) {
  this.schedulePendingInteractionReplay(nextInteraction);
} else {
  if (!this.isAnimating) {
    this.interactions.isInteracting = false;
  }
  this.scheduleLayoutSettled(reason);
  this.hasCalledOnInteractionComplete = false;
}
```

This covers normal remote/D-pad navigation, including `jumpToIndices()` because it already calls `onInteractionComplete('jumpToIndices')`.

### 2. First paint and data refresh

In `refreshVisibleRows()`, after `renderVisibleRows()`:

```ts
public refreshVisibleRows() {
  this.updateRowVisibility();
  this.renderVisibleRows();
  this.scheduleLayoutSettled('refreshVisibleRows');
}
```

This covers:

- Initial datasource setup through `initializeWithDataSource()`.
- Wake after screen restore through `wakeVisibleRows()`.
- Any code path that explicitly refreshes visible rows without an animation.

If this creates duplicate scheduling with `jumpToIndices()`, that is fine because the scheduler debounces.

### 3. Initial layout path

If any first-render path still bypasses `refreshVisibleRows()`, add a schedule after the first `renderVisibleRows()` in `invalidateRowLayout()`:

```ts
this.renderVisibleRows();
this.scheduleLayoutSettled('initialRender');
```

Keep this only if tests show first paint can bypass `refreshVisibleRows()`.

### 4. Pointer/touch scroll commit

In `commitPointerScrollFocus()`, after it commits focus state:

```ts
this.scheduleLayoutSettled('pointerScrollCommit');
return true;
```

This covers vertical and horizontal pointer scrolls because `commitHorizontalPointerScrollFocus()` delegates to `commitPointerScrollFocus()`.

### 5. Native scroll idle

Native scroll idle calls `commitNativeScrollFocus()`, which calls `commitPointerScrollFocus()`. If scheduler placement in `commitPointerScrollFocus()` proves sufficient, do not add a second schedule in `onNativeScrollHostState()`.

If native idle can return early before focus commit but still leaves visible items changed, add:

```ts
if (scrollState === ScrollHostScrollState.Idle) {
  this.commitNativeScrollFocus();
  this.scheduleLayoutSettled('nativeScrollIdle');
}
```

Prefer the single `commitPointerScrollFocus()` placement unless tests show a missed native case.

## Step 7: Cleanup and lifecycle

Clear pending timers in all release/reset paths:

- `onWillReuse()`
- `cleanup()`
- `onReleaseRenderer()`
- any path that clears rows or unsets datasource permanently

Add helper:

```ts
private clearLayoutSettledTimer(): void {
  if (this.layoutSettledTimerId !== undefined) {
    clearTimeout(this.layoutSettledTimerId);
    this.layoutSettledTimerId = undefined;
  }
}
```

Call it before rows are released so the callback cannot fire with stale cells.

## Step 8: App-side usage pattern

Framework emits a cheap layout-settled signal. App analytics asks for the visibility data it needs, then dedupes and sends payloads:

```ts
private viewedKeys = new Set<string>();

onLayoutSettled = (event: CollectionViewLayoutSettledEvent) => {
  const visibleItems = event.view.getSettledVisibleItems({ visibilityThreshold: 0.5 });
  for (const visibleItem of visibleItems) {
    const row = visibleItem.row;
    const item = visibleItem.item;
    const key = `${this.pageViewId}:${row.id}:${visibleItem.itemIndex}:${item.id}`;
    if (this.viewedKeys.has(key)) {
      continue;
    }

    this.viewedKeys.add(key);
    analytics.cardViewed(buildCardViewedPayload(row, item, visibleItem.itemIndex));
  }
};
```

Consumers that only need one target can avoid a full scan:

```ts
onLayoutSettled = (event: CollectionViewLayoutSettledEvent) => {
  if (targetRowIndex < event.firstVisibleRow || targetRowIndex > event.lastVisibleRow) {
    return;
  }

  if (event.view.isSettledVisibleItem(targetRowIndex, targetItemIndex, { visibilityThreshold: 0.5 })) {
    analytics.cardViewed(targetPayload);
  }
};
```

App code clears `viewedKeys` when it emits or receives a new `page_viewed`.

## Step 9: Tests

### Unit tests for geometry

Add tests for `getItemBoundsForIndex()`:

- `HorizontalRowLayout` fixed-width row.
- `HorizontalRowLayout` variable-width row.
- `GridRowLayout` multi-column row.
- `ListRowLayout` vertical item row.
- Out-of-range index returns `undefined`.

### Unit tests for `getSettledVisibleItems()`

In `CollectionView.test.ts`:

- Returns only rendered cells from rows with `isOnScreen = true`.
- Excludes hidden rows.
- Excludes zero-size cells.
- Excludes cells below the default `0.5` threshold.
- Includes exactly `0.5` visible cells.
- Includes fully visible cells with ratio `1`.
- Handles buffer cells rendered outside viewport without counting them.
- Uses custom `visibilityThreshold`.
- Uses variable cell widths when available.
- Works for multiple rows and preserves row/item indices.

### Scheduler tests

Use fake timers or mocked `TimerService`:

- `onInteractionComplete()` schedules after no queued interactions remain.
- It does not dispatch immediately before the delay.
- A second schedule clears the first timeout.
- It reschedules if `isAnimating` is true when the timer fires.
- It reschedules if `interactions.isInteracting` is true.
- It does not schedule when `onLayoutSettled` is undefined.
- It dispatches a layout-settled event with `firstVisibleRow`, `lastVisibleRow`, and `reason`.
- It does not call `getSettledVisibleItems()` while dispatching `onLayoutSettled`.
- It clears pending timer on `onWillReuse()` and `cleanup()`.

### Integration-ish CollectionView tests

- Initial `initializeWithDataSource()`/`refreshVisibleRows()` path schedules first impressions.
- `jumpToRow()` path schedules through `onInteractionComplete('jumpToIndices')`.
- Vertical key animation completion schedules through `onInteractionComplete('animateBetweenIndices')`.
- Horizontal row animation completion schedules through `onInteractionComplete('renderCurrentRow')`.
- `commitPointerScrollFocus()` schedules pointer impressions.
- Native idle path is covered either through `commitPointerScrollFocus()` or explicit `nativeScrollIdle`.

## Performance expectations

The automatic event work should be constant-time after the debounce:

```txt
O(1)
```

When a consumer asks for all visible items or rows, that explicit getter work should be proportional to visible rendered content only:

```txt
O(number of on-screen rows * rendered cells per on-screen row)
```

Expected behavior:

- No per-frame scanning.
- No automatic item/row scanning in `onLayoutSettled`.
- No scanning while animation is active.
- No scanning the full data source.
- No analytics-specific code in row rendering.
- No additional cell creation.
- No layout invalidation.

The visibility getter payloads contain references to current row/item/cell objects. App code should copy any data it needs before async network work, because cells are pooled and may be reused later. Row visibility results include the first settled visible item found in that row.

## Edge cases

- Cells with width or height `0`: ratio `0`.
- Rows with headers: item bounds start after `row.headerHeight`.
- Sticky rows: include if `row.isOnScreen` and rendered, unless a specific product requirement says otherwise.
- Loading placeholder cells: visible items may be loading placeholders. App analytics should filter by item metadata if only content cards count.
- Custom rows: initially excluded because they do not expose item cells in the same way. A future row-level visible callback can cover rail/banner/custom impressions.
- Rows with `canPeekInto`: handled naturally by item geometry.
- Fast scroll-through: no event until idle delay passes.
- Page navigation away: pending timer cleared by cleanup/reuse paths.

## Acceptance criteria

- `CollectionView` exposes `getSettledVisibleItems()`.
- `CollectionView` exposes `getSettledVisibleItem()` and `isSettledVisibleItem()`.
- `CollectionView` exposes `getSettledVisibleRows()`, `getSettledVisibleRow()`, and `isSettledVisibleRow()`.
- `CollectionView` accepts `onLayoutSettled`.
- The callback fires after settled viewport states, not during active scrolling.
- Callback includes `firstVisibleRow`, `lastVisibleRow`, and `reason`.
- Callback dispatch does not calculate visible items or rows.
- Visible item getter results include row index, item index, row data, item data, cell, bounds, visible bounds, and visibility ratio.
- Visible row getter results include row index, row data, row instance, and the first settled visible item found in the row.
- Default threshold is `0.5`.
- The feature works for horizontal rows, grid rows, list rows, and variable-width horizontal rows.
- Tests cover geometry, threshold behavior, scheduling, and cleanup.
- `npm run lint` passes.
- `npm test -- src/hosanna-list/CollectionView.test.ts` or the repo's supported focused test command passes.
- For final PR readiness, run `npm run lint` and `npm test`.

## Implementation order

1. Add types and state callback fields.
2. Add layout `getItemBoundsForIndex()` helpers and tests.
3. Implement `getSettledVisibleItems()` and visibility intersection helpers.
4. Add dispatcher method and event type.
5. Add debounce scheduler and cleanup helper.
6. Wire scheduler callsites.
7. Add CollectionView tests for visible item collection and scheduler behavior.
8. Run focused tests.
9. Run `npm run lint` and `npm test` before PR.
