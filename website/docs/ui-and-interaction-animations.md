---
sidebar_position: 1
id: ui-and-interaction-animations
title: Animations
description: Animation options for transitions, renderer fields, and state-driven view effects.
---

# Animations

Hosanna UI offers three complementary animation layers. Start simple, then move up as you need more power.

![ViewAnimator wraps one renderer, ViewJsonAnimator interpolates concrete renderer fields, and HosannaViewAnimator maps logical view state onto that engine](/img/diagrams/view-animation-responsibility-map.svg "diagram:view-animation-responsibility-map")

## Aggregate View Transitions

- Screen-level transitions for `NavController`: `Simple`, `Fade`, and `Slide`.
- Configured via `app.config.json` keys; optionally override per call.
- Best for push/pop navigation while preserving aggregate-view lifecycle.

`TabController` changes the active tab directly; it does not run an aggregate
transition for tab selection.

See: [Aggregate View Transitions](./ui-and-interaction-animations-transitions)

## ViewJsonAnimator (low-level)

- Fast renderer-field tweening using JSON maps (many nodes at once).
- Ideal for simple property animations where you control precise fields.
- Pair with `ViewAnimator` for a single renderer.

See: [ViewJsonAnimator](./ui-and-interaction-animations-viewjson-animator)

## HosannaViewAnimator (high-level)

- State-driven animations across a view subtree using logical state keys.
- Automatically maps logical fields to renderer updates and persists final state.
- Best for orchestrated UI effects spanning multiple views.

See: [HosannaViewAnimator](./ui-and-interaction-animations-hosanna-view-animator)

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

<SnippetViewer dataKey='ui-and-interaction-animations' />
