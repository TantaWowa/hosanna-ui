---
sidebar_position: 1
id: ui-and-interaction-style
title: Styles and AppConfig
description: Overview of the AppConfig-backed UI style system, fragment styles, rows, cells, fonts, translations, and syntax.
---

# Styles and AppConfig

Hosanna UI styling is authored in `assets/meta/app.config.json`. This is the shared registry for design tokens, control variants, fragment trees, CollectionView row settings, cell styles, translations, and device-specific configuration.

Use this section when the concern is presentation or UI configuration. Use the Workflow section for how to build, run, debug, or upgrade an app.

## Section Map

- [Style Syntax](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-syntax): `$extends`, `~` references, state buckets, style keys, and config variants.
- [View Fragments](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragments): reusable view trees shared by `FragmentView`, CollectionView cells, and row headers.
- [Build Your First View Fragment](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-first-fragment): define, mount, update, and reuse one data-driven fragment.
- [Fragment Bindings](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-bindings): exact `${data.*}` and `${fn.*}` grammar, update semantics, and unsupported forms.
- [Fragment Constraints](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-constraints): inline constraint bindings, explicit constraint rules, priorities, and runtime layout semantics.
- [Fragment Computed Values](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-computed-values): declarative computed variables for fragment fields and constraint arguments.
- [Fragment Callbacks and Lifecycle](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-callbacks-lifecycle): statuses, callbacks, host differences, pooling, and cleanup.
- [Fragment Performance and Debugging](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-performance-debugging): deterministic reuse, constraint caching, diagnostics, and canonical samples.
- [Cells](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-cells): `cells.*` definitions rendered by `DynamicCell` and CollectionView item data.
- [Rows](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-rows): `rows.*` settings for CollectionView row layout, row types, cell sizing, focus, and overrides.
- [Shapes](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-shapes): `theme.shapes`, fragment shape/mask integration, and platform runtime compilation.
- [Fonts](/hosanna-ui/docs/ui-and-interaction-fonts): `theme.fonts`, `fontKey`, web font registration, and native font resolution.
- [Translations and Asset Resolution](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-translations): locale dictionaries, `translate(...)`, `@locale`, and `$RES$`.
- [Node Pool Defaults](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-node-pool-defaults): pristine field values replayed when pooled nodes are reused.

## What Belongs Here

AppConfig is the right place for stable UI configuration:

- design tokens such as colors, fonts, spacing, and images
- control styles and focus/selected/disabled/error states
- fragment layouts used by `FragmentView` and `DynamicCell`
- CollectionView row styles, cell styles, row overrides, and mixed cell styles
- localized strings and localized asset paths
- theme or white-label variants that extend a shared AppConfig
- device-quality and performance flags

TypeScript remains the right place for behavior that is genuinely dynamic, registered callback implementations, platform adapter code, and application state transitions.

## Common Top-Level Sections

```json
{
  "theme": {
    "colors": {},
    "fonts": {},
    "shapes": {}
  },
  "controls": {},
  "rows": {},
  "cells": {},
  "translations": {},
  "performance": {},
  "nodePoolPristineDefaults": {}
}
```

The top-level section usually matches the reader's job. If you are changing the rendered tree inside a cell, start with `cells.*`. If you are changing row height or horizontal layout behavior, start with `rows.*`. If you are changing typography globally, start with `theme.fonts`. If you are changing reusable vector-like surfaces or their delivery mode, start with `theme.shapes`.

## Related Docs

- [FragmentView](/hosanna-ui/docs/controls/controls-fragmentview) documents the control that wraps a fragment.
- [CollectionView Rows and Settings](/hosanna-ui/docs/collections/collections-collectionview-rows-and-settings) explains how runtime row data selects row and cell styles.
- [Roku and Simulator Runtime Model](/hosanna-ui/docs/platforms/platforms-roku-simulator-runtime) explains the shared TV layout and configuration used by Roku and its simulator.
