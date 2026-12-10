# View Lifecycle

## Lifecycle Events for Rendering a BaseView

This is the order in which things happen

1. **Constructor**: Initializes the view.
2. **applyInitialState**: Applies the initial state and resolves styles.
3. **onMount**: Called when the view is mounted.
4. **createRenderer**: Creates the renderer for the view.
5. **addRendererToParentViewRenderer**: Adds the renderer to the parent view's renderer.
6. **applyStateChanges**: Applies pending state changes.
7. **measure**: Measures the view's dimensions.
8. **getViews**: Retrieves the view structures.
9. **inflateViewStructs**: Inflates the view structures.
10. **layoutChildren**: Lays out the child views.
11. **applyLayoutState**: Applies layout-related state changes.
12. **render**: Renders the view with the specified changes.
13. **onFocus**: Called when the view receives focus.
14. **onBlur**: Called when the view loses focus.
15. **onUnmount**: Called when the view is unmounted.

## When `measure` is Called and `calculateLayout` is Set

### `measure`

The `measure` method is called during the `applyStateChanges` phase to determine the dimensions of the view. It sets the `calculatedWidth` and `calculatedHeight` properties based on the view's state.

### `calculateLayout`

The `calculateLayout` method is set during the `layoutChildren` phase. It determines the position and size of each child view within the parent view. This method is overridden in views like `VGroup` and `HGroup` to provide specific layout logic.

### Example from `VGroup`

In `VGroup`, the `layoutChildren` method calculates the vertical alignment and spacing of child views:

```typescript
// filepath: ../../src/hosanna-ui/views/groups/VGroup.ts
override layoutChildren() {
  // ...existing code...
  const maxGroupWidth = this.getMaxGroupWidth();
  let y = this.getYOffset();
  for (const child of this.children.filter((v) => v.includeInLayout)) {
    const x = this.horizAlignment === SGHorizontalAlignment.Left ? 0 : this.horizAlignment === SGHorizontalAlignment.Center ? (maxGroupWidth - child.calculatedWidth) / 2 : maxGroupWidth - child.calculatedWidth;
    child.layoutAt(x, y, oh, ow);
    y += child.calculatedHeight + space;
  }
  y -= space;
  this.isLayoutDirty = false;
  this.calculatedWidth = maxGroupWidth;
  this.calculatedHeight = y;
  // ...existing code...
}
```

### Example from `HGroup`

In `HGroup`, the `layoutChildren` method calculates the horizontal alignment and spacing of child views:

```typescript
// filepath: ../../src/hosanna-ui/views/groups/HGroup.ts
override layoutChildren() {
  // ...existing code...
  const maxGroupHeight = this.getMaxGroupHeight();
  let x = this.getXOffset();
  for (const child of this.children.filter((v) => v.includeInLayout)) {
    const y = this.vertAlignment === SGVerticalAlignment.Top ? 0 : this.vertAlignment === SGVerticalAlignment.Center ? (maxGroupHeight - child.calculatedHeight) / 2 : maxGroupHeight - child.calculatedHeight;
    child.layoutAt(x, y, oh, ow);
    x += child.calculatedWidth + space;
  }
  x -= space;
  this.isLayoutDirty = false;
  this.calculatedWidth = x;
  this.calculatedHeight = maxGroupHeight;
  // ...existing code...
}
```

## View Invalidation and Layout Behavior

Groups like `VGroup` layout their children whenever they are notified that a child has changed or if their state changes, which might affect fundamental layout properties like horizontal alignment or width. The children measure and lay themselves out when their state changes or when their parent asks them to.

This process works in a top-down manner during regular rendering, where the parent view dictates the layout of its children. However, when a change occurs deep in the hierarchy, the process works bottom-up. The child notifies its parent, which then re-evaluates its layout and potentially propagates the changes up the hierarchy.


