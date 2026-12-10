# Vertical sticky focus-rectangle contract

This human-maintained contract is derived from
`CollectionViewVerticalStickyFocusRectRig`. It protects the Fixed, Floating, and
Hybrid vertical-focus journeys from a dependent row back to an already-pinned
sticky header.

The approved browser matrix contains initial state plus complete Down/Up
traversal through four deterministic `HorizontalRow` instances for each of the
three vertical strategies (21 settled checkpoints). It captures
the real shared focus-indicator poster rather than inferring its position from
the focused cell. Intermediate browser animation frames are excluded because
timer scheduling is not contractual for this regression; every settled focus,
target, virtual position, sticky row, rendered row/cell geometry, and poster
endpoint is retained.

The routine executable test independently owns the fixture in `hosanna-ui`,
mounts real production CollectionView and row classes, and asserts for Fixed,
Floating, and Hybrid that the returning poster uses the sticky row's pinned
`screenYPosition`.

Run it through:

```bash
npm run test:collection-view-contracts:runtime
```
