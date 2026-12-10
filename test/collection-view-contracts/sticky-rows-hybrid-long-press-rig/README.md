# StickyRowsHybridLongPress regression contract

This suite derives from `CollectionViewStickyRowsHybridLongPressRig` without
modifying the example. It covers all four sticky-header selections under
Floating, Fixed, and Hybrid strategies, with initial, complete traversal,
horizontal traversal, genuine long-press trajectories, sticky state, focus,
and row/cell geometry.

The browser layer additionally runs a stateful Supplements journey under all
three vertical strategies: held Down, held Up to reset, held Down again, Right,
then Up. It compares first-versus-second held-scroll behavior, requires real
intermediate focus progress and a visible CollectionView-owned focus indicator,
and checks that Right and Up remain within the final grid row.

The hermetic suite builds the equivalent fixture with production
`CollectionView` and row classes, replays every strategy and tab-specific
vertical/long-press journey, and compares the resulting states and trajectories
with checked-in approved snapshots. A dedicated contract protects upward
dependent-row restoration for an already-sticky Hybrid target.

```bash
npm run test:collection-view-contracts:full -- \
  --rig=sticky-rows-hybrid-long-press --capture-only=true
```

The checked-in compressed artifact is browser evidence for human review and
recertification. It is never used to auto-accept a runtime behavior change.
