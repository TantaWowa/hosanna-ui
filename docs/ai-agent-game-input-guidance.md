# AI Agent Guidance: Game Input Handling

This guide is for agents building or tuning games in Hosanna UI. Games must treat one-button remote input as a physical control signal, not as a UI click or focus navigation event.

## Core Rule

For games, key input must be interpreted from `HsInputEvent.phase`:

- **start**: the key became physically pressed
- **repeat**: the key remains physically down / repeated
- **finish**: the key was physically released or cancelled

Do not wait for a long press before moving, firing, thrusting, or braking. Do not treat directional keys as focus traversal. A game view must consume key events in `onInputEvent`, update its own input state, and keep focus stable only so the view continues receiving input.

`findNextFocusable` must not mutate gameplay state. It may return `NextViewFocus.Maintain` as a focus trap.

## Current `HsInputEvent` Shape

`HsInputEvent` currently carries:

- `type: HsInputEventType.Key`
- `key`
- `rawKey`
- `keyState`
- optional `phase`
- `direction`
- `isKeyPress`
- `isKeyRelease`
- optional `longPress`

The available `KeyState` values are:

- `Press`
- `Release`
- `LongPressRequest`
- `LongPress`
- `LongPressUpdate`
- `LongPressEnd`
- `None`

Use `phase` for game lifecycle semantics:

- `start`: physical key-down
- `repeat`: held/long-press repeat signal
- `finish`: physical key-up
- `cancel`: active input was cancelled

Some sequencer paths still emit the legacy `Press` for a short tap at release time for UI compatibility. That behavior is reasonable for UI buttons. Games must prefer `phase` when present so the first movement frame arrives on physical key-down.

## Game-Agent Interpretation Pattern

For movement keys:

```ts
const isHeld = event.phase
  ? event.phase === 'start' || event.phase === 'repeat'
  : event.keyState === KeyState.Press || event.keyState === KeyState.LongPress || event.keyState === KeyState.LongPressUpdate;
const isReleased = event.phase
  ? event.phase === 'finish' || event.phase === 'cancel'
  : event.keyState === KeyState.Release || event.keyState === KeyState.LongPressEnd;

if (isHeld) {
  input.left = event.key === Key.Left || input.left;
  input.right = event.key === Key.Right || input.right;
}

if (isReleased) {
  if (event.key === Key.Left) input.left = false;
  if (event.key === Key.Right) input.right = false;
}
```

For one-shot actions:

```ts
const isStart = event.phase ? event.phase === 'start' : event.keyState === KeyState.Press;
if (event.key === Key.Ok && isStart) {
  firePressed = true;
}
```

Do not trigger one-shot actions on every `LongPressUpdate` unless repeat-fire is explicitly intended.

When a controller has observed `event.phase`, prefer phase for the rest of that controller's lifetime and ignore later legacy `Press` fallbacks from the same modern adapter path. This is required. It avoids double-firing one-shot actions on short taps, where `phase: 'start'` arrives on key-down and the compatibility `Press` may still arrive at key-up for UI controls.

## Velocity Guidance

Games must not zero velocity just because input ended.

Use input to apply acceleration, thrust, braking, or impulses. Then let the game simulation decay velocity with friction/drag over time. This matters for Roku remotes because D-pad input is coarse and users often tap repeatedly.

Required pattern:

- `phase: 'start'` and `phase: 'repeat'` add acceleration immediately.
- `phase: 'finish'` and `phase: 'cancel'` clear the held flag only.
- The physics step decides how quickly velocity decays.
- Tuning belongs in the game engine, not in input adapters.

Bad pattern:

```ts
if (event.keyState === KeyState.Release) {
  player.vx = 0;
}
```

Good pattern:

```ts
if (input.left) player.vx -= accel * dt;
else if (input.right) player.vx += accel * dt;
else player.vx = approachZero(player.vx, drag * dt);
```

## Focus Guidance

Game controls should not be implemented through `findNextFocusable`.

It is acceptable for a game view to return `NextViewFocus.Maintain` from `findNextFocusable` as a focus trap, but gameplay input should come from `onInputEvent`. This keeps the mental model simple: key events drive the game; focus exists only to keep the game view active.

## Platform/API Direction

Hosanna key events expose explicit key lifecycle semantics so games do not need to reverse-engineer long-press sequencing. This is the required game input API.

- Keep `HsInputEventType.Key`.
- Use `phase: 'start' | 'repeat' | 'finish' | 'cancel'`.
- Guarantee that `phase: 'start'` is emitted immediately on physical key-down.
- Guarantee that `phase: 'finish'` is emitted on physical key-up.
- Keep `keyState` for compatibility with existing UI/button/long-press behavior.

Example:

```ts
interface HsInputEvent {
  type: HsInputEventType.Key;
  key: Key;
  rawKey?: string;
  keyState: KeyState;
  phase?: 'start' | 'repeat' | 'finish' | 'cancel';
  isKeyPress?: boolean;
  isKeyRelease?: boolean;
  longPress?: HsLongPressInfo;
}
```

A separate `HsInputEventType.InputStart` / `InputFinish` pair is less attractive because it fragments key handling across multiple event types. Games already need the normalized `key`, `rawKey`, source adapter, and cancellation metadata. Keeping this as `HsInputEventType.Key` with a lifecycle phase is easier to consume and easier to keep backward-compatible.

## Agent Checklist For Games

- Handle gameplay in `onInputEvent`, not `findNextFocusable`.
- Use `phase: 'start'` to begin movement/action immediately.
- Use `phase: 'repeat'` for held/repeated input.
- Use `phase: 'finish'` or `phase: 'cancel'` to clear held input.
- After seeing any `phase`, ignore legacy key-state-only press/release events in that controller.
- Preserve velocity after release; use physics drag/friction to slow down.
- Treat long-press updates as repeated hold information, not as the first valid input.
- Add tests for short tap, held key, release, and velocity decay.
- Do not modify adapters unless the task is explicitly to change input infrastructure.
