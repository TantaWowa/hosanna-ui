---
id: ui-and-interaction-animations-viewjson-animator
title: ViewJsonAnimator
description: Low-level SceneGraph field animation for one or many renderers.
sidebar_position: 2
---

import Admonition from '@theme/Admonition';
import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# ViewJsonAnimator

`ViewJsonAnimator` is a lightweight, high-performance animator that updates SceneGraph renderer fields directly from one set of values to another. It operates on a map of view IDs to renderer instances and animates field values over time. This makes it ideal for simple property animations where you know the renderer and fields to tween.

![ViewJsonAnimator is the concrete renderer-field engine beneath the single-renderer ViewAnimator and logical-state HosannaViewAnimator layers](/img/diagrams/view-animation-responsibility-map.svg "diagram:view-animation-responsibility-map")

Key features:

- Animates one or many SG nodes at once using JSON maps
- Supports reversing animations and reverse-repeat loops
- Can start from current renderer values
- Advances in 16 ms steps while registered with `TimerService`

### Core API (summary)

- `animateTo(values, duration, options?)`: retarget from current renderer values
  with `{ viewId: { field: value } }` maps.
- `start(resume?, useCurrentState?)`: Begin; optionally sample current values.
- `stop()`, `pause()`, `resume()`.

### Live Example

<SnippetViewer dataKey='ui-and-interaction-animations-viewjson-animator' />

<Admonition type="info" title="Try It">
Press Pulse to widen and flash the rectangle using reverse; press Blue to restore its color.
</Admonition>

<Admonition type="tip" title="Tip: Use Current State">
`animateTo()` always samples current renderer fields, so it can retarget without
jumping. When calling `start()` directly, pass `true` as its second argument to
sample current fields.
</Admonition>

<Admonition type="caution" title="Current Option Limits">
The current implementation stores `delay` and constructor
`useCurrentState` options but does not read them during ticks. A non-reversing
animation also stops at its target even when `repeat` is true. Use
`reverse: true, repeat: true` for a repeating ping-pong animation.
</Admonition>

### Single-view convenience: ViewAnimator

If you want to animate a single renderer, use `ViewAnimator` (a thin wrapper over `ViewJsonAnimator`).

### Also note: BaseView.animateTo helper

For orchestrated, state-driven animations across many logical views, prefer
`HosannaViewAnimator`.

<Admonition type="caution" title="Caution: Avoid Conflicts">
Stop or retarget existing animations before launching new ones on the same view to avoid tug-of-war.
</Admonition>
