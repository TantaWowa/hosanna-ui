# Hosanna UI — Styling, Fragments, Assets & i18n: System Overview

**Audience:** design / design-tooling collaborators (Figma tokens, styling APIs) and anyone
onboarding onto Hosanna's styling stack.
**Status:** **work in progress.** This is a living document whose purpose is to facilitate
cross-team communication — shared vocabulary between design tooling and framework
engineering, and a place to spot mapping gaps early, while styling APIs on both sides are
still soft. Expect it to evolve as those conversations happen. Screenshots are captured live
from the framework's sample apps and rigs; a few remaining captures are marked `TODO (image)`.

Hosanna UI is a declarative TypeScript framework for Roku apps with browser emulation. **Everything visual is data**: theme tokens, component styles, cell/row
layouts, per-state overrides, layout constraints, translations, and even generated shape
bitmaps are all driven by declarative JSON. There is no imperative styling layer. That makes
the system a natural target for a design-token pipeline — the purpose of this document is to
give us shared vocabulary and surface the places where our shapes and yours need to agree
before the styling APIs harden.

---

## 1. The big picture

![The four layers: theme tokens → status-driven style keys → view fragments → hosts](images/styling-overview/diagram-layers.png)

Two styling paths, one config:

1. **Framework controls** (Button, Tag, ComboBox, labels, etc.) are styled by **stateful
   style dictionaries** in the app config's `controls` section, selected by `styleKey`.
2. **Cells, rows, and fragment-hosted UI** are styled by **view fragments** — declarative
   JSON components with data binding and layout constraints — defined under keys like
   `cells.*` and `rows.*` and instantiated by style key.

Both paths share the same primitives (`theme.colors`, `theme.fonts`), the same status model
(`normal / focused / selected / error / disabled`), and the same reference syntax.

---

## 2. Theme tokens and reference syntax

Tokens live in the app config under `theme`:

```jsonc
"theme": {
  "colors": {
    "black": "#000000",
    "white": "#FFFFFF",
    "red": "#EA1D2D",
    "grey1": "#121B24",
    "grey3": "#232D38"
  },
  "fonts": {
    "heading-56":      "pkg:/assets/fonts/Poppins-SemiBold.ttf, 56",
    "heading-36":      "pkg:/assets/fonts/Poppins-SemiBold.ttf, 36",
    "text-regular-24": "pkg:/assets/fonts/Poppins-Regular.ttf, 24",
    "text-bold-16":    "pkg:/assets/fonts/Poppins-Bold.ttf, 16"
  }
}
```

### Color format: `#RRGGBBAA` (RGBA, alpha last)

Hosanna normalizes all color strings to **`#RRGGBBAA`** — RGBA with **alpha last** — across
every platform at render time (`docs/platform-color-formats.md`):

- `#RRGGBB` gets `FF` appended: `#FF0000` → `#FF0000FF` (opaque red).
- `0xRRGGBB` / `0xRRGGBBAA` (Roku-style) are accepted and normalized to the same form.
- **This is RGBA, not ARGB.** Never infer ARGB from a leading `FF`/`00`: `#FFFFFF00` is
  *transparent white*, not opaque white.

Token exports should emit `#RRGGBBAA` (or `#RRGGBB` for fully opaque values) — a Figma
token with per-mode opacity maps directly onto the trailing alpha byte.

### Layering for Roku and browser emulation

The app config layers environment and runtime overrides over one design system
(`docs/config-variants.md`). Both Roku and its browser emulator use the `tv`
expression.

The base file is `assets/meta/app.config.json`. At launch, the loader selects:

1. An explicit `appConfig` launch/query override, given as a short name, filename,
   or path.
2. The expression variant, `app.config.tv.json`.
3. The runtime variant, `app.config.roku.json` or `app.config.web.json`, if the
   expression variant does not exist.
4. The base `app.config.json`.

A variant declares `"$extendFile": "./app.config.json"` at its root to merge over
its parent. Objects merge with child values winning; arrays and scalars replace.
A variant can override type sizes, row/cell settings, or spacing while inheriting
the rest of the token set.

Device presets select the Roku display metrics. For example, `?device=rokuhd`
uses the `tv` expression at 1280×720, so it selects `app.config.tv.json` when
available. See `docs/platform-expressions.md` for runtime identity and display
metrics.

Figma modes can map to these config variants. A semantic token can resolve to a
different value in a chosen variant without changing the components that use it.

### Reference syntax (the token indirection layer)

Any style value can reference another config path with a leading `~`:

```jsonc
"color":           "~theme.colors.white",
"backgroundColor": "~theme.colors.red",
"titleFontKey":    "~theme.fonts.text-regular-32"
```

`AppConfig.get()` resolves `~` references recursively (with caching). This is the hook a
design-token export would target: **a Figma color/typography token maps to a
`theme.colors.*` / `theme.fonts.*` entry, and styles consume it by `~` reference.**

Other substitutions handled at resolution time:

| Token | Where | Expands to |
|---|---|---|
| `~path.to.key` | any style value | the referenced config value (recursive) |
| `@res` | image URIs | resolution suffix `-fhd` / `-hd` / `-sd` (see §8) |
| `@locale` | asset URIs | language suffix `-en`, `-es`, … (see §9) |
| `$RES$` | data-binding paths | current resolution name, e.g. `image.$RES$url` → `image.fhd.url` |
| `{{key\|args}}` | text fields | translated string (see §9) |
| `{{data.path}}` / `${data.path}` | fragment fields | runtime data binding (see §4) |

**Current reality check:** fonts are consistently consumed through token keys
(`fontKey`/`fontStyleKey` → `theme.fonts.*`, ~150 usages). Colors are consumed via
`~theme.colors.*` in *control* styles, but fragment JSON in the wild still frequently
inlines raw hex (`"textColor": "#FFFFFF"`). Closing that gap is a precondition for
token-driven color (see §10).

---

## 3. Control styles: stateful style dictionaries

Framework controls resolve their `styleKey` (e.g. `controls.Button.default`) to an
`IStatefulStyle` — a set of style dictionaries keyed by view status:

```jsonc
"controls": {
  "Button": {
    "default": {
      "normal": {
        "color":           "~theme.colors.white",
        "iconColor":       "~theme.colors.lightGrey",
        "backgroundColor": "~theme.colors.red",
        "backgroundUri":   "pkg:/assets/images/controls/button-details@res.9.png",
        "titleFontKey":    "~theme.fonts.text-regular-32",
        "horizontalAlignment": "left",
        "opacity": 1
      },
      "focused": {
        "color":           "~theme.colors.red",
        "iconColor":       "~theme.colors.white",
        "backgroundColor": "~theme.colors.white"
      }
    },
    "primary":     { /* variant */ },
    "springboard": { /* variant */ }
  }
}
```

- Status set: **`normal` · `focused` · `selected` · `error` · `disabled`**
  (plus a `focuseeSelected` combination key — naming to be standardized).
- Resolution: the view's current status picks the matching dictionary, falling back to
  `normal` (`BaseView.resolveActiveStyleDictionary`).
- Variants (`default`, `primary`, `springboard`, …) are sibling keys under the control name —
  these correspond naturally to Figma component variants.

**The status model is focus-first.** Hosanna targets 10-foot/remote experiences: `focused`
is the primary interactive state and drives most visual differentiation. There is **no
`hover` and no `pressed`** — those pointer states don't exist in the OTT interaction model.

![Button control: focused (white background, red text — top) vs normal (red background, white text — bottom), driven purely by the focused/normal style dictionaries above](images/styling-overview/button-states.png)

---

## 4. View fragments: the declarative component model

A **view fragment** is Hosanna's declarative component: JSON that describes a small view
tree (posters, labels, shapes…), per-status overrides, runtime data binding, and layout
constraints. Fragments are defined in the app config (under `cells.*`, `rows.*`, or any
addressable key), retrieved by style key, pooled, and reused. Because they are pure data,
they can also be **server-driven** — shipped or updated without an app release.

### 4.1 Structure and per-status overrides

```jsonc
"cells": {
  "heroCard": {
    "class": "ViewFragment",
    "$supportsDataMap": true,
    "views": {
      "base": [
        { "id": "poster",     "subType": "Poster", "width": 384, "height": 216,
          "uri": "${data.imageUrl}" },
        { "id": "titleLabel", "subType": "Label",  "text": "${data.title}",
          "fontStyleKey": "theme.fonts.text-bold-24" }
      ],
      "normal":  { "poster": { "opacity": 0.7 } },
      "focused": { "poster": { "opacity": 1.0 },
                   "titleLabel": { "textColor": "#FFFFFF" } }
    }
  }
}
```

- `views.base` — the structural tree: ids, subTypes, initial fields.
- `views.normal|focused|selected|…` — per-status field overrides applied on status change.
  Same status vocabulary as control styles.

### 4.2 Data binding (`_dataMap`)

Fields containing `${data.path}` (or `{{data.path}}`) are compiled into the fragment's
`_dataMap`. The map has three binding kinds (`FragmentUtils.ts`):

```ts
interface IViewFragmentDataMap {
  view: { [viewId]: { [field]: string } };  // static view-property refs
  data: { [viewId]: { [field]: string } };  // content paths, e.g. "image.url", "items.0.name"
  fn:   { [viewId]: { [field]: IParsedFunctionMapping } };  // app-supplied callbacks
  constraints?: IConstraintRule[];          // layout pass (see 4.3)
  computed?: IComputedVariable[];           // pre-evaluated variables
}
```

At bind time, `applyDataMap(fragment, content)` walks only the views that actually have
bindings (`getDataMapBindingViewIds`), resolves each content path with `getPath()`
(supports nested objects and array indices), and writes fields via `setField`. `fn`
bindings call registered callbacks — the escape hatch for computed presentation values
(e.g. formatting a date, choosing a badge).

### 4.3 Layout constraints

Layout inside a fragment is an additive, declarative constraint pass — no flexbox, no
imperative measurement code in the app. Constraints can be authored inline in the fragment:

```jsonc
{
  "id": "titleLabel",
  "subType": "Label",
  "text": "{{data.title}}",
  "width": "{{constraint.fillX(cell.left, cell.right, 0, 40)}}",
  "translation": [
    "{{constraint.pin(left, poster.right, 24)}}",
    "{{constraint.pin(top, poster.top, 0)}}"
  ]
}
```

…which compiles to rules in `_dataMap.constraints`:

```jsonc
{ "viewId": "titleLabel", "property": "width", "fn": "fillX",
  "args": ["cell", "left", "cell", "right", 0, 40] },
{ "viewId": "titleLabel", "property": "x", "fn": "pin",
  "args": ["poster", "left", "right", 24] }
```

**Constraint vocabulary** (`FragmentConstraints.ts`, `docs/ui/view-fragment-constraints.md`):

| Function | Effect |
|---|---|
| `pin(target, sourceEdge, targetEdge, margin)` | position one edge relative to another view |
| `fillX(leftRef, leftEdge, rightRef, rightEdge, lMargin, rMargin)` | sets `x` + `width` |
| `fillY(topRef, topEdge, bottomRef, bottomEdge, tMargin, bMargin)` | sets `y` + `height` |
| `inset(target, l, t, r, b)` | place inside another view (negative = outset) |
| `aspectRatio(ratio, sourceDimension?)` | derive height from width (or vice versa) |
| `matchSize(ref)` / `matchFrame(ref, l, t, r, b)` | copy geometry |

- Properties are `x`, `y`, `width`, `height`; edges include `left/right/top/bottom/centerX/centerY`.
- The built-in **`cell`** reference resolves to the hosting cell/fragment bounds.
- **Computed variables** (screen size, safe areas, focus-dependent values) are evaluated once
  per pass; rules referencing them are split into `dynamicConstraints` (re-run when computed
  change) vs `staticConstraints` (cacheable).
- **Layout caching** is opt-in (`cacheFragmentConstraintLayout`): the cache key is
  style + cell size + `stableComputedSignature(computed)` — and includes focus status *only
  when the data map actually references focus*, so non-focus-dependent layouts share one
  entry across statuses.

![Fragment update pipeline with the opt-in layout-cache short-circuit](images/styling-overview/diagram-pipeline.png)

A constraint-driven fragment style resolves against both full-screen and smaller cells. Labels, badges, and insets use the same rules for each size.

**All spacing/margin/size numbers in constraints are inline literals today** — there is no
`theme.spacing.*` namespace. Relevant for token mapping (§10).

---

## 5. Where fragments run: rows, cells, standalone

Fragments don't render themselves — they're hosted. The two hosts:

### 5.1 CollectionView rows and cells (the main consumer)

`CollectionView` (in `src/hosanna-list/`) is the list/grid engine. Content is a tree of
**rows**, each with **items** that become **cells**. Styling flows through keys:

```jsonc
{
  "id": "row-1",
  "settings": {
    "cellSettingsKey": "cells.heroCard",     // fragment style for this row's cells
    "loadingCellStyleKey": "cells.loading",  // placeholder fragment while data loads
    "useMixedCellStyleKeys": false,
    "spacing": 30,
    "height": 650
  },
  "items": [
    { "title": "Paris",  "imageUrl": "https://…" },
    { "title": "London", "imageUrl": "https://…" }
  ]
}
```

Key mechanics (`BaseCollectionViewRow.ts`, `BaseCollectionViewLayout.ts`, `DynamicCell.ts`):

- **Cell style selection** — each cell is pulled from an instance pool keyed by the resolved
  style key: loading items use `loadingCellStyleKey`; otherwise the row's `cellSettingsKey`.
- **Mixed cell styles** — with `useMixedCellStyleKeys: true`, *individual items* may carry
  their own `cellSettingsKey`, letting one row mix hero tiles, standard tiles, and promo
  cells (falls back to the row key when an item omits it). See
  `docs/ui/collection-view-mixed-cell-style-keys.md`.
- **Row settings** define geometry (spacing, height, layout); **cell fragments** define
  appearance. Rows can also host **header fragments** (`headerComponent` style key) with the
  same data-map + constraint support as cells.
- **Focus and interaction status** — a cell's resting status is derived from the
  CollectionView's committed focus indices (not cached cell state), so pooled/reused cells
  self-heal to the correct `normal/focused/selected` presentation when they materialize.
  Touch adapters may temporarily apply `interacted` to the pressed fragment-backed cell;
  CollectionView clears it on release, cancel, drag, blur, and reuse without changing
  remote focus behavior.
- **Pooling & reuse** — cells scrolling off are retained hidden for cheap re-entry;
  fragments are released back to the pool on style change or reset. Fragment JSON must
  therefore be **stateless**: everything a cell shows must come from the data map + status,
  never from residue of a previous item.

A CollectionView home screen can combine a side menu, live rows, and featured rows. Fragment styles control the focus ring, metadata reveal, and live badges.

![useMixedCellStyleKeys in one row: arrow-button cells (focused amber / normal black), a poster-only cell, a text-only cell, and a poster+label cell — each item picks its own cellSettingsKey](images/styling-overview/mixed-cell-style-keys.png)

One CollectionView can mix horizontal rows, grids, Button controls hosted as cells, and horizontal poster rails.

> **TODO (image):** row in loading state showing `loadingCellStyleKey` placeholder cells
> next to loaded cells.

### 5.2 Standalone `FragmentView`

`FragmentView` (`src/hosanna-ui/views/controls/FragmentView.ts`) hosts a single fragment
anywhere in a screen — no list required:

```ts
fragmentView.fragmentStyleKey = 'cells.heroCard';   // which fragment
fragmentView.itemContent = { title: 'Paris', imageUrl: '…' };  // data to bind
fragmentView.viewStatus = ViewStatus.Focused;        // status → per-status overrides
```

It runs the identical pipeline as a cell: fetch fragment by key → `applyDataMap` →
computed pass → constraints → status application (re-running focus-dependent constraints
when status changes). This is the simplest way to see the fragment system in isolation and
a good target for styling-API experiments.

Standalone FragmentViews can bind the same style to different data items and expose lifecycle counters without a CollectionView.

---

## 6. The status model (focus-first) — summary

One vocabulary across control styles, fragments, and cells:

| Status | Meaning | Notes |
|---|---|---|
| `normal` | default presentation | the base every other status merges over |
| `focused` | has remote/D-pad focus | **primary interactive state** on OTT |
| `interacted` | active touch/pointer press | temporary fragment-backed cell feedback |
| `selected` | actively selected/active item | e.g. current tab, playing item |
| `error` | error presentation | forms/input |
| `disabled` | non-interactive | |

- No `hover`; use `interacted` rather than `pressed` for touch-adapter feedback. Remote
  interaction remains focus-first and uses `focused`.
- Status flows from the focus system into hosts (cells get it from committed focus indices;
  `FragmentView` from `viewStatus`), which apply the matching per-status blocks.
- Any Figma variant scheme needs a deterministic mapping onto exactly this set (§10).

---

## 7. Shapes and 9-patch generation

Hosanna renders rounded-rect shapes (backgrounds, focus rings, pills, cards) from a
declarative **ShapeSpec** (`src/hosanna-ui/lib/shapes/ShapeTypes.ts`):

```ts
interface ShapeSpec {
  kind?: 'roundRect';
  fillColor?: string;
  cornerRadius?: number | 'pill' | [tl, tr, br, bl];
  strokeColor?: string;
  strokeWidth?: number;
  shadows?: ShapeShadow[];
  shapeStyleKey?: string;   // shapes are style-key addressable too
  fallbackUri?: string;
}
```

This maps almost 1:1 onto Figma's fill / stroke / corner-radius / effects(shadow) model —
one of the cleanest token-alignment surfaces we have.

**Roku rendering and browser emulation:**

- **Browser emulator:** the web bridge renders shapes to emulate the Roku UI.
- **Roku:** there is no native rounded-rect primitive, so shapes are **pre-generated as
  9-patch PNGs** at runtime (`ImageGeneratorCommands.ensureShapePatch`), cached at
  `cachefs:/hosanna-shapes/{hash}.9.png`. Each unique combination of fill, stroke, radius,
  shadows, and render scale gets its own stable-hashed bitmap.

### 9-patch requirements for expanding shapes

A 9-patch divides the bitmap into a 3×3 grid: corners stay fixed, edges stretch on one
axis, the center stretches on both. The generator computes (`ShapePatchResolver.ts`):

- **caps** `{left, top, right, bottom}` — the non-stretching pixel insets. Caps must fully
  cover the **corner radius + stroke width** (and any non-uniform corner), or expansion
  visibly distorts the corners.
- **stretch regions** `stretchX/stretchY` — at least 1px of stretchable run per axis between
  the caps.
- **markers** — 9-patch stretch regions are encoded as opaque black pixels on the 1px border
  (bitmap is generated at `patchWidth+2 × patchHeight+2`).
- **shadow outsets** — shadows draw outside the logical shape rect; the compiled shape
  carries `translationOffset` / `sizeOffset` so the host Poster is positioned and sized to
  compensate.

Hand-authored 9-patch assets follow the same rules and go through `@res` selection, e.g.
`assets/images/focus/border_3_rad_12_all-fhd.9.png` (+ `-hd` variant) and
`button-details@res.9.png` in control styles.

**Design implication:** any shape that must stretch (buttons, focus rings, cards) needs
either (a) a ShapeSpec so we generate it, or (b) exported 9-patch assets **per resolution
tier** with correct caps. Prefer (a) — it's resolution-independent and token-drivable.

![9-patch anatomy: caps, stretch regions, marker border, and shadow outsets](images/styling-overview/diagram-ninepatch.png)

![ShapeSpec-driven UI rendered live: glass panels, pills, tabs, asymmetric corners, strokes, and shadows — every shape here is declarative JSON](images/styling-overview/shapes.png)

![The nine-patch seam diagnostic rig: the same `@res.9.png` assets (with cap/stretch specs annotated) expanded to compact, wide-pill, tall, odd-pixel, and large sizes — corners and joins stay crisp](images/styling-overview/nine-patch.png)

---

## 8. Resolution and image assets (`@res`)

Hosanna's design space is **FHD (1920×1080)**. Devices report their UI resolution at app
init and the framework selects an asset **suffix** and **scale**:

| Tier | Resolution | Scale vs FHD | Suffix |
|---|---|---|---|
| SD | 720×480 | ⅓ | `-sd` |
| HD | 1280×720 | ⅔ | `-hd` |
| FHD | 1920×1080 | 1.0 (design space) | `-fhd` |
| 4K/UHD | 3840×2160 | 2.0 | *(no suffix tier today — see below)* |

**How `@res` works:**

- Author URIs with the `@res` token:
  `"backgroundUri": "pkg:/assets/images/controls/button-details@res.9.png"`
- At resolution time the token is replaced with the device's suffix:
  `…button-details-fhd.9.png` on FHD, `…-hd.9.png` on HD.
- In data-binding paths, `$RES$` substitutes the resolution *name* into the content path:
  `"uri": "image.$RES$url"` → `image.fhd.url` — for feeds that carry per-resolution imagery.
- Low-quality devices can be pinned down a tier (an FHD device in low-quality mode uses
  `-hd` assets).

**4K today:** there is no `-4k` asset suffix in the pipeline.

**What scales and what doesn't:** views position in absolute FHD design pixels; the
per-tier `scale` is applied by the platform layer (and to specific things like fragment
mask sizes) — not by re-authoring layouts per resolution. Asset *bitmaps* are the
per-tier deliverable.

**Asset export checklist (per image):** `name-sd.png`, `name-hd.png`, `name-fhd.png`
(9-patch: `name-sd.9.png`, etc.), referenced once as `name@res.png` / `name@res.9.png`.

> **TODO (image):** the same screen rendered at HD and FHD side by side, with the resolved
> asset filenames annotated.

---

## 9. Internationalization (i18n)

Translations are part of the same app config — declarative like everything else.

### 9.1 Where strings live

```jsonc
"translations": {
  "en": {
    "home": {
      "title": "Welcome to hosanna",
      "subtitle": "Roku UI framework in TypeScript",
      "settings": { "title": "Settings" }
    }
  },
  "es": {
    "home": {
      "title": "Bienvenido a hosanna",
      "subtitle": "Marco de OTT multiplataforma, en typescript"
    }
  }
}
```

### 9.2 Referencing strings

Text fields (in views and fragment JSON alike) use `{{key|arg1|arg2}}`:

```jsonc
"text": "{{locale.home.title}}"
"text": "{{locale.programs.releaseDate|1746594000000}}"
```

- Pipe-separated args substitute into `${1}`, `${2}`… placeholders in the translated string
  (`BaseView.translate`).
- Because it's just a text-field convention, translated strings work identically in control
  styles, fragments, and cells.

### 9.3 Locale selection and switching

- `appConfig.setLocale('es')` copies `translations.es` into the live `locale` section and
  **clears the style cache** so every `{{…}}` and `@locale` reference re-resolves.
  Default language is `en`; `setLocale` throws if the language isn't in `translations`.
- **Localized assets:** URIs may carry `@locale`, replaced with `-{lang}`:
  `pkg:/assets/images/hero@locale.png` → `hero-es.png`. Applied only to URL-shaped strings
  (pkg:/, http(s), root-relative) — never to arbitrary copy. On Roku, locale-specific asset
  bundles follow a `locale-en` / `locale-es` naming convention.

### 9.4 Design implications

- **Text expansion:** constraint-driven layouts (`fillX`, `pin`) absorb length variance, but
  fragments must be authored with expansion in mind (German/Spanish +30%). Fixed-width
  labels in fragments are a localization bug waiting to happen.
- **Per-locale imagery** (title treatments, badges) is supported via `@locale` — needs to be
  part of the asset export plan alongside `@res` (a fully localized, multi-res image is
  `name-{locale}-{res}.png` territory; conventions to be agreed).
- **Fonts:** no per-locale font switching today; if a locale needs a different font stack
  (e.g. extended glyph coverage), that's an open item.

> **TODO (image):** same fragment cell rendered in `en` and `es`, showing constraint-driven
> reflow of the longer string.

---

## 10. Design-token mapping and open questions

Where Figma token concepts land in Hosanna, and what to settle before APIs harden:

| Figma / token concept | Hosanna concept | State |
|---|---|---|
| Color primitive | `theme.colors.*`, consumed via `~theme.colors.*` | ✅ mechanism exists; ⚠️ fragments still inline hex widely |
| Typography token | `theme.fonts.*` = `"family-file, size"` | ⚠️ family+size fused; no weight/line-height/letter-spacing fields |
| Spacing / radius / size / opacity tokens | inline literals in fragments & constraints | ❌ no token namespaces yet |
| Component variants | control style variants (`default`, `primary`, …) | ✅ clean mapping |
| Component states | `normal/focused/selected/error/disabled` | ⚠️ focus-first; no hover/pressed — needs an agreed variant mapping |
| Shape (fill/stroke/radius/shadow) | `ShapeSpec` | ✅ near 1:1 — best alignment surface |
| Modes (light/dark/brand) / device classes | config layering: expression variants + `$extendFile` (§2) | ⚠️ mechanism exists, unmapped to Figma modes |
| Alias/semantic tokens | none — refs point at primitives | ❌ no alias layer |
| Asset scale exports | `@res` (sd/hd/fhd) + `@locale` | ⚠️ no 4K tier; naming conventions to agree |

**Proposed agenda (ranked):**

1. **Color token adoption in fragments** — fragments should reference `~theme.colors.*`
   instead of inline hex, so token exports actually drive cell/row styling. Decide the
   enforcement (lint rule? config validator warning?).
2. **Typography decomposition** — agree whether Hosanna font tokens grow structured fields
   (weight/line-height/letter-spacing) or we define a deterministic collapse from Figma's
   structure into the current `"family, size"` string. Line-height/letter-spacing currently
   have no home.
3. **Spacing/radius token namespaces** — introduce `theme.spacing.*` / `theme.radius.*` and
   a reference syntax usable inside constraint args and ShapeSpec, or accept literals and
   generate them at export time.
4. **State/variant vocabulary** — canonical mapping from Figma variants to
   `normal/focused/selected/error/disabled`; document that `focused` ≠ hover; retire or
   formalize `focuseeSelected` naming.
5. **Shape pipeline as the pilot** — `ShapeSpec` ↔ Figma fills/strokes/corner-radius/effects
   is the cleanest end-to-end token flow; also decides when 9-patch asset exports are still
   required (only for hand-authored art, if ShapeSpec covers generated shapes).
6. **4K asset tier** — decide `-4k` suffix support vs staying with 2× FHD scaling before
   asset export tooling is built.
7. **Alias/semantic layer & modes** — two-tier tokens (primitive → semantic) and Figma
   modes ↔ expression-variant layering (§2): build-time export vs runtime resolution, and
   which sections a mode variant is allowed to override.
8. **Naming conventions** — casing/hierarchy for token names (kebab vs camel vs
   slash-paths). Color *format* is settled: canonical `#RRGGBBAA`, RGBA alpha-last (§2).

---

## 11. Pointers

| Topic | Reference |
|---|---|
| Fragment format & lifecycle | `docs/ui/view-fragments.md`, `src/hosanna-ui/views/lib/ViewFragmentProvider.ts` |
| Constraints | `docs/ui/view-fragment-constraints.md`, `src/hosanna-ui/lib/FragmentConstraints.ts`, `FragmentComputed.ts` |
| Data binding | `src/hosanna-ui/lib/FragmentUtils.ts` |
| Cells/rows | `src/hosanna-list/BaseCollectionViewRow.ts`, `BaseCollectionViewLayout.ts`, `DynamicCell.ts`, `docs/ui/collection-view-mixed-cell-style-keys.md` |
| Standalone host | `src/hosanna-ui/views/controls/FragmentView.ts` |
| Style resolution & i18n | `src/hosanna-ui/views/lib/AppConfig.ts`, `src/hosanna-ui/views/lib/BaseView.ts` (translate) |
| Shapes / 9-patch | `src/hosanna-ui/lib/shapes/ShapeTypes.ts`, `ShapePatchResolver.ts`, `src/hosanna-ui/async/ImageGeneratorCommands.ts` |
| Resolution / sizing | `src/hosanna-ui/lib/image-utils.ts` |
| Config layering / variants | `docs/config-variants.md` |
| Expressions & platform taxonomy | `docs/platform-expressions.md` |
| Color formats | `docs/platform-color-formats.md` |
