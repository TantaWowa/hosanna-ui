# Hosanna UI Styling System — Design-Token Alignment

**Audience:** design + design-tooling (Figma tokens / styling API work)
**Purpose:** shared vocabulary for how Hosanna styles UI today, an explicit map from
Figma design tokens to Hosanna concepts, and the open gaps to settle *before* the
styling APIs on either side harden.

Hosanna's styling is **100% declarative JSON**. There is no imperative styling layer to
reverse-engineer — every color, font, layout, and per-state override is data. That makes
it a good fit for a token pipeline: design tokens can, in principle, generate our config
directly. This doc is about making "in principle" concrete and finding where the shapes
*don't* line up yet.

---

## The model in one picture

```
  Theme tokens          Style keys (StyleRegistry)        View fragments
  (primitives)          (semantic, state-driven)          (component structure)
  ───────────────       ─────────────────────────         ────────────────────────
  theme.colors.*   ──►  Button.normal   { ... }      ──►  { views: { base, normal,
  theme.fonts.*         Button.focused  { ... }             focused, selected ... },
                        Button.selected { ... }             data binding, constraints }
                        (normal/focused/selected/
                         error/disabled)
```

Three layers, from primitive to composed:

1. **Theme tokens** — the primitives (colors, fonts). One source of truth, referenced by key.
2. **Style keys** — semantic, *state-driven* style sets resolved by the `StyleRegistry`.
3. **View fragments** — the declarative "components": structure + per-state overrides + data
   binding + layout constraints.

The design-token conversation lives mostly at **Layer 1** (do our primitives match yours?)
and **Layer 2** (does our state model match your variant/state model?).

---

## Layer 1 — Theme tokens (primitives)

Defined in the app config under `theme`, and referenced by dotted key.

### Colors

```jsonc
"theme": {
  "colors": {
    "black":     "#000000",
    "white":     "#FFFFFF",
    "red":       "#EA1D2D",
    "grey1":     "#121B24",
    "grey3":     "#232D38",
    "background": "#0B0F14"
  }
}
```

- Values are hex strings.
- `black` and `white` are treated as **essential** — the config validator warns if either is
  missing (`ConfigurationValidator.ts`).
- Naming today is inconsistent (`grey1`, `lightGrey`) — camelCase and numeric suffixes mixed.
  Worth standardizing against the token export naming.

### Fonts

```jsonc
"theme": {
  "fonts": {
    "heading-56":       "Ag-heading, 56",
    "heading-36":       "Ag-heading, 36",
    "text-regular-24":  "Ag-regular, 24",
    "text-bold-16":     "Ag-bold, 16"
  }
}
```

- A font token is a single `"family, size"` string — **family and size are fused**, and
  **weight is baked into the family name** (`Ag-bold` vs `Ag-regular`). There is no separate
  weight / line-height / letter-spacing token today.
- Naming is kebab-case with a size suffix (`heading-36`, `text-regular-24`).

### How tokens are referenced (important asymmetry)

- **Fonts are properly tokenized.** Views set `fontKey` / `fontStyleKey` to a token key like
  `theme.fonts.heading-36`, and the platform font service resolves it. ~150 references across
  the codebase — this path is real and load-bearing.
- **Colors are effectively *not* tokenized in practice.** `theme.colors.*` is defined, but
  fragment/style JSON overwhelmingly uses **inline hex** (`"textColor": "#FFFFFF"`) rather than
  a token key. There is no widely-used `color: "theme.colors.white"` reference path yet.

  ➜ **This is the single biggest token-integration gap.** Fonts have a key indirection layer;
  colors mostly don't. A design-token color pipeline needs fragments to reference color *keys*,
  not literals, or the tokens can't drive them.

---

## Layer 2 — Style keys & status variants (StyleRegistry)

`StyleRegistry` holds semantic style sets keyed by component/view id, each with **per-status**
overrides. A base (`normal`) set is merged with the active status's overrides.

```jsonc
"Button": {
  "normal":   [ { "backgroundColor": "#ffffff", "textColor": "#000000" } ],
  "focused":  { "backgroundColor": "#ff0000" },
  "selected": { "backgroundColor": "#00ff00" }
}
```

Status set: **`normal` · `focused` · `selected` · `error` · `disabled`**
(`IStatusConfigurableStyle`).

This is where the OTT/10-foot model shows up and where it may diverge from a
pointer-centric Figma variant set:

- **`focused` is first-class and central** — TV/remote navigation drives the whole UI. It is
  *not* the same as web `hover`.
- There is **no `hover` and no `pressed`** — those pointer states don't exist on a 10-foot
  remote experience.

➜ We need one agreed status vocabulary so a Figma component's variants map deterministically
onto our status set (see gaps).

---

## Layer 3 — View fragments (the "components")

A fragment is declarative JSON describing a cell/row: its structure (`views.base`), per-status
property overrides, data binding, and layout constraints. Fragments are pooled and reused, and
can be server-driven (shipped as data without a redeploy).

```jsonc
{
  "class": "ViewFragment",
  "$supportsDataMap": true,
  "views": {
    "base": [
      { "id": "poster",    "subType": "Poster", "uri": "${data.posterUrl}" },
      { "id": "nameLabel", "subType": "Label",  "text": "${data.name}" }
    ],
    "normal":  { "poster": { "opacity": 0.3 }, "nameLabel": { "textSize": 40, "textColor": "#FFFFFF" } },
    "focused": { "poster": { "opacity": 1.0 }, "nameLabel": { "textSize": 60, "textColor": "#FFFFFF" } }
  }
}
```

- `${data.x}` binds runtime data into fields.
- Per-status blocks (`normal`, `focused`, …) mirror the Layer-2 status model.
- **Layout** is an additive constraint pass (`_dataMap.constraints`) with functions
  `pin` / `fillX` / `fillY` / `inset` / `aspectRatio` over `x`/`y`/`width`/`height`. This is
  where spacing, insets, and aspect ratios are expressed — and today those numbers are **inline
  literals**, not spacing/radius tokens.

---

## Design-token → Hosanna mapping

| Figma / design token concept | Hosanna concept | Maps cleanly? |
|---|---|---|
| Color token (primitive) | `theme.colors.*` (hex) | ✅ **at the primitive level** — but fragments inline hex instead of referencing keys (see gap 1) |
| Typography token (family/size/weight/line-height/letter-spacing) | `theme.fonts.*` = `"family, size"`, weight baked into family | ⚠️ **partial** — family+size only; no weight/line-height/letter-spacing tokens (gap 2) |
| Spacing / radius / size / elevation / opacity tokens | inline literals in fragments & constraints | ❌ **no token namespace exists** (gap 3) |
| Component states / variants (default, hover, pressed, focus, disabled) | status set `normal/focused/selected/error/disabled` | ⚠️ **different model** — focus-centric, no hover/pressed (gap 4) |
| Semantic / alias tokens (e.g. `surface` → `grey1`) | none — values are literal | ❌ **no alias/reference resolution** (gap 5) |
| Modes (light / dark / brand) | config variants (`config-variants.md`) | ⚠️ **exists but unmapped** to Figma modes (gap 6) |
| Component (the composed thing) | View fragment | ✅ conceptually aligned — both are structured, declarative shapes |

---

## Open questions & gaps — the agenda

Ranked by how much they'd bite if the APIs harden without agreement.

1. **Color tokenization path.** Fonts reference tokens by key; colors are inline hex. To let a
   token pipeline drive color, fragments/styles need to reference color *keys*
   (`theme.colors.*`), and we need a resolver for that. **Biggest blocker to a real pipeline.**

2. **Typography decomposition.** Figma typography tokens are structured
   (fontFamily / fontSize / fontWeight / lineHeight / letterSpacing). Ours are a fused
   `"family, size"` with weight in the family name. Do we (a) expand Hosanna font tokens into a
   structured shape, or (b) define a deterministic collapse from Figma's structure into our
   string? Line-height and letter-spacing have **no home** in Hosanna today.

3. **Missing token namespaces.** No `theme.spacing`, `theme.radius`, `theme.size`,
   `theme.opacity`, `theme.elevation`. These live as inline numbers in fragments/constraints.
   If the design system exports them, do we introduce those namespaces, and what's the
   reference syntax inside constraints/fragments?

4. **State/variant vocabulary.** Agree one canonical set. Ours: `normal/focused/selected/error/disabled`.
   Key facts for design: **`focused` is primary** (remote navigation), and **`hover`/`pressed`
   don't exist** on OTT. How should Figma variants name and map onto this?

5. **Semantic vs primitive tokens (aliasing).** Figma typically has primitive → semantic alias
   layers (`grey1` → `surface/default`). Hosanna stores literal values with no alias
   resolution. Do we want a two-tier token model, and who resolves the aliases (build-time
   export vs runtime)?

6. **Modes / theming.** Hosanna has config variants; Figma has modes (light/dark/brand). Do
   variants map 1:1 to modes, and is switching build-time or runtime?

7. **Naming & color format conventions.** Settle casing/hierarchy (kebab vs camel vs slash-path)
   and the canonical color format + alpha convention (hex? `#RRGGBBAA`? separate opacity?) so the
   export is deterministic. See `platform-color-formats.md` for the platform constraints.

---

## Pointers (for the deep dive)

- `docs/ui/style-registry.md` — status-based style resolution
- `docs/ui/view-fragments.md` — fragment JSON format & lifecycle
- `docs/ui/view-fragment-constraints.md` — the constraint/layout pass
- `docs/config-variants.md` — theming/config variants
- `docs/platform-color-formats.md` — per-platform color format constraints
- `src/hosanna-ui/lib/ConfigurationValidator.ts` — what the theme section is validated for
