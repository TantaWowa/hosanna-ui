# CollectionView fragment focus animation

**Start with configured styles.** If the effect interpolates a supported child field between values you can write in `app.config.json`, let the framework compute and apply it. Use a callback when the effect needs a custom formula, depends on item data, or coordinates several fields using app logic.

Both approaches follow CollectionView’s scroll animation. `focusPercent` tracks the cell gaining or losing focus. `rowFocusPercent` tracks the row and can drive subscribed cells and a custom fragment header. Both publish values from 0 to 1. During horizontal navigation, row progress stays the same.

## Configure the effect in app.config

These examples fade the same rectangle from **0.45** to **1** as item focus moves. Add these entries under `cells` in `app.config.json` and set the row’s `cellSettingsKey` to `cells.focusCardConfigured` or `cells.focusCardCallback` to try either approach.

```json
{
  "cells": {
    "focusCardBase": {
      "views": {
        "base": [
          { "id": "surface", "subType": "Rectangle", "width": 240, "height": 140,
            "color": "#12758C", "opacity": 0.45 }
        ],
        "normal": {}
      }
    },
    "focusCardConfigured": {
      "$extends": "cells.focusCardBase",
      "animated": {
        "progress": "focusPercent",
        "properties": { "surface": ["opacity"] }
      },
      "views": {
        "normal": { "surface": { "opacity": 0.45 } },
        "focused": { "surface": { "opacity": 1 } }
      }
    },
    "focusCardCallback": {
      "$extends": "cells.focusCardBase",
      "callbacks": {
        "onFocusPercentChanged": ["updateCardOpacity"]
      }
    }
  }
}
```

Configured tracks require static values in `views.normal` and `views.focused`. A selected item can override either endpoint with `views.selected` and `views.focusSelected`. When a row remembers its last focused card, `views.focusFootprint` can supply a different starting value for that card as focus returns. Each omitted endpoint falls back to the corresponding normal or focused value. If a selected, focused-selected, or footprint field uses a computed value, the status supplies that field while active. Other fields on the same card can still interpolate.

Disabled, error, and interacted (pointer-pressed) styles take precedence while active. Progress continues to update, so leaving one of these states immediately restores the field at its current percentage. Returning a fragment to the provider pool clears its progress and restores its normal style.

Supported fields are `opacity`, `width`, `scale`, `translation`, `color`, and `blendColor`. On Roku, an `hs_shape` uses a nine-patch Poster. Its width and translation change through ordinary status styles so the image keeps its compiled offsets and load size. To move a shape with focus progress, animate the translation of its parent Group.

Use `"progress": "rowFocusPercent"` for a row effect. An array of descriptors lets a cell use item progress for one field and row progress for another. The descriptor owns its listed child fields, so give data maps and constraints their own fields.

## Calculate the effect in a callback

Register the callback before CollectionView acquires the fragment. The snippet assumes you already have the app’s `viewFragmentProvider` and have imported `ViewFragmentCallbackType` and `ViewFragmentFocusPercentCallbackHandler` from `AppConfig`.

```typescript
viewFragmentProvider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
  ViewFragmentCallbackType.OnFocusPercentChanged,
  'updateCardOpacity',
  (fragment, percent) => {
    fragment.viewsById['surface'].setField('opacity', 0.45 + 0.55 * percent);
  },
);
```

With `cells.focusCardCallback`, this handler owns `surface.opacity`. Its initial value lives in `views.base`. Keep that field out of status styles, data maps, and constraints so they cannot override the value the handler writes. If the effect depends on selection or item data, make sure it is also recomputed when that input changes. CollectionView can skip an unchanged percentage, so a selection change alone may leave a percentage-driven callback idle.

For row progress, register `OnRowFocusPercentChanged` and reference the name under `onRowFocusPercentChanged` in the style. [Callback reference](../ui/view-fragments.md#collectionview-focus-percentages)

## A data-driven callback from the rig

Open **Collection Views → Fragment Animation**. Press Up from the first row to reach the mode buttons, move right to **Data-driven callback**, press OK, and press Down to enter the collection. Move focus across the Ocean, Ember, and Orchid rows. All 18 cards share one fragment style. Each row supplies a palette, each item supplies its maximum bar width, and CollectionView supplies the current focus progress.

Here is the item mapping for the Ocean row. Every row uses `cellSettingsKey: 'cells.dataDrivenFocusBar'`.

```typescript
const rowStyle = { id: 'ocean', label: 'Ocean', surfaceColor: '#17354A', trackColor: '#345E77', fillColor: '#66E3FF', widths: [80, 160, 240, 120, 200, 100] };
const items = rowStyle.widths.map((maxBarWidth, index) => ({
  id: `${rowStyle.id}-${index + 1}`,
  title: `${maxBarWidth} px`,
  maxBarWidth,
  surfaceColor: rowStyle.surfaceColor,
  trackColor: rowStyle.trackColor,
  fillColor: rowStyle.fillColor,
}));
```

The entry under `cells` binds `maxBarWidth` to the dim track and binds row colors to the card, track, and fill. The bright fill has its own width and is updated by the callback.

```json
{
  "dataDrivenFocusBar": {
    "$supportsDataMap": true,
    "callbacks": { "onFocusPercentChanged": ["updateDataDrivenFocusBar"] },
    "views": {
      "base": [
        { "id": "surface", "subType": "Rectangle", "width": 280, "height": 144, "color": "${data.surfaceColor}" },
        { "id": "title", "subType": "Label", "text": "${data.title}", "fontKey": "~theme.fonts.text-regular-24", "width": 240, "height": 34, "translation": [20, 28] },
        { "id": "focusTrack", "subType": "Rectangle", "width": "${data.maxBarWidth}", "height": 14, "color": "${data.trackColor}", "translation": [20, 90] },
        { "id": "focusFill", "subType": "Rectangle", "width": 0, "height": 14, "color": "${data.fillColor}", "translation": [20, 90] }
      ],
      "normal": {}
    }
  }
}
```

Register the handler before creating the row. This is the handler used by the rig.

```typescript
this.viewFragmentProvider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
  ViewFragmentCallbackType.OnFocusPercentChanged,
  'updateDataDrivenFocusBar',
  (fragment, percent) => {
    const track = fragment.viewsById.focusTrack as ISGNRectangle;
    const fill = fragment.viewsById.focusFill as ISGNRectangle;
    fill.width = track.width * percent;
  },
);
```

For example, Ocean’s second card has a track that is 160 pixels wide. At 50% focus progress, the handler sets its fill to 80 pixels. The fill drops to zero as that card loses focus. If your app can change an item's maximum width while its focus percentage stays steady, recalculate the fill when that data changes as well. The demo uses fixed item data. [Rig source](../../rigs/src/hosanna-ui-examples/rigs/collection-view/CollectionViewFragmentAnimationRig.ts)

## What runs and when

```mermaid
flowchart TD
    A["Fragment created"] --> B["Provider resolves configured tracks and named callbacks"]
    C["Focus moves or jumps"] --> D["CollectionView computes item and row progress"]
    D --> E["Cell or header stores its subscribed progress"]
    B -.-> E
    E --> F{"Changed sample or initial delivery?"}
    F -->|Yes| G["Configured track: framework interpolates style endpoints"]
    F -->|Yes| H["App callback: runs with fragment and percent"]
    F -->|No| I["Skip delivery"]
    G --> J["Write the configured child fields"]
    H --> K["Run app logic and write any callback-owned fields"]
    L["Status changes"] --> M["Apply status styles and reapply configured tracks at current progress"]
```

When a fragment uses both approaches on the same progress source, the configured handler runs before the app’s progress callbacks. Give each animated child field one owner. [Handler registration](../../src/hosanna-ui/views/lib/ViewFragmentProvider.ts) · [Progress delivery](../../src/hosanna-list/DynamicCell.ts)

## Which approach should I use?

| Scenario | Preferred approach |
|---|---|
| Fade, scale, change color, or grow a bar between fixed state values | Configured styles |
| Compute an effect from item data, use a custom curve, or coordinate several outputs from one calculation | Progress callback |
| An existing progress callback already computes values needed by the effect | Reuse that callback if it owns those fields |
| An existing callback handles another concern, such as content binding or a focus event | Keep the callback and configure the visual effect separately |

Yes, you can add animation to a callback that already needs each **progress sample**. For example, if an existing handler computes a nonlinear progress value to crop an image, it can use that same value to fade an overlay. A selection or data-change callback runs when that event occurs. Use CollectionView’s progress samples for effects that follow each step of scrolling. An app can also keep its **progress** callback for its original job while styles animate different fields.

## Verify fragment lifecycle behavior in the rig

Open **Collection Views → Fragment Animation**. From the first card press **Up**, **Right** three times, then **OK** to select **Review checks**. Leave focus on that button. Each subsequent **OK** runs one check and shows the expected and measured values. After check 10, OK starts again.

Press **Down** to focus the review card itself. The white outline follows the outer teal card. The small blue shape inside the card is the shadow sample used in checks 9 and 10. Press **Up** to return to the checks.

| Check | What to look for |
|---|---|
| 1–2 · Focus footprint and interacted | The inherited footprint keeps opacity 0.375 at zero progress. The interacted card stays at 0.75 when it receives half progress. |
| 3–4 · Disabled and error rebind | The same visible card receives a new item version. Its opacity stays at 0.125 when disabled and 0.5 in error. |
| 5–6 · Selected item data | The selected card picks up the rebound item’s 0.625. The focused-selected card uses 0.875. Half progress preserves both computed values. |
| 7–8 · Fragment pool and style update | An independent pooled fragment returns with the same ID, normal status, and opacity 0.25. After a targeted config update, the next acquisition uses the new focused endpoint of 0.75. |
| 9–10 · Shadow geometry | At half progress on Roku the normal Poster has width and load width 116 at [12, 10]. Switching the shadow asset gives 200 at [20, 8]. Opacity is 0.625 in both cases. The browser emulator displays the logical interpolated shape geometry. |

To see the footprint during ordinary navigation, choose **Configured styles**, enter the first row with **Down**, and move up to the mode selector and back down. The card changes from teal to purple and back. **Callbacks** has the same visible behavior.
