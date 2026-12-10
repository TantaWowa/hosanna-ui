# Touch Input Architecture

## Architecture

The target architecture is a two-layer pipeline:

1. `WebMouseTouchAdapter`
   - Web testing and emulation layer.
   - Listens to mouse/pointer input in the browser.
   - Turns mouse-style input into fake native touch events.
   - Its job is only: "a mouse drag happened, express that as touch start/move/end."

2. `TouchInputAdapter`
   - Real touch semantics layer.
   - Consumes native touch events, whether they came from a real device or from `WebMouseTouchAdapter`.
   - Decides whether the gesture is a tap, long press, drag, or scroll.
   - Emits `hsinput` events or drives scroll controllers.

This means web mouse testing and real device touch go through the same touch behavior path.

```text
Web mouse drag
  -> WebMouseTouchAdapter
  -> fake native touch event
  -> TouchInputAdapter
  -> hsinput / scroll controller

Real device touch
  -> native touch event
  -> TouchInputAdapter
  -> hsinput / scroll controller
```

This matches the Roku adapter pattern:

```text
Keyboard on web
  -> WebKeyboardRokuInputAdapter
  -> Roku adapter semantics

Real Roku remote
  -> Roku input adapter
```

The emulation layer speaks the same language as the real native layer.

## Encapsulation

The key boundary is:

- Mouse adapters should not decide touch behavior.
- Touch adapters should not know mouse details.
- Input adapters should not know CollectionView internals.
- Scroll controllers can know how to drive scrollable views.

`WebMouseTouchAdapter` should not decide things like "scroll row 3" or "focus item 4." It only sends a native-touch-like event downstream.

`TouchInputAdapter` decides:

- Did touch move enough to become a drag?
- Is this a tap?
- Is this a long press?
- Which scroll controller should handle this?

`CollectionViewScrollController` decides:

- Vertical or horizontal scroll?
- Which row is being dragged?
- How much should CollectionView move?
- How should momentum continue after release?
- Where should the focus indicator end up?

That keeps responsibilities separate.

## Abstraction

The main abstractions are:

- Native touch event.
- Scroll controller.

Instead of every adapter speaking directly to CollectionView, adapters speak to a generic scroll API:

```text
beginScroll(event)
updateScroll(event)
endScroll(event)
cancelScroll(event)
tick(delta)
```

The adapter does not need to know whether the target is:

- CollectionView
- ScrollView
- another scrollable view later

It only knows that the target can scroll.

CollectionView details live behind `CollectionViewScrollController`.

## How Touch Works

A mobile touch gesture has phases:

1. Finger goes down.
   - This is the origin point.

2. Finger moves slightly.
   - If movement is below threshold, we still do not know if it is a tap or drag.

3. Movement crosses the drag threshold.
   - Now it becomes a scroll/drag gesture.

4. While finger is down.
   - Content should follow the finger directly.
   - If the finger moves 100 visible pixels, content should visibly move about 100 pixels.
   - This is pixel-perfect drag.

5. Finger releases.
   - The system calculates release velocity.

6. Momentum continues.
   - Content keeps moving after release based on how fast the gesture ended.

7. Momentum slows down.
   - Velocity decays over time.

8. Final focus or snap behavior happens.
   - The UI chooses a sensible focused item or row.
   - It should not visibly jump in a way that feels disconnected from the gesture.

## Deltas

A delta means "how far did the pointer move?"

There are two important kinds.

`frameDelta` is the movement since the previous event:

```text
previous x = 300
current x = 270
frameDeltaX = -30
```

`totalDelta` is the movement since the gesture started:

```text
start x = 300
current x = 180
totalDeltaX = -120
```

`totalDelta` is useful for:

- Deciding when the drag threshold is crossed.
- Deciding axis lock: horizontal vs vertical.

`frameDelta` is useful for:

- Applying the latest scroll movement.
- Calculating velocity.

## Scaled Coordinates

This was one of the main issues.

The rig can have a parent scale like `0.3`.

Visually:

```text
finger moves 120 browser/design pixels
```

But CollectionView local coordinates may see:

```text
120 / 0.3 = 400 local CollectionView units
```

Before the fix, row targeting used local coordinates, but scroll movement was still using unscaled scene deltas. That caused:

```text
finger moves a lot
content barely moves
```

Now the CollectionView scroll session stores:

- Start scene point.
- Start local point.

Then each delta is converted through CollectionView local coordinates. That keeps the visible movement matched to the finger even when the rig is scaled.

## Axis Lock

A touch gesture starts as unknown.

Once movement passes the threshold, compare:

```text
abs(totalDeltaX)
abs(totalDeltaY)
```

If X is bigger, the gesture becomes horizontal.

If Y is bigger, the gesture becomes vertical.

Once locked, that axis is kept for the gesture. This prevents diagonal movement from constantly switching between horizontal and vertical scrolling.

## Velocity

Velocity means:

```text
distance / time
```

Example:

```text
finger moved 100px in 50ms
velocity = 2 px/ms
```

Velocity is used after release for momentum.

One bug we found was that browser events can be uneven. One large move could appear to happen in `1ms`, producing extreme velocity like:

```text
-123 px/ms
```

That made a short flick launch content to the end.

We improved this in two ways:

1. When drag starts, the scroll controller uses the original touch-down timestamp.
   - This avoids treating the threshold-crossing move as instant.

2. Release velocity is calculated from a short recent movement window.
   - Instead of trusting one event, it looks at recent samples and computes velocity from that window.

We also added stale velocity behavior:

```text
drag -> stop moving -> wait -> release
```

This should not fling. If the last movement is too old, velocity becomes zero.

## Momentum

Momentum is what happens after release.

Current model:

```text
release velocity
  -> optional cap
  -> each frame applies velocity * frame time
  -> velocity decays
  -> stop when velocity is small
```

So:

```text
fast swipe = more momentum
slow drag = little or no momentum
pause then release = no momentum
```

A max momentum velocity cap prevents extreme browser event timing from flinging directly to the end.

## Focus

Touch down should not commit focus too early.

Before, touch start could commit focus immediately. That changed CollectionView focus state before we knew whether the gesture was a tap or drag.

Now touch start uses:

```text
commit: false
```

So it can show press/transient focus, but does not fully commit until the gesture is resolved.

For drag:

- The focus indicator can be suppressed while dragging.
- After scroll finishes, focus commits to the sensible row/item.
- We avoid jumping the row just to align focus.

This prevents focus from fighting the drag.

## Current Behavior Goal

The intended mobile-like behavior is:

```text
finger down
content locks to finger
drag is pixel-perfect
release calculates recent velocity
momentum continues naturally
momentum decays
focus lands sensibly
no unexpected jump
```

For horizontal rows:

```text
small drag -> row moves a little, no snap back
medium drag -> row follows finger and settles nearby
fast swipe -> row continues farther, but not wildly to the end unless gesture warrants it
```

For vertical CollectionView:

```text
drag up/down -> rows follow finger
release -> velocity continues
pause before release -> no stale fling
```

The main abstraction win is that all touch behavior now lives in the touch and scroll-controller path, rather than being scattered across mouse adapters, keyboard adapters, and CollectionView internals.
