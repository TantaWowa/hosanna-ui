# Rendering Pipeline Internals — Debugging Reference

## Render Cycle: setState → Pixels

```
1. view.someField = newValue
   → @state/@layoutState setter → setField() → pendingState[field] = value → makeDirty()
   
2. makeDirty() → isDirty = true → viewManager.invalidateViewState(this)

3. ViewManager._tick() — state apply pass (batched, max 200 passes)
   → view.applyStateChanges()
     → state = { ...state, ...pendingState }
     → getViews() → inflateViewStructs() (reconcile children)
     → OR render(changes) (leaf view → renderer.update())

4. ViewManager._tick() — layout pass
   → view.performViewManagerLayoutChildren()
     → measure() → layoutChildren() → layoutAt()

5. applyLayoutStateToNativeRenderer()
   → renderer.update({ opacity, translation, width, height, ... })

6. @sgField setter on renderer
   → nodeFieldObserverManager.notifyChange()
   → renderer.render()

7. render() updates DOM styles → browser paints
```

## Key Decorators

| Decorator | What it does | Triggers |
|-----------|-------------|----------|
| `@state` | Reactive property on view | `getViews()` rebuild + `render()` |
| `@layoutState` | Layout-affecting property | Same as @state + layout invalidation |
| `@sgField` | Maps renderer field to SG node | `render()` on renderer (DOM update) |
| `@sgFieldReadOnly` | Read-only SG field | Observer notification only, no render |

## ViewPhase Lifecycle

| Phase | Value | Meaning |
|-------|-------|---------|
| Initial | 0 | Created, not mounted |
| Pending | 1 | Intermediate |
| Mounted | 2 | Active on screen |
| Unmounting | 3 | Being torn down |
| Unmounted | 4 | Released |
| Hibernating | 5 | Suspended (renderer released, state kept) |

## View Reconciliation (inflateViewStructs)

When `getViews()` returns new children:
- **First mount**: Recursively builds all views via `buildView()`
- **Subsequent**: `reconcileChildren()` diffs by ID and class type
  - Same ID + same class → reuse, call `setState()` with changes
  - Same ID + different class → remove old, create new
  - Missing → remove and release to pool
  - New → create via `buildView()`

## WebSG Node Types

| Node | File | Key render() behavior |
|------|------|-----------------------|
| WebSGPoster | `web/sg/WebSGPoster.ts` | Resolves URI, loads image (sync/async), nine-patch support, blend color |
| WebSGLabel | `web/sg/WebSGLabel.ts` | Text content, font resolution, word-break, ellipsis, wrapping |
| WebSGRectangle | `web/sg/WebSGRectangle.ts` | Background color, dimensions, transform |
| WebSGNode | `web/sg/WebSGNode.ts` | Base: mount/unmount div, update styles |

## Animation System

### animateViews()
```
HosannaViewAnimator.animateViews(spec, duration, onCompleted)
  → Resolves target views by ID (deep search)
  → For each property: maps view field → renderer field
  → Reads current renderer values as fromValues
  → Registers with TimerService
  → Each tick: interpolate(from, to, fraction) → set field
  → On complete: persist final values back to logical view state
```

### Integration with @sgField
- During `animateViews()`, the animator sets renderer fields directly per tick
- Each `@sgField` setter triggers `render()` → DOM update
- This is why rotation/opacity animation causes poster flicker: `render()` re-runs image load

## Common Rendering Failure Modes

| Problem | Cause | What to check |
|---------|-------|---------------|
| View invisible | `viewPhase` stuck at 0/1 | `inspect_lifecycle()` — rendererAttached? |
| Property not updating | Set only in `onMount()`, not `render()` | Must sync in both |
| `@state private` no reactivity | `private` prevents decorator interception | Must be `public` |
| Flicker during animation | `@sgField` triggers `render()` which reloads image | `render_frequency()` |
| State cycling (A→B→A) | Property oscillates, triggers continuous re-render | `render_frequency()` — cycling detection |
| ViewManager infinite loop | `makeDirty()` called from `applyStateChanges()` | Max 200 passes guard |
| Child disappears after rebuild | `reconcileChildren()` can't match by ID | Check view ID stability |

## Key Source Files

| File | Responsibility |
|------|---------------|
| `src/hosanna-ui/views/lib/BaseView.ts` | View lifecycle, state, getViews, reconciliation |
| `src/hosanna-ui/lib/ViewManager.ts` | Tick loop, state apply + layout passes |
| `src/hosanna-ui/lib/decorators.ts` | @state, @layoutState decorators |
| `src/hosanna-bridge-lib/decorators.ts` | @sgField, @sgFieldReadOnly decorators |
| `src/hosanna-bridge-targets/web/sg/WebSGPoster.ts` | Image rendering, nine-patch, blend |
| `src/hosanna-bridge-targets/web/sg/WebSGLabel.ts` | Text rendering |
| `src/hosanna-bridge-targets/web/sg/WebSGNode.ts` | Base DOM node |
| `src/hosanna-ui/lib/animation.ts` | ViewJsonAnimator, HosannaViewAnimator |
| `src/hosanna-ui/views/lib/ViewFragmentProvider.ts` | Fragment creation, data binding, status |
