# CollectionView (list): mixed cell style keys

Horizontal list / grid rows normally use **one** DynamicCell pool key for every tile: `settings.cellSettingsKey` (default `cells.default`). Loading placeholders use `settings.loadingCellStyleKey`.

**Mixed mode** lets each **item** pick its own cell style key so a single row can render different tile layouts (hero vs rail card, collection vs category, and so on) while still pooling `DynamicCell` instances per key.

## Enable on the row

Set `useMixedCellStyleKeys` on the row’s **inline settings** (or resolved row settings JSON):

```json
{
  "id": "example-row",
  "settingsKey": "rows.exampleRail",
  "settings": {
    "useMixedCellStyleKeys": true,
    "cellSettingsKey": "cells.fallbackTile",
    "loadingCellStyleKey": "cells.loadingTile",
    "cellSize": [320, 180],
    "headerSettings": { "headerAppearance": "none" }
  },
  "items": [
    { "id": "1", "title": "Hero", "cellSettingsKey": "cells.heroTile" },
    { "id": "2", "title": "Standard" }
  ]
}
```

Resolution when mixed mode is on:

- If the item is a **loading placeholder** (`isLoadingItem`), the row uses **`loadingCellStyleKey`**.
- Otherwise the pool key is **`item.cellSettingsKey`** if present, else **`settings.cellSettingsKey`** (fallback for items that omit the field).

Implementation: `BaseCollectionViewRow` copies `settings.useMixedCellStyleKeys` / `cellSettingsKey` from content; `BaseCollectionViewLayout.getCell` chooses the key passed to `instancePool.get`.

## Define the styles (where the keys point)

Each string value is a **style key** into your app’s ViewFragment / cell configuration (the same place you define `cells.default`, hero tiles, etc.). Add or reuse entries so every key you reference from the row or items exists in config—for example under `cells.*` fragments referenced by your row’s `settingsKey` / global style map. See [style-registry.md](./style-registry.md) and [view-fragments.md](./view-fragments.md).

## Set keys on items (data layer)

Put `cellSettingsKey` on objects in **`items`** when you build or adapt API data (TypeScript adapters, JSON generators, etc.). It is optional on each item; omit it to use the row’s `cellSettingsKey`.

Choose each item’s style key in the application data adapter. For example,
promoted items can use one existing style and regular items another.

Minimal adapter-style example:

```typescript
for (const item of items) {
  item.cellSettingsKey = item.isPromoted ? 'cells.promotedTile' : 'cells.standardTile';
}
```

Ensure the row’s resolved settings set **`useMixedCellStyleKeys`: true** wherever that row should honor per-item keys (often via the row’s `settingsKey` JSON for that row type).

**Example app:** open the examples springboard → *Collection Views* → **Mixed cell style keys** (`CollectionViewMixedCellStyleKeysRig`). It uses one horizontal row and three `cells.mixedRig*` styles defined in `assets/meta/app.config.json`.
