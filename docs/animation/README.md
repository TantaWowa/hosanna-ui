# View animations

Hosanna views can animate configured focus styles or accept an imperative
`animateViews` request. Both use `HosannaViewAnimator` for binding resolution,
renderer-field ownership, reconciliation, interruption and cleanup. The
`animated` descriptor supplies properties, destination values and duration to
that shared implementation. `ViewJsonAnimator` supplies interpolation and the
animation clock on Roku and the browser emulator. Animations target 60 updates per second
using continuous 16.67ms deadlines and a 1ms clock-resolution tolerance. Late
callbacks apply the current position and skip missed deadlines; they do not replay
old frames. Progress uses elapsed time since start/resume, and the final endpoint
is applied when its duration expires even between scheduled deadlines. Slower app
ticks reduce the available update rate without stretching the duration.

## Focus styles in app.config

Keep endpoint values in the existing status blocks. Add `animated` alongside
those blocks to choose the properties and focus durations:

```json
{
  "normal": {
    "opacity": 0.65,
    "scale": [1, 1],
    "labelOpacity": 0.5
  },
  "focused": {
    "opacity": 1,
    "scale": [1.08, 1.08],
    "labelOpacity": 1
  },
  "selected": {
    "opacity": 0.8,
    "scale": [1, 1],
    "labelOpacity": 0.65
  },
  "focusSelected": {
    "opacity": 1,
    "scale": [1.12, 1.12],
    "labelOpacity": 1
  },
  "animated": {
    "properties": ["opacity", "scale", "labelOpacity"],
    "focusInMs": 160,
    "focusOutMs": 120
  }
}
```

Supported fields are `opacity`, `scale`, `translation`, `color`, and the Button
logical fields `labelOpacity` and `backgroundColor`. Colors blend as RGBA,
including alpha. Use a fixed-size Group host for translation so a stack layout
does not own the animated position. Set a fixed `scaleRotateCenter` on the view when scaling
around its center. Properties outside the list retain their ordinary style
behavior. Styles without `animated` retain immediate transitions.

Focus changes choose the existing target status and commit its logical values
immediately. The animator captures the current renderer values before applying
the new style and protects its fields while the view and its children reconcile.
The renderer animates toward that status's values, including when direction
reverses. For a selected Button, the pair is `selected` / `focusSelected` when
the style supplies `focusSelected`. An unrelated parent render must preserve the
current transition and its settled result. There is no extra animated status,
and callers do not invoke `animateViews` from focus handlers.

## CollectionView fragment focus styles

Cell and header fragments can animate child fields from CollectionView’s item
or row focus progress. The guide covers configured endpoints, progress callbacks,
and a data-driven example. [CollectionView fragment focus animation](../list/fragment-focus-animation.md)

## Imperative animation

`BaseView.animateViews` delegates to `HosannaViewAnimator.animateViews` and
returns the animator. Keys identify subviews, and values identify logical state
properties:

```ts
this.animateViews({
  privacyButton: { opacity: 0 },
  loginButton: { opacity: 1, labelOpacity: 1 },
}, 500, () => {
  console.info('Animation completed');
});
```

The helper resolves providers, starts from current renderer values, and replaces
an earlier animation on the target view or a bound child view. `pause()`, `resume()`,
and `stop()` control the returned animator. Unlike configured styles, imperative
calls retain their existing logical values until natural completion. Completion
persists the reached endpoint before invoking the completion callback. Stopping
an animation does not commit its abandoned endpoint or invoke that callback.
A composite provider can map one logical
property to a child view:

```ts

override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
  if (prop === 'labelOpacity') {
    return [{ view: this.getSubView('sgLabel'), field: 'opacity' }];
  }
  return super.getAnimationPropsForStateProperty(prop);
}
```

Bindings can also name a renderer directly with `{ renderer, field }`.
Use a child-view binding when possible so the animator can track that child's
renderer lifetime. A raw renderer outside the resolved view chain retains the
caller's responsibility for its lifetime. Missing or unmounted target IDs are skipped.

Both entry points preserve intermediate values across unrelated renders. A new
logical value cancels the conflicting animation. A replacement animation starts
overlapping fields from their current samples; configured fields it does not
take over settle to their committed values. Renderer replacement, release and
reuse cancel the animation before its nodes can be used again. Ownership is
released before completion callbacks run, allowing callbacks to start the next
animation safely.

## Keep the parent source synchronized

Imperative completion updates the target view's local state. It cannot update
the parent field used to create that view. If the parent renders
`Button({ opacity: this.loginOpacity })`, it still owns `loginOpacity`; updating
only the child's `state` or `props` leaves the parent's next render stale.

For example, synchronize the parent source when an imperative transition
completes:

```ts
this.animateViews({ loginButton: { opacity: 0 } }, 200, () => {
  this.loginOpacity = 0;
});
```

Here `loginOpacity` is a parent `@state` field read by `getViews()`. Unrelated
parent renders during the animation keep the current sample while the logical
value is unchanged. The callback synchronizes the parent's source for renders
after completion. An explicit change to that source during animation takes
precedence and cancels the old animation. Configured focus transitions keep
their destination in the style and commit it as soon as the status changes.

## Rig proof

Open **State Animation Rig** from the Animation menu. Choose Normal, Focused,
Selected, or Selected + focused. Destination controls retain focus while the card
previews that status. All rig transitions use 250ms. Move focus off/on the card and press OK on it
to toggle selection. The combined state's config key is `focusSelected`.

The rig permanently exercises all six properties together: root opacity, scale,
horizontal translation, label opacity, background tint, and text color. A fixed-size
Group holds the translating card; the supporting controls keep their positions.

The label counts distinct observed renderer values across all six properties, including the endpoint and
excluding the initial value. It reports elapsed time and approximate observed
updates per second. The 8ms observer can miss updates; this is not display FPS.
Sampling belongs to the rig and stops when the screen disappears. Reports update
after completion so their parent rerender does not disturb the measured animation.
The requested destination label updates with the existing state change.

The existing **Hosanna View Animation Rig** retains its imperative 20-button examples.
