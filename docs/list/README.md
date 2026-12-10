# CollectionView – Declarative Full-Screen UI System

## Overview

CollectionView is our internal declarative full‑screen UI system, used to build complete pages from JSON and TypeScript configuration instead of hand‑coding layouts. A screen is described as **data + configuration**, and CollectionView takes care of layout, focus, and rendering.

At a high level:

- **`ListDataSource`** owns the content (rows and items) and exposes a small, focused API for incremental updates.
- **`CollectionView`** renders that content as rows and cells, handling scrolling and focus.
- **`AppConfig`** provides reusable **view fragments** (cells, headers, view fragments) and theme styles.
- A **DSL (Domain Specific Language)** lets you attach **string-based actions** to rows and items, so UX behavior can be defined in JSON instead of code.
- **Callbacks and functions** provide hooks for dynamic behavior (data‑driven styles, layout tweaks, logging, etc.).

The goal is to let product teams define entire screens using JSON and TypeScript models, while keeping the imperative code surface very small and stable.

## Core Concepts

- **DataSource**: `ListDataSource` built around `ICollectionViewDataSourceRow` from `CollectionViewAPI.ts`. Owns the rows/items and exposes mutation methods.
- **View JSON structure (sections → rows → cells)**: A screen is conceptually split into sections (by `sectionName`), each containing one or more rows, each row rendering items as cells.
- **View Fragments (from AppConfig)**: Reusable view definitions (cells, headers, generic fragments) configured under `rows`, `cells`, `headerComponents`, and `baseViewFragment` in `app.config.json`.
- **Actions DSL**: A string‑based DSL (e.g. `cv://scrollToIndices:2:5`) attached via `selectTriggers`, `focusTriggers`, etc. on rows/items to drive navigation, data updates, and app behavior.
- **Styling & Theming**: Theme tokens (`theme.colors.*`, `theme.fonts.*`), reusable row and cell styles (`rows.*`, `cells.*`), and fragment styles with `$extends`‑based inheritance.
- **Dynamic behavior via functions & callbacks**: `${fn.*(...)}` expressions in styles plus fragment callbacks like `onMount`, `onDataChange`, and DSL actions give you highly dynamic behavior without touching CollectionView internals.

## DataSource

### Shape: `ICollectionViewDataSourceRow`

The core unit of data feeding a CollectionView row is `ICollectionViewDataSourceRow` (from `CollectionViewAPI.ts`):

- **Identity & indexing**
  - `id: string` – unique row ID.
  - `index?: number` – assigned by the data source; you usually don’t set this yourself.
- **Content**
  - `data: T` – row‑level metadata (e.g. title, section info).
  - `items: I[]` – array of item objects; each item must implement `IIdentifiable` (`id: string`).
- **Row styling & layout**
  - `settingsKey?: string` – key into `app.config.json` under `rows.*` (e.g. `"rows.regular.poster"`).
  - `settings?: ICollectionViewRowSettings` – fully resolved settings object (normally filled by `AppConfig.resolveRowStyle`).
  - `settingsOverrides?: Partial<ICollectionViewRowSettings>` – inline overrides that are deep‑merged on top of `settingsKey` / `settings`.
- **Row state & visibility**
  - `isHidden?: boolean` – row remains in the layout model but is visually hidden.
  - `isEnabled?: boolean` – row is interactive or disabled.
  - `state?: RowState` – `None | Loading | LoadingMore | Ready | Failed`.
  - `dataMode?: CollectionViewRowDataMode` – `Inline` or `Remote`.
  - `remoteItemsUrl?: string`, `loadMoreUrl?: string` – URLs for remote / “load more” semantics.
- **Sections & tabs**
  - `sectionName?: string` – conceptual section identifier; rows sharing the same `sectionName` belong to the same section.
  - `tabGroupName?: string` – group for tabbed rows (used by DSL tab commands).
- **DSL triggers (Actions DSL)**
  - `selectTriggers?: string[]` – DSL commands fired on item selection.
  - `longPressSelectTriggers?: string[]` – DSL commands fired on long‑press selection.
  - `focusTriggers?: string[]` – DSL commands fired when an item in this row receives focus.
  - `optionsTriggers?: string[]` – DSL commands fired when the Options key is pressed.

You typically never manipulate `IBaseCollectionViewRow` or the layout classes directly – you configure rows via `ICollectionViewDataSourceRow` and row settings, and let CollectionView handle the rest.

### ListDataSource API (from `@list-data-source.ipynb`)

`ListDataSource` wraps arrays of `ICollectionViewDataSourceRow` and exposes a small, declarative API. It is designed for **incremental changes** and **versioned updates**.

**Row & item management**

- `appendRows(rowsData, applyNow = false)`
  - Adds one or more rows to the end of the list.
  - When `applyNow` is `true`, the corresponding `CollectionView` is invalidated immediately.
- `appendItemsToRow(rowId, items, applyNow = false)`
  - Adds items to the row identified by `rowId`.
  - `items` should be `IIdentifiable & JsonData` so the framework can track them.
- `removeRow(rowId, applyNow = false)`
  - Removes a row by ID.
- `moveRowToIndex(rowId, newIndex, applyNow = false)`
  - Moves an existing row to a new index.

**Row state & visibility**

- `changeRowVisibility(rowId, isVisible, applyNow = false)`
  - Sets `isHidden` on a row.
- `changeRowEnabled(rowId, isEnabled, applyNow = false)`
  - Sets `isEnabled` on a row.

**Batching & invalidation**

- `applyUpdates()`
  - Applies all queued changes and emits a consolidated `IDataSourceChange[]` to the attached CollectionView.
- `onInvalidate(changes: IDataSourceChange[])`
  - Callback that CollectionView registers; called whenever pending changes are applied.
  - `IDataSourceChange` uses `DataSourceChangeType` to describe what changed (`AddRow`, `RemoveRow`, `UpdateRow`, `AddItemsToRow`, `ChangeRowHidden`, etc.).

**Usage notes**

- Prefer **batching** multiple operations followed by a single `applyUpdates()` to keep animations smooth.
- Use `applyNow = true` only when you explicitly need the UI to update immediately (e.g. disabling a row before firing a load‑more request).

## Defining a Screen with CollectionView

There are two layers to defining a screen:

1. **DataSource layer** – strongly‑typed rows and items (`ICollectionViewDataSourceRow`) used by CollectionView.
2. **Screen JSON layer** – higher‑level JSON structure (sections → rows) that you typically construct from server responses or RN config and then map into `ListDataSource`.

### Minimal example

**TypeScript: build a single‑row list**

```ts
import { ListDataSource } from '@hs-src/hosanna-list/ListDataSource';
import {
  ICollectionViewDataSourceRow,
  CollectionViewRowDataMode,
  RowState,
} from '@hs-src/hosanna-list/CollectionViewAPI';

type Movie = { id: string; title: string; imageUrl: string };

const featuredRow: ICollectionViewDataSourceRow<Movie> = {
  id: 'featured',
  sectionName: 'home',
  data: { title: 'Featured' },
  items: [
    {
      id: 'movie-1',
      title: 'Example Movie',
      imageUrl: 'https://…/poster1.jpg',
    },
    {
      id: 'movie-2',
      title: 'Another Movie',
      imageUrl: 'https://…/poster2.jpg',
    },
  ],
  settingsKey: 'rows.regular.poster', // from app.config.json
  dataMode: CollectionViewRowDataMode.Inline,
  state: RowState.Ready,
};

const dataSource = new ListDataSource();
dataSource.appendRows([featuredRow], true); // applyNow = true to render immediately
```

In a typical screen component you would then wire this `dataSource` into a `CollectionView` instance using the platform’s usual Hosanna wiring (RN host, Roku screen, etc.).

### Full example that generates an entire screen

**Screen JSON (sections → rows → items)**

This is a **screen‑level** JSON structure that you might get from a CMS or define in RN. It is not the same as `app.config.json` – instead, you map it into `ICollectionViewDataSourceRow` plus row settings keys.

```json
{
  "id": "homeScreen",
  "sections": [
    {
      "id": "heroSection",
      "header": {
        "title": "Featured",
        "fragment": "headerComponents.withBackground"
      },
      "rows": [
        {
          "id": "heroRow",
          "sectionName": "heroSection",
          "settingsKey": "rows.hero",
          "data": { "label": "Featured" },
          "items": [
            { "id": "m1", "title": "Movie 1", "imageUrl": "https://…/m1.jpg" },
            { "id": "m2", "title": "Movie 2", "imageUrl": "https://…/m2.jpg" }
          ],
          "selectTriggers": ["app://showScreen:details"],
          "focusTriggers": ["cv://scrollToIndices:0:0"]
        }
      ]
    },
    {
      "id": "continueSection",
      "header": {
        "title": "Continue Watching",
        "fragment": "headerComponents.default"
      },
      "rows": [
        {
          "id": "continueRow",
          "sectionName": "continueSection",
          "settingsKey": "rows.regularWithFunction",
          "data": { "label": "Continue Watching" },
          "items": [
            {
              "id": "m3",
              "title": "Movie 3",
              "imageUrl": "https://…/m3.jpg",
              "progress": 0.7
            }
          ],
          "selectTriggers": ["app://play:m3"]
        }
      ]
    }
  ]
}
```

Your mapping layer converts each `row` object into an `ICollectionViewDataSourceRow`, filling `settingsKey`, `sectionName`, `data`, `items`, and trigger arrays as appropriate. Row and cell layout then come entirely from `app.config.json`.

## View JSON Specification

This section focuses on the **screen JSON** (sections → rows → cells/items) and how it ties into CollectionView, AppConfig, and the DSL.

### Top-level properties

- **`id: string`** – screen identifier (used in navigation, diagnostics, etc.).
- **`sections: Section[]`** – ordered list of sections that appear on the screen.
- **`background?`** – optional background color or image metadata.
- **`themeOverrides?`** – optional overrides applied on top of the global theme.

### `sections[]`

Each section is a logical grouping of one or more rows that share a heading or context.

Section shape:

```json
{
  "id": "heroSection",
  "header": {
    "title": "Featured",
    "fragment": "headerComponents.default",
    "data": { "label": "Featured" }
  },
  "footer": {
    "fragment": "headerComponents.multiLine",
    "data": {
      "label": "More from this channel",
      "subtitle": "Because you watched X"
    }
  },
  "rows": [
    /* row configs */
  ]
}
```

Key properties:

- **`id`** – section identifier; usually mirrored into `sectionName` on rows.
- **`header?` / `footer?`**
  - `title?` – convenience text (can also be bound through `data`).
  - `fragment?: string` – key into `app.config.json.headerComponents.*`.
  - `data?: JsonData` – object used as `${data.*}` inside the header/footer fragment.
- **`rows: Row[]`** – ordered list of rows.

### `rows[]`

Rows map almost 1:1 to `ICollectionViewDataSourceRow`. Screen JSON rows are converted into data source rows by the mapping layer.

Row shape (screen JSON):

```json
{
  "id": "continueRow",
  "sectionName": "continueSection",
  "settingsKey": "rows.regularWithFunction",
  "settingsOverrides": {
    "focusSettings": {
      "focusedScale": 1.05
    }
  },
  "data": { "label": "Continue Watching" },
  "items": [
    {
      "id": "m3",
      "title": "Movie 3",
      "imageUrl": "https://…/m3.jpg",
      "watchedPercent": 70
    }
  ],
  "selectTriggers": ["app://showScreen:details"],
  "focusTriggers": ["cv://scrollToIndices:1:0"],
  "optionsTriggers": ["app://showDialog:movieOptions"]
}
```

Important row‑level concepts:

- **Layout & behavior via `settingsKey` / `settingsOverrides`**
  - `settingsKey` maps to `app.config.json.rows.*` (e.g. `"rows.regularWithFunction"`).
  - `settingsOverrides` is merged into the resolved `ICollectionViewRowSettings`.
- **Focus & interaction**
  - `selectTriggers`, `longPressSelectTriggers`, `focusTriggers`, `optionsTriggers` map directly to the DSL Manager events.
  - `tabGroupName` / `sectionName` are used by DSL commands like `ds://selectTabItem:groupName`.

### `cells[]` / item representation

CollectionView does **not** work with arbitrary “cell JSON” per row; instead, **items are plain data objects**, and each row’s `settingsKey` points to a **cell fragment** in `app.config.json` that knows how to render that data.

Typical item shape:

```json
{
  "id": "m1",
  "title": "Movie 1",
  "imageUrl": "https://…/m1.jpg",
  "subtitle": "2024 • Comedy",
  "progress": 0.3
}
```

The corresponding cell fragment might be `cells.regularWithFunction` in `app.config.json`, which binds `${data.title}`, `${data.imageUrl}`, and uses functions for progress.

Conceptually, you can still think of the screen as having “cells”, but technically:

- **Row** = `ICollectionViewDataSourceRow`
- **Item** = element of `row.items`
- **Cell** = view fragment + item data at render time

### Supported cell “types”

We use **fragments + Hosanna primitives** instead of explicit `TextCell`/`ImageCell` classes. Common patterns you should be aware of:

- **TextCell** – fragments built around a `Label` node (e.g. header labels, list text).
- **ImageCell** – fragments built around a `Poster` node (images, posters, thumbnails).
- **ButtonCell** – fragments mapped from `controls.Button.*` styles in `app.config.json`.
- **CustomCell** – any fragment under `cells.*` or `baseViewFragment.*` (e.g. hero tiles, EPG entries, product cards).

You select which pattern to use via:

- Row `settingsKey` (e.g. `"rows.hero"` + `"cellSettingsKey": "cells.hero"` inside row settings), and
- Fragment keys in `app.config.json` (`cells.regular`, `cells.poster`, `baseViewFragment.regular`, etc.).

### View Fragments (AppConfig)

Fragments are defined in `app.config.json` and hydrated into `IViewFragment` and `IViewFragmentStyle` at runtime. They are the **reusable building blocks** for cells, headers, and independent view fragments.

A typical cell fragment (simplified from `app.config.json`):

```json
"cells": {
  "regularWithFunction": {
    "$supportsDataMap": true,
    "views": {
      "base": [
        {
          "id": "poster",
          "subType": "Poster",
          "uri": "${data.imageUrl}",
          "width": 384,
          "height": 216
        },
        {
          "id": "progressBackground",
          "subType": "Rectangle",
          "width": 258,
          "height": 3,
          "translation": [63, 231]
        },
        {
          "id": "progressForeground",
          "subType": "Rectangle",
          "width": "${fn.getProgressWidth(258,'22',true)}",
          "height": "${fn.getProgressHeight(3)}",
          "translation": [63, 231]
        }
      ],
      "normal": {
        "poster": { "opacity": 1.0 }
      },
      "focused": {
        "poster": { "opacity": 1.0 }
      }
    }
  }
}
```

Key fragment concepts:

- **`$supportsDataMap`** – enables `${data.*}`, `${view.*}`, and `${fn.*}` expressions and data maps.
- **`views.base[]`** – static view tree (Hosanna primitives such as `Poster`, `Label`, `Rectangle`).
- **`views.normal / views.focused / views.selected / …`** – state‑based overrides keyed by `id` of base views.
- **Callbacks** – optional `callbacks` block describing fragment callbacks by name (see next section).

### Fragment focus animation

Use configured styles to interpolate child fields between fixed state values.
Use a progress callback for effects that depend on item data or app logic.
Both approaches follow CollectionView’s scroll animation.
[Fragment focus animation guide](fragment-focus-animation.md)

### Fragment callbacks (non‑DSL callbacks)

Fragments can declare **lifecycle callbacks** in `app.config.json`:

```json
"cells": {
  "regularWithCallbacks": {
    "$supportsDataMap": true,
    "callbacks": {
      "onMount": ["logMountEvent"],
      "onUnmount": ["logUnmountEvent"],
      "onApplyViewStatus": ["logApplyViewStatusEvent"],
      "onDataChange": ["adjustFragmentLayout", "logDataChangeEvent"]
    },
    "views": { /* base / normal / focused */ }
  }
}
```

These callback names are resolved to actual functions through your app’s callback registry (conforming to `ISpecificViewFragmentCallbackHandler` / `ViewFragmentCallbackHandler`). They receive:

- The fragment,
- The host (cell or owning view),
- The current data and `ViewStatus`,
- Optional field/args depending on type.

Use fragment callbacks to:

- Log fragment lifecycle,
- Adjust view properties that are awkward to express purely as styles,
- Bridge from declarative fragments into imperative app logic without touching CollectionView code.

## Actions DSL

The CollectionView DSL Manager lets you declare **string commands** that run when the user focuses, selects, long‑presses, or presses Options on items. You attach these as trigger arrays on rows or items (`selectTriggers`, `focusTriggers`, etc.).

### Command format

Commands follow:

```text
context://verb:arg1:arg2:argN
```

Examples:

- `cv://scrollToIndices:2:5` – scroll CollectionView to row index `2`, item index `5`.
- `ds://setRowHidden:true:heroRow` – hide the row with ID `"heroRow"`.
- `app://showScreen:details` – instruct the host app to show a screen called `"details"`.

### Contexts

- **CollectionView (`cv://`)** – acts on the CollectionView instance.

  - `scrollToIndices:rowIndex:itemIndex`
  - `jumpToIndices:rowIndex:itemIndex`
  - `setContainerClippingRect:x:y:width:height`

- **DataSource (`ds://`)** – mutates the data driving the view.

  - `setRowHidden:hidden:rowId?`
  - `setRowFocusable:focusable:rowId?` (requires appropriate DataSource support)
  - `selectTabItem:tabGroupName`

- **Application (`app://`)** – delegates to app‑level behavior.
  - `play:mediaId`
  - `showScreen:screenId`
  - `showDialog:dialogId`

### Mapping events to triggers

The DSL Manager wires the following events to trigger arrays:

- **Item Selected** → `selectTriggers`
- **Item Long‑Press Selected** → `longPressSelectTriggers`
- **Options Key Pressed** → `optionsTriggers`
- **Item Focused** → `focusTriggers`

You can declare triggers at:

- **Row level** – reusable behavior for all items in a row (e.g. scroll another row when any item is focused).
- **Item level** – item‑specific behavior (e.g. play a specific video or show a custom dialog).

Example row with triggers:

```ts
const row: ICollectionViewDataSourceRow = {
  id: 'movieRow',
  data: { label: 'Movies' },
  items: movieItems,
  settingsKey: 'rows.regular.poster',
  selectTriggers: ['app://showScreen:details'],
  focusTriggers: ['cv://setContainerClippingRect:0:231:1920:1080'],
};
```

Example item with triggers:

```ts
const item = {
  id: 'm123',
  title: 'Some Movie',
  selectTriggers: ['app://play:m123'],
  optionsTriggers: ['app://showDialog:movieOptions'],
};
```

### Tabs via DSL

Tabbed layouts are built by combining row settings in `app.config.json` with DSL commands:

- Tab header rows use `tabGroupName` + `tabGroupSelector: true` in row settings, and items with `tabId`.
- Content rows use `tabGroupName` and row IDs matching those `tabId` values.
- Selector items use `selectTriggers: ["ds://selectTabItem:tabGroupName"]`.

The DSL Manager then:

- Hides/shows content rows in the group,
- Can update row state/visibility,
- Ensures only the selected tab’s content is visible.

## Styling & Theming

CollectionView screens are styled entirely through `app.config.json` and theme tokens.

### Theme tokens

Under `"theme"` you define colors and fonts:

- `theme.colors.*` – named color tokens (e.g. `"background"`, `"grayscale500"`, `"red-danger-500"`).
- `theme.fonts.*` – font + size tokens (e.g. `"text-regular-20"`, `"heading-36"`).

In styles and fragments, you reference them using `~`:

- `"color": "~theme.colors.white"`
- `"fontKey": "~theme.fonts.text-regular-20"`

### Row and cell settings

Row settings live under `"rows"` in `app.config.json` and map to `ICollectionViewRowSettings`. Example (simplified):

```json
"rows": {
  "regular": {
    "focusSettings": {
      "feedbackOffsets": [4, 4, -4, -4],
      "indicatorImageUri": "pkg:/input-focusrect.9.png",
      "transitionType": "instant"
    },
    "headerSettings": {
      "headerAppearance": "onTop",
      "height": 51,
      "labelOffset": [255, 0],
      "fontKey": "mediumBold, 30"
    },
    "contentOffset": [255, 0],
    "cellSize": [384, 216],
    "height": 317,
    "spacing": 15,
    "screenPosition": [0, 100],
    "cellSettingsKey": "cells.regular"
  }
}
```

### Focus indicator transitions

`CollectionView` owns one shared focus-indicator poster. Set
`focusIndicatorTransitionType` on the CollectionView to choose its default behavior, or set
`focusSettings.transitionType` on a row or item to override that default:

- `continuous` (default) interpolates the shared poster's geometry during focus movement.
- `instant` snaps the poster to a visible target once and performs no per-frame geometry updates.
  If horizontal or vertical content must scroll before the target reaches its focus anchor, the
  poster stays hidden during that settling interval and pops in at the final cell.
- `startEnd` fades at the fixed source and destination endpoints, switching geometry once while
  opacity is zero. Overlapping rapid taps and directional holds remain partially visible across
  intermediate cells, then resolve at the settled endpoint. A hold resolves immediately at the
  first/last reachable cell even before key-up.

The row/item override applies to the destination target. Keep indicator configuration in
CollectionView or row focus settings when possible; creating focus-indicator views inside each
cell defeats pooling and adds avoidable SceneGraph work on Roku.

Internally, each transition type is implemented by a focus-transition strategy. CollectionView
publishes navigation and settled-layout lifecycle events, while `CollectionViewFocusManager`
selects the destination strategy and retains ownership of the single pooled poster. Strategies
own only their mode-specific state; row layouts remain the source of cell geometry.

Directional holds remain owned by CollectionView while it can move through rows or items. Once
the collection settles at an edge, a concrete `nextFocusMap` entry for that direction hands the
still-held gesture back to the normal focus graph, so repeat navigation can continue through
regular Hosanna controls. The same handoff works in reverse: a hold that enters CollectionView
is adopted by its existing long-press traversal. Without an explicit, resolvable edge,
CollectionView keeps the hold contained at its boundary as before.

#### Row Height Configuration

Row height is managed through two properties:

- **`height` (in settings)**: This becomes the row's `initialHeight` when the row is configured. It's an optional value that can be defined in `app.config.json` row settings. If provided, it serves as a base value for height calculation.

- **`calculatedHeight`**: This is the actual height used for layout and rendering. It's automatically calculated by the row type's `calculateRowHeight()` method, which takes into account:
  - The `initialHeight` value (if set)
  - Row-specific factors such as:
    - Number of items and their sizes (for `ListRow`)
    - Grid layout dimensions (for `GridRow`)
    - Header height
    - Cell padding/spacing
    - Other row-type-specific calculations

**How it works:**

1. When a row is configured, `height` from settings is stored as `initialHeight`
2. `updateLayoutConstants()` is called, which invokes `calculateRowHeight()`
3. `calculateRowHeight()` uses row-type-specific logic to compute the final `calculatedHeight`
4. The row's `getHeight()` method returns `calculatedHeight` (or 0 if the row is hidden or has no items)

**Example:**

- For a `ListRow` with `height: 400` in settings and 3 items of height 120 each:
  - `initialHeight = 400`
  - `calculatedHeight` = headerHeight + (3 × itemHeight) - spacing
  - If `initialHeight` is provided and valid, it may override the calculated value depending on row type logic

**Dynamic Updates:**
You can update row height at runtime using `UpdateRowConfiguration()`:

```typescript
dataSource.UpdateRowConfiguration(row, {
  initialHeight: 500, // Update the initial height
  calculatedHeight: 600, // Or directly set calculated height
});
```

#### Variable Cell Width Configuration

**Important:** Variable cell width is only available for `HorizontalRow` row types. This feature allows each cell in a horizontal row to have a different width, which is useful for displaying text-based content where cell widths depend on the content length.

**Setup in `app.config.json`:**

To enable variable cell widths, set `isVariableWidth: true` in your row settings:

```json
"rows": {
  "textDataSourceVariableWidth": {
    "$extends": "rows.regularDataSource",
    "headerSettings": {
      "headerAppearance": "onTop",
      "height": 51,
      "labelOffset": [255, 0],
      "fontKey": "MediumBold, 30"
    },
    "cellSettingsKey": "cells.textDataSourceVariableWidth",
    "cellSize": [384, 90],  // Used as fallback/default width
    "height": 150,
    "isVariableWidth": true  // Enable variable width feature
  },
  "textDataSourceVariableWidthFloating": {
    "$extends": "rows.textDataSourceVariableWidth",
    "viewportWidth": 1600,
    "cellSettingsKey": "cells.textDataSourceVariableWidthFloating",
    "focusSettings": {
      "horizAnimSettings": "floating"  // Supports floating focus animation
    }
  }
}
```

**Row Callback Setup:**

You must register an `OnVariableWidthContentReady` callback for rows with variable widths. This is a **dedicated callback type** specifically for variable width rows (separate from `OnContentReady`). The callback is automatically invoked:

- When the row's content is ready (immediately for non-dynamic rows, or after data loads for dynamic rows)
- When new items are added to the row (the callback is invoked with only the new items, and the layout automatically merges them with existing widths/positions)
- When items are removed (the layout automatically adjusts positions)
- When items are updated (the layout automatically recalculates positions if the width changes)

**Important:** Unlike `OnContentReady` which accepts an array of handlers, `OnVariableWidthContentReady` accepts a **single callback function** that returns `{ widths: number[], positions: number[] }`.

**Example: Registering the Row Callback**

```typescript
import {
  IRowCallbacksProvider,
  RowCallbackType,
  IBaseCollectionViewRow,
  ICollectionViewDataSourceRow,
  VariableWidthRowCallbackHandler,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

class MyScreen {
  @inject() rowCallbacksProvider!: IRowCallbacksProvider;
  @inject() measurementUtils!: MeasurementUtils;

  private registerCallbacks(): void {
    // Register OnVariableWidthContentReady callback for variable width rows
    // Note: This is a single callback function, not an array
    const variableWidthHandler: VariableWidthRowCallbackHandler = (
      row: IBaseCollectionViewRow,
      content: ICollectionViewDataSourceRow
    ) => {
      const items = content.items ?? [];
      const widths: number[] = [];
      const positions: number[] = [];
      let currentPosition = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        // Calculate width based on item content (e.g., text length)
        const width = this.calculateWidthForItem(item);
        widths.push(width);
        positions.push(currentPosition);
        // Add cell padding between items
        currentPosition += width + (row as HorizontalRow).cellPadding;
      }

      // Return widths and positions - the layout will automatically call setCellWidthsAndPositions
      return { widths, positions };
    };

    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnVariableWidthContentReady,
      'setupVariableCellWidths',
      variableWidthHandler
    );
  }

  private calculateWidthForItem(item: JsonData): number {
    const padding = 24; // Horizontal padding for each cell
    const textSize = this.measurementUtils.getTextSize({
      text: item.title ?? '',
      fontKey: '',
      fontStyleKey: 'theme.fonts.heading-32',
      wrap: false,
      maxLines: 0,
      numLines: 0,
      size: [0, 0],
      lineSpacing: 0,
      monospacedDigits: false,
    });

    return textSize.width + 2 * padding;
  }
}
```

**Attaching the Callback to Rows:**

In your row data, specify the callback name as a **string** (not an array) in `callbacks.onVariableWidthContentReady`:

```typescript
const row: ICollectionViewDataSourceRow = {
  id: 'variableWidthRow',
  settingsKey: 'rows.textDataSourceVariableWidth',
  items: [
    { id: 'item1', title: 'Short' },
    { id: 'item2', title: 'Much Longer Title' },
    { id: 'item3', title: 'Medium' },
  ],
  callbacks: {
    onVariableWidthContentReady: 'setupVariableCellWidths', // Single callback name (string, not array)
  },
};
```

**Cell Callback for Dynamic Width Updates:**

For cells that need to adjust their internal layout based on the calculated cell width, you can use an `onDataChange` callback in the cell fragment definition:

```json
"cells": {
  "textDataSourceVariableWidthFloating": {
    "$supportsDataMap": true,
    "callbacks": {
      "onDataChange": ["getVariableCellLabelWidth"]
    },
    "views": {
      "base": [
        {
          "id": "background",
          "subType": "Rectangle",
          "height": 90,
          "color": "#FFFF00"
        },
        {
          "id": "label",
          "subType": "label",
          "text": "${data.title}",
          "fontKey": "~theme.fonts.heading-32",
          "color": "~theme.colors.lightGrey",
          "height": 90,
          "horizAlign": "center",
          "vertAlign": "center"
        }
      ]
    }
  }
}
```

**Example: Registering the Cell Callback**

```typescript
import {
  ViewFragmentCallbackType,
  ViewFragmentCallbackHandler,
} from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import {
  ISGNLabel,
  ISGNRectangle,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
  ViewFragmentCallbackType.OnDataChange,
  'getVariableCellLabelWidth',
  (host, fragment, data, status) => {
    // Get the calculated cell width from the row
    const cellWidth = (host as BaseCell).getCellWidth();

    // Update label width to match cell width
    const label = fragment.viewsById['label'] as ISGNLabel;
    label.width = cellWidth;

    // Update background width to match cell width
    const background = fragment.viewsById['background'] as ISGNRectangle;
    background.width = cellWidth;
  }
);
```

**How It Works:**

1. **Row Setup**: Set `isVariableWidth: true` in row settings in `app.config.json`.
2. **Callback Registration**: Register an `OnVariableWidthContentReady` callback handler that calculates widths and positions for items.
3. **Content Ready**: When row content is ready (immediately for inline rows, after loading for dynamic rows), the `OnVariableWidthContentReady` callback is automatically invoked.
4. **Width Calculation**: The callback calculates the width for each cell based on item content (e.g., text measurement) and returns `{ widths, positions }`.
5. **Layout Update**: The framework automatically calls `layout.setCellWidthsAndPositions(widths, positions)` with the returned values.
6. **Cell Rendering**: The layout uses these arrays instead of the fixed `cellSize[0]` for positioning and width calculations.
7. **Dynamic Updates**: When items are added, removed, or updated:
   - **Adding items**: The callback is invoked with only the new items, and the framework automatically merges the new widths/positions with existing ones.
   - **Removing items**: The framework automatically removes the corresponding widths/positions and adjusts subsequent positions.
   - **Updating items**: If an item's width changes, the callback is invoked and the framework automatically adjusts subsequent positions.
8. **Cell Callback (Optional)**: If cells need to adjust internal views based on the calculated width, use `onDataChange` callback and call `getCellWidth()` to get the current cell width.

**Dynamic Updates:**

The framework automatically handles layout updates when items are added, removed, or updated:

- **Adding Items**: When you call `dataSource.appendItemsToRow()` or `dataSource.addLoadedItemsToRow()`, the `OnVariableWidthContentReady` callback is invoked with only the new items. The callback should calculate widths/positions starting from position 0, and the framework automatically merges them with existing widths/positions by offsetting the new positions.

- **Removing Items**: When you call `dataSource.removeItemsFromRow()`, the framework automatically removes the corresponding widths/positions and adjusts subsequent positions to account for the removed items.

- **Updating Items**: When you call `dataSource.updateItem()`, if the item's width changes, the callback is invoked with the updated item and the framework automatically adjusts subsequent positions.

**Notes:**

- Variable width rows work with both fixed and floating focus animation styles.
- The `OnVariableWidthContentReady` callback is a **single function** (not an array like `OnContentReady`).
- The callback **returns** `{ widths: number[], positions: number[] }` instead of calling `setCellWidthsAndPositions` directly.
- For dynamic rows, the callback is invoked after items are loaded.
- The `cellSize[0]` value in row settings is used as a fallback/default width if variable widths are not yet set.
- Cell padding (`cellPadding`) is automatically accounted for between cells when calculating positions.
- When adding new items, the callback receives only the new items - you should calculate widths/positions starting from position 0, and the framework will automatically offset them based on existing content.
- The callback is automatically invoked when content becomes ready - you don't need to manually trigger it.

Cell fragments are under `"cells"` (see fragment example above). They are responsible for how each item is drawn.

### Dynamic styles with functions

In fragments you can use `${fn.*(...)}` expressions to compute style values dynamically. Examples in `app.config.json`:

- `"width": "${fn.getProgressWidth(258,'22',true)}"`
- `"width": "${fn.getEPGProgramWidth(150,true)}"`

Function arguments are parsed as:

- Booleans: `true`, `false`
- `null`, `undefined`
- Numbers: `42`, `3.14`
- Strings: `'text'` or `"text"`

Function mappings are parsed according to the `parseFunctionMapping` rules in `AppConfig.ts`. Your functions are exposed via the `fn` namespace and receive whatever context your app provides (typically data and layout information).

Dynamic styles combine with `$extends` and theme tokens to give you:

- Reusable base styles (`$extends`).
- Data‑dependent overrides (via `${data.*}` and `${fn.*}`).
- Resolution awareness via `$RES$` substitution in bindings (e.g. `"${data.imageUri$RES$}"`).

### EPG Program Layout Configuration

The EPG (Electronic Program Guide) component uses `EPGProgramLayout` to render program items with channel labels. The channel label styling can be configured via `app.config.json` under `controls.EPGProgramLayout.channelLabelGroup.normal`.

**Configuration Structure:**

```json
"controls": {
  "EPGProgramLayout": {
    "channelLabelGroup": {
      "normal": {
        "textColor": "#ff0000",
        "fontKey": "~theme.fonts.text-bold-24",
        "backgroundColor": "#2F373F4D",
        "backgroundImageUri": "pkg:/assets/images/controls/button-background@res.9.png"
      }
    }
  }
}
```

**Configuration Properties:**

- **`textColor`** (string, optional): Text color for the channel label. Defaults to `#000000` if not specified.
- **`fontKey`** (string, optional): Font key reference (e.g., `"~theme.fonts.text-bold-24"`). Can reference theme fonts or direct font paths. Defaults to empty string if not specified.
- **`backgroundColor`** (string, optional): Background color for the channel label group (used as blend color for the background image). Defaults to `#ffffff` if not specified.
- **`backgroundImageUri`** (string, optional): URI path to the background image for the channel label group. Defaults to empty string if not specified.

**Fallback Behavior:**

If the configuration is missing or properties are undefined, `EPGProgramLayout` will use sensible defaults:

- Missing `textColor` → `#000000` (black)
- Missing `fontKey` → empty string (no font override)
- Missing `backgroundColor` → `#ffffff` (white)
- Missing `backgroundImageUri` → empty string (no background image)

**Example Usage:**

```json
"controls": {
  "EPGProgramLayout": {
    "channelLabelGroup": {
      "normal": {
        "textColor": "~theme.colors.white",
        "fontKey": "~theme.fonts.text-bold-24",
        "backgroundColor": "~theme.colors.grayscale100-35",
        "backgroundImageUri": "pkg:/assets/images/controls/button-background@res.9.png"
      }
    }
  }
}
```

This configuration allows you to customize the appearance of channel labels in EPG views without modifying code, making it easy to adapt to different themes and branding requirements.

---

This document intentionally focuses only on **public, developer‑facing APIs and configuration**:

- Use `ListDataSource` and `ICollectionViewDataSourceRow` to manage rows and items.
- Use `app.config.json` for row settings, cell fragments, view fragments, and themes.
- Use DSL triggers and fragment callbacks when you need behavior, not new imperative code.

All layout, pooling, focus, and rendering details are handled internally by CollectionView; you should not need to depend on its implementation classes directly.
