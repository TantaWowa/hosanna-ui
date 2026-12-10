---
sidebar_position: 1
id: ui-and-interaction-handling-remote-control
title: Handling Remote Control
description: Handle normalized remote, keyboard, mouse, and touch input.
---

# Handling Remote Control

Hosanna normalizes platform input before it reaches a focused view:

![Platform key, pointer, drag, and scroll events normalized into canonical Hosanna input before focus-first or geometry-first routing](/img/diagrams/input-adapter-flow.svg "diagram:input-adapter-flow")

TV remotes, browser keyboard input, pointer clicks, touch gestures, and debug
input can therefore share the same focus and action paths.

## Key input

Common keys are represented by `Key`, including `Up`, `Down`, `Left`, `Right`,
`Ok`, `Back`, `Options`, `Play`, `FastForward`, `Rewind`, and `Replay`.

Override or attach `onInputEvent` when a view needs behavior beyond its
control's defaults:

```ts
import { Key } from '@hs-src/hosanna-bridge-core/api';
import {
  HsInputEvent,
  KeyState,
} from '@hs-src/hosanna-ui/lib/input/input-api';

Button({ text: 'Close' })
  .onInputEvent((event: HsInputEvent) => {
    if (event.key === Key.Back && event.keyState === KeyState.Press) {
      this.closePanel();
      event.preventDefault = true;
      event.consumed = true;
    }
  });
```

Set `preventDefault` when the normal control/focus handling should stop, and
`consumed` when parent handlers should treat the event as handled.

Directional events can invoke `findNextFocusable()` and explicit
`nextFocusMap` rules. Keep ordinary OK and directional behavior in built-in
controls whenever possible so pointer and remote activation remain aligned.

## Web adapter profiles

Use `?adapters=` to restrict which web adapters are registered:

```text
?adapters=keyboard,mouse,touch
?adapters=roku,touch
?adapters=webkeyboard
```

Supported names are:

- `keyboard`: browser keys mapped to Roku-style remote input;
- `webkeyboard`: browser keyboard events for text-input paths;
- `debug`: debugger hover/highlight input;
- `mouse`: pointer hover, click, and wheel input;
- `touch`: touch pointer input; and
- `roku`: the web Roku-emulation profile.

Develop this behavior in the web simulator and validate its native implementation on Roku.

With no explicit `adapters` filter, Roku emulation and its keyboard mapping are
enabled by default. When `touch` is selected without `mouse`, touch handling
also accepts mouse pointer events for local testing.

## Web remote overlay

The optional on-screen remote uses a separate launch flag:

```text
?showRemoteOverlay=true
?showRemoteOverlay=1
?showRemoteOverlay=mini
?showRemoteOverlay=tiny
```

Select the `touch` input adapter separately when testing pointer input in the
simulator canvas:

```text
?device=rokufhd&adapters=touch,keyboard&showRemoteOverlay=mini
```

The overlay sends normalized d-pad, OK, and Back events. Its directional
buttons also support held-key input.

Use an overlay or desktop keyboard for rapid interaction work. For each TV app
release, verify repeat rate, long press, key-up delivery, Home/Exit policy, blur
and suspend cleanup, and the enabled media/color keys on representative models.

## Pointer coordinates

Web mouse and touch adapters translate browser coordinates and wheel deltas
into Hosanna design coordinates before hit testing. Do not apply browser DPI or
CSS scale to `sceneX`, `sceneY`, or scroll deltas again.
