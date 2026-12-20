---
id: collections-collectionview-overview
title: CollectionView Overview
description: High-performance, virtualized rows with dynamic fragments and custom views.
sidebar_position: 1
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

### CollectionView

`CollectionView` is Hosanna's large-list surface. It virtualizes rows and cells, recycles view instances, and keeps focus state stable while data changes. Use it for rails, grids, tabbed rows, EPG-style rows, and any list that can grow or load dynamically.

For a hosted TSX screen, [Solid cells, row focus and FlexGrid](../solid-collections.md)
explains how to keep CollectionView in charge of focus and recycling while
rendering cells with Solid components.

## Choosing Between Repeater, ScrollView, and CollectionView

| Content | Use |
| --- | --- |
| A few similar buttons, icons, or badges | `Repeater` |
| One heterogeneous detail page, settings page, or form that extends beyond the viewport | `ScrollView` |
| A data-driven list, rail, grid, EPG, season list, episode list, or collection that can grow | `CollectionView` |

CollectionView is also a strong choice for detail screens and form-like experiences when their sections can be represented as rows or items. It provides better scaling and can use AppConfig fragments for reusable presentation and separately managed layout and style updates.

Do not embed `Repeater`, `ScrollView`, or `ScrollContainer` inside CollectionView cells, custom cells, or supplementary/header views. Use CollectionView rows, cells, headers, and fragments so the collection remains the single owner of focus, scrolling, recycling, and updates.

![CollectionView row and cell layout model](/img/diagrams/collectionview-layout-model.svg "diagram:collectionview-layout-model")

_A CollectionView renders visible rows, each row positions its cells, and focus is tracked by row and item index._

#### Quick Start

<SnippetViewer dataKey='collections-collectionview-basic' />

## Core Model

- **View**: `CollectionView({ id }).dataSource(dataSource)` renders the current `CollectionViewDataSource`.
- **Rows**: each data source row has an `id`, `settingsKey`, optional `settingsOverrides`, optional row `data`, and an `items` array.
- **Settings**: row and cell styles live in `assets/meta/app.config.json` under top-level `rows` and `cells`.
- **Cells**: most rows use `DynamicCell`, which renders fragment JSON and applies `normal`, `focused`, `selected`, and `disabled` state styles.
- **Focus**: `focusedIndices` stores `[rowIndex, itemIndex]`; events expose row and item indices, and helper methods return focused row/item data.

## AppConfig Row and Cell Styles

Rows are configured by style keys such as `rows.regular`. `settingsOverrides` can adjust an individual row without creating a new global style.

```json
{
  "rows": {
    "regular": {
      "rowType": "HorizontalRow",
      "height": 317,
      "contentOffset": [255, 0],
      "cellSize": [384, 216],
      "spacing": 15,
      "screenPosition": [0, 150],
      "cellSettingsKey": "cells.regular",
      "headerSettings": {
        "height": 51,
        "labelOffset": [255, 0],
        "fontKey": "~theme.fonts.heading-24"
      },
      "focusSettings": {
        "indicatorImageUri": "images/input-focusrect.9.png",
        "indicatorAppearance": "onTop"
      }
    }
  }
}
```

Cells use fragment-style config. `$supportsDataMap` enables `${data.*}` bindings; `$RES$` inside a data path is replaced with the active resolution suffix.

```json
{
  "cells": {
    "regular": {
      "$supportsDataMap": true,
      "views": {
        "base": [
          {
            "id": "poster",
            "subType": "Poster",
            "width": 384,
            "height": 216,
            "uri": "${data.imageSet.$RES$}"
          }
        ],
        "normal": {
          "poster": { "loadingBitmapUri": "~theme.images.placeholder" }
        },
        "focused": {
          "poster": { "scale": [1.05, 1.05] }
        }
      }
    }
  }
}
```

## API Surface

- **CollectionView**: `dataSource`, `rowSpacing`, `focusIndicatorAppearance`, `onItemSelected`, `onItemLongPressSelected`, `onOptionsKeyPressed`, `onItemFocus`, `onRowFocus`.
- **Navigation helpers**: `jumpToRow(rowIndex, itemIndex?, force?)`, `scrollToRow(rowIndex, itemIndex?, force?)`, `renderForIndices(rowIndex, itemIndex)`.
- **Focused data helpers**: `getFocusedDataSourceRow()`, `getFocusedDataSourceItem()`, `getDataSourceItemForIndex(rowIndex, itemIndex)`, `getCellForIndex(rowIndex, itemIndex)`.
- **DataSource**: `appendRows`, `replaceAllRows`, `appendItemsToRow`, `removeItemsFromRow`, `updateItem`, `removeRow`, `moveRowToIndex`, `changeRowEnabled`, `ChangeRowHidden`, `applyUpdates`.
- **Pointer support**: mouse hover/click, wheel scrolling, touch drag, horizontal row axis locking, momentum, and pointer focus indicator modes are handled by the web input adapters.

Keep each item's `id` stable when its data or cell style changes. Use
`updateItem()` to notify the CollectionView and refresh a mounted same-ID cell;
do not generate a new ID to force rendering. See
[Update an item without changing its ID](./collectionview-datasource-and-events.md#update-an-item-without-changing-its-id).

## Edge-to-Edge Collections

`CollectionViewSafeAreaBehavior.FullViewportSafeFocus` keeps the collection's drawable viewport edge-to-edge while using native interaction insets for focus positions and the first/last scroll extents. It merges those native values with explicit `scrollInsets`; existing collections default to `None` and retain their current geometry.

```ts
CollectionView({
  id: 'fullViewportFeed',
  width: screenWidth,
  height: screenHeight,
  viewportHeight: screenHeight,
  floatingFocusAreaHeight: screenHeight,
  safeAreaBehavior: CollectionViewSafeAreaBehavior.FullViewportSafeFocus,
  dataSource,
});
```

See [Safe Areas and Edge-to-Edge Screens](/hosanna-ui/docs/ui-and-interaction-safe-areas) for the full screen-policy model and native verification guidance.

## Learn More

- <a href="/hosanna-ui/api/modules/Views_List.CollectionView.html" target="_blank" rel="noopener noreferrer">CollectionView API</a>
- Styles and AppConfig: <a href="/hosanna-ui/docs/ui-and-interaction-style">guide</a>
- Roku Simulator Display and Input: <a href="/hosanna-ui/docs/web-expression-dpi-touch-input">guide</a>
- Safe Areas and Edge-to-Edge Screens: <a href="/hosanna-ui/docs/ui-and-interaction-safe-areas">guide</a>
