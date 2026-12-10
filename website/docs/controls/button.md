---
id: controls-button
title: Button
description: Clickable control with focus, selection, icons, sizing, and events.
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# Button

`Button` composes a background image, label, and optional icon. It activates
from an OK key press or a normalized pointer click.

<SnippetViewer dataKey='controls-button' />

```ts
Button({
  id: 'playButton',
  text: 'Play',
  iconUri: 'pkg:/assets/icons/play.png',
  styleKey: 'controls.Button.primary',
})
  .isInitialFocus()
  .onClick((event) => {
    console.info('Clicked', event.view.id);
  });
```

## Sizing

The defaults are `width: 300` and `height: 50`. Set either dimension to `0`
to measure that dimension from the label. Auto width includes 60 pixels of
label allowance and, when present, icon width plus an icon gap.

```ts
Button({
  text: 'Measured label',
  width: 0,
  height: 0,
})
```

`padding` uses `{ top, right, bottom, left }` and insets the icon and label.
`focusRectPadding` uses the same shape and insets the background image.
`iconLabelGap` defaults to 12. `horizontalAlignment` controls label alignment;
when it is omitted, icon buttons align their label left and text-only buttons
center it.

## State and events

Important fields include:

- `text`, `titleFontKey`, and `color`;
- `backgroundUri` and `backgroundColor`;
- `iconUri`, `iconStyleKey`, `iconColor`, and `iconSize`;
- `isActive` and `isSelected`;
- `expandOnFocus` and `collapsed`;
- `padding`, `focusRectPadding`, and `iconLabelGap`; and
- `onClick`.

`isSelected` selects the resting selected style without replacing the focused
style. With `expandOnFocus`, the button collapses to width 70 while unfocused
and restores its measured/configured width on focus.

An inactive button consumes OK/click activation without calling `onClick`.
