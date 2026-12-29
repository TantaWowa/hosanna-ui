---
id: the-basics-views-subviews-and-children
title: Views, SubViews, and Children
description: Understand Hosanna UI's view hierarchy, IDs, and how to work with subViews, children, and renderers.
sidebar_position: 8
---

import Admonition from '@theme/Admonition';

### Why This Matters

Hosanna uses a declarative view tree. You describe state and return view structs; the framework builds real views, wires parent/child relationships, and mounts native renderers.

## Key Concepts

- **View**: A stateful framework object backed by `BaseView<T>` and a
  platform renderer.
- **SubViews**: Views created by a composite view’s `getViews()` result. They are declared children and tracked in `subViews` (flat list) and `subViewsById`.
- **Children**: The on-screen mounted hierarchy. Managed via `addChild/insertChild/removeChild` and tracked in `children` and `childrenById`.

<Admonition type="note" title="SubViews vs Children">
SubViews are the declared structure from `getViews()`. Children are the mounted, on-screen structure. Most composite views have both.
</Admonition>

## How Views Are Built

1. You update state and return structs from `getViews()`.
2. Hosanna inflates structs into views via `buildView()`.
3. Each view `onMount()` creates a renderer and becomes a child of its parent.
4. IDs are resolved and stored for fast lookup.

### Sequence

![State changes flow through ViewManager, generated view structs, ID-based reconciliation, renderers, and layout invalidation](/img/diagrams/view-reconciliation-lifecycle.svg "diagram:view-reconciliation-lifecycle")

## IDs and Auto-Generation

- You can set `id` on any struct. If omitted, Hosanna auto-generates hierarchical IDs based on position.
- IDs are stable within a render pass and used for reconciliation and lookups.

<Admonition type="tip" title="Tip: Name Important Views">
Assign explicit IDs to views you need to access later (focus, bounds, animations). Let others auto-generate.
</Admonition>

### How IDs Are Applied

- During `applyStateChanges`, `applyIdsToViewStructs()` fills in missing IDs. It leaves explicit IDs unchanged.
- All groups in one `getViews()` result share a lookup. If two groups declare a child named `title`, only the later declaration can be found by that ID. Give repeated children stable IDs such as `left-title` and `right-title`. Separate components can each use `title` inside their own `getViews()`.
- Root auto IDs use the `_hsvid_<index>` prefix. Descendants append their
  sibling index to the parent ID, for example `_hsvid_0-2`. Treat this as an
  implementation detail, not a test or navigation contract.

### Rebuilds and delayed work

Hosanna can call `getViews()` many times while a view is mounted. Describe the
controls from state there. Start a delay when the view mounts or in a user
event, keep its handle and cancel it on restart and unmount. Have the timer
update state so the next rebuild preserves the change.

For a button that calls an instance method, use
`.onClick(() => this.refresh())`. This keeps the JavaScript receiver and
avoids storing a second callback on the view itself.

## Working with SubViews and Children

- `getSubView<T>(id, deep?)` looks up declared subViews (optionally recursive).
- `getChildView<T>(id)` returns mounted children by ID.
- `getSubViewRenderer<T>(id)` returns a subView’s renderer if mounted.

<Admonition type="tip" title="Tip: Prefer SubView Lookups">
Use `getSubView` for declaration-time relationships and `getChildView` when you need the mounted instance.
</Admonition>

### Generics and Safety

APIs accept generics so you get type-safe results:

```ts
const label = this.getSubView<LabelView>('title');
const grid = this.getChildView<GridGroupView>('results');
const renderer = this.getSubViewRenderer<ISGNGroup>('thumbnail');
```

<Admonition type="caution" title="Caution: Nullability">
Lookups can return undefined. Guard before use, especially during initial mount.
</Admonition>

## Class Relationships

![Declared subview ownership, the mounted child hierarchy, and target-specific renderer trees are related but distinct structures](/img/diagrams/view-ownership-and-renderer-trees.svg "diagram:view-ownership-and-renderer-trees")

## Getting Views and Renderers

- Views expose `renderer?: R`. It is present when mounted.
- The framework's reconciler uses `addSubView`/`insertSubView`/`removeSubView`
  and `addChild`/`insertChild`/`removeChild` internally. Application views
  should normally change state and return the desired structure from
  `getViews()` instead of mutating these collections.
- `viewOwner` links a subView back to its creator.

<Admonition type="info" title="Where Do Renderers Come From?">
`onMount()` calls `createRenderer()` and attaches it to the parent’s renderer. On web, renderers are fake SG nodes; on Roku they are SceneGraph nodes.
</Admonition>

## Focus and Layout Tips

- Composite views act as focus groups and can set an initial focus via
  `.isInitialFocus()` on a child struct.
- `layoutChildren()` positions mounted children using their `translation`, `width`, and `height`.
- Use `getBoundsInParent(view)` or `getBoundsInApp()` when you need math-friendly rectangles.

<Admonition type="tip" title="Tip: Restore Focus Gracefully">
Use `setFocusedSubview(id)` to hint where focus should land when children change.
</Admonition>

## Troubleshooting

- If a lookup fails, verify the ID is actually present on the struct in the latest `getViews()` output.
- Ensure the view is mounted before touching its `renderer`.
- Prefer explicit IDs on interactive views to avoid auto-ID shifts when order changes.

## ⚙️ Key APIs

<Admonition type="note" title="Key Methods">
- `getSubView<T>(id, deep?)`: Find a declared subView by ID; deep search optional.
- `getChildView<T>(id)`: Find a mounted child by ID.
- `getSubViewRenderer<T>(id)`: Get a subView’s renderer.
- `addChild/insertChild/removeChild`: Internal mounted-hierarchy operations.
- `addSubView/insertSubView/removeSubView`: Internal declaration/reconciliation
  operations.
</Admonition>

<Admonition type="caution" title="Avoid Mutating During Render">
Don’t change state inside `getViews()`. Compute structure only; set state before/after.
</Admonition>
