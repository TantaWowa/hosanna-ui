---
id: controls-scrollview
title: ScrollView
description: Focus-aware scrolling for page-like content larger than its viewport.
---

import Admonition from '@theme/Admonition';
import SnippetViewer from '@site/src/components/shared/SnippetViewer';

### ScrollView

`ScrollView` is a focus-aware container for one page-like view tree that is larger than its viewport. It renders real child views, then translates an internal scrollable group as focus changes or as web mouse/touch input scrolls the surface.

Use `ScrollView` for long detail screens, settings pages, and forms that span several viewport heights. Use `Repeater` for a short, bounded run of similar controls. For data-driven or frequently changing lists, rails, grids, EPGs, and season or episode lists, use `CollectionView` because it virtualizes and pools rows and cells.

<Admonition type="caution" title="Keep scrolling ownership at screen level">
Do not embed `ScrollView`, `ScrollContainer`, or `Repeater` inside a CollectionView cell, custom cell, or supplementary/header view. Express that content as CollectionView rows and cells instead.
</Admonition>

#### Example

<SnippetViewer dataKey='controls-scrollview' />

<Admonition type="tip" title="Keep One Item Focused">
Set `.canReceiveFocus(true)` on scrollable children and `.isInitialFocus(true)` on the first item you want focused. Auto-scroll follows the focused child.
</Admonition>

## Common API

- `viewportWidth` and `viewportHeight`: explicit visible area. If omitted, ScrollView falls back to its own size, a clipping parent, calculated size, or the default design surface.
- `autoScroll`: when `true`, focused child changes move the scroll position.
- `verticalAlignment`: `Top`, `Center`, `Bottom`, `Floating`, `None`, `Predefined`, `CustomPosition`, or `CustomCallback`.
- `horizontalAlignment`: `Left`, `Center`, `Right`, `Floating`, `None`, `Predefined`, `CustomPosition`, or `CustomCallback`.
- `customPositionX` and `customPositionY`: offsets used by custom-position alignment.
- `customVerticalPositionCallback` and `customHorizontalPositionCallback`: calculate positions from the focus-change event.
- `scrollToChild`: state field that animates a specific child into view.
- `animationDuration`: duration for focus-driven and programmatic scroll animations.

## Programmatic Scrolling

```typescript
const scrollView = this.getSubView<ScrollViewView>('settingsScroll');

scrollView?.scrollTo([0, -480], 250);
scrollView?.animateToChild(targetChild, 250);
scrollView?.reset();
```

`scrollTo(position, duration)` expects a scroll translation in design coordinates. `animateToChild(child, duration)` computes the translation needed to bring that child into view.

## Mouse and Touch

On web, `ScrollView` exposes an external scroll API used by input adapters:

- Mouse wheel calls into a scroll controller and updates the scroll offset.
- Touch drag starts a drag session and applies momentum after release.
- Scroll extents can be hard-stopped or overscrolled by the controller.
- Browser coordinates are normalized into Hosanna design coordinates before hit testing.

Application code usually does not call `setExternalScrollOffset`; it should configure the ScrollView's viewport and focus behavior, then let adapters drive pointer scrolling.

## When CollectionView is Better

CollectionView is not limited to catalog screens. It can also model detail screens and form-like flows when sections are data-driven or can grow. Its fragment-backed cells make presentation easier to reuse and update independently than bespoke nested scroll trees.

## API Reference

<a rel="noopener noreferrer" target="_blank" href="/hosanna-ui/api/modules/Views_Controls.ScrollView.html" data-noBrokenLinkCheck>ScrollView API</a>
