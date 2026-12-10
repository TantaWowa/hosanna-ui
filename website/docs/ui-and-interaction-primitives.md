---
sidebar_position: 1
id: ui-and-interaction-primitives
title: Primitives Overview
description: Source-aligned overview of Hosanna UI visual, text-entry, media, web, and loading primitives.
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# Primitives Overview

Primitives are the lowest-level Hosanna views. They map closely to renderer
nodes and usually expose visual or platform behavior without adding application
policy. Controls such as `Button`, `TextInput`, and `ComboBox` compose primitives
and add interaction, styling, and events.

## Core Visual Primitives

<SnippetViewer dataKey='ui-and-interaction-primitives-image' />

| Primitive | Use it for |
| --- | --- |
| `Image` | Local or remote bitmap content, tinting, scaling, and load status. See [Image](./ui-and-interaction-image). |
| `Label` | Standard single- or multi-line text. |
| `SimpleLabel` | Lower-level text rendering where its smaller API is sufficient. |
| `MultiStyleLabel` | Text composed from differently styled spans. |
| `RichText` | Rich text content supported by the active renderer. |
| `VerticalText` | Vertically arranged text. |
| `Rectangle` | Solid-color rectangles and simple blocks. |
| `Shape` | Theme-backed scalable shapes. See [Shapes](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-shapes). |
| `AnimatedPoster` | Frame-based poster animation. |
| `RiveAnimation` | Rive assets on supported targets. |

Use stable IDs whenever another view, an animation, or a fragment callback must
address the primitive after it mounts.

<SnippetViewer dataKey='ui-and-interaction-primitives-label' />

<SnippetViewer dataKey='ui-and-interaction-primitives-rectangle' />

## Native Keyboard Primitives

`NativeKeyboard` and `NativeMiniKeyboard` expose the platform
`DynamicKeyboard` and `DynamicMiniKeyboard` nodes. Both can receive native focus
and emit `onTextChange` from the renderer's `text` field. Their default sizes
are `1395 × 570` and `575 × 721`, respectively.

```ts
NativeKeyboard({ id: 'full', placeholderText: 'Enter text' })
  .onTextChange(event => {
    this.query = event.text;
  });
```

Prefer the higher-level `TextInput` control for forms because it selects the
a Roku keyboard dialog or simulator DOM input according to `renderMode`. See
[Keyboard](./ui-and-interaction-keyboard).

## Media and Host Content

Develop this behavior in the web simulator and validate its native implementation on Roku.

- `VideoPlayer` wraps the active platform video renderer.

These are lifecycle-bearing primitives, not decorative nodes. Supply the state
objects and content required by their APIs, and release or replace them through
the normal Hosanna view lifecycle.

## Skeleton Views

Every `BaseView` has an `isSkeleton` state field. When it is `true`, Hosanna
builds the array returned by `getSkeletonViews()` instead of `getViews()`.
`SkeletonRectangle` and `SkeletonCircle` are the supplied placeholder views.

```typescript
protected override getSkeletonViews(): ViewStruct<ViewState>[] {
  return [
    SkeletonCircle({ id: 'avatar', radius: 60 }),
    SkeletonRectangle({
      id: 'title',
      translation: [140, 30],
      width: 320,
      height: 36,
    }),
  ];
}
```

Toggle the field around the asynchronous work that supplies the normal view:

```ts
protected loadData(): void {
  this.isSkeleton = true;
  this.contentService.getContentCategoryList()
    .then((pageData) => {
      this.pageData = pageData;
      this.isSkeleton = false;
    });
}
```

<SnippetViewer dataKey='ui-and-interaction-primitives-skeleton' />

## API Reference

- <a href="/hosanna-ui/api/classes/Views_Primitives.Image.ImageView.html" data-noBrokenLinkCheck>Image API</a>
- <a href="/hosanna-ui/api/classes/Views_Primitives.Label.LabelView.html" data-noBrokenLinkCheck>Label API</a>
- <a href="/hosanna-ui/api/classes/Views_Primitives.Rectangle.RectangleView.html" data-noBrokenLinkCheck>Rectangle API</a>
- <a href="/hosanna-ui/api/classes/Views_Primitives.NativeKeyboard.NativeKeyboardView.html" data-noBrokenLinkCheck>NativeKeyboard API</a>
- <a href="/hosanna-ui/api/classes/Views_Primitives.NativeMiniKeyboard.NativeMiniKeyboardView.html" data-noBrokenLinkCheck>NativeMiniKeyboard API</a>
- <a href="/hosanna-ui/api/classes/Views_Primitives.VideoPlayer.VideoPlayerView.html" data-noBrokenLinkCheck>VideoPlayer API</a>

![Video player platform boundaries](/img/diagrams/video-player-platform-boundaries.svg "diagram:video-player-platform-boundaries")
