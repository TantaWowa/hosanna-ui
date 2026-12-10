---
id: controls-popup
title: Popup
description: Mount floating content in Hosanna's global popup layer.
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# Popup

`Popup` is an aggregate container whose renderer mounts in the global
`popupHolder` instead of its normal parent's renderer. This lets dropdowns and
other floating content draw above the ordinary view tree.

<SnippetViewer dataKey='controls-popup' />

```ts
Popup([
  Image({
    imageUri: 'pkg:/assets/images/popup@res.9.png',
    width: 480,
    height: 240,
  }),
  VGroup(menuButtons)
    .translation([24, 20])
    .itemSpacing(12),
])
  .visible(this.isMenuOpen);
```

The popup renderer is anchored to the owning view's bounds. Place its children
relative to that anchor, and drive visibility from owning state.

`Popup` reports a measured width and height of zero so it does not occupy space
in the parent's layout. It is only a floating render container; it does not
provide dialog focus locking, dismissal, or a backdrop. Use Hosanna's dialog
manager for modal UI.
