# HorizontalFocusStrategies regression contract

The fixture preserves all nine source rows and their Fixed, Floating, Hybrid,
and Hybrid-variable-width horizontal behavior. The browser candidate records
the complete vertical path and every reachable Right/Left checkpoint with
cell geometry and trajectory frames. Hermetic tests mount real production
rows in a real `CollectionView`, replay every reachable horizontal transition,
and compare focus, virtual positions, animation frames, and rendered-cell
geometry against checked-in approved snapshots.
The two Hybrid-variable-width rows are explicitly configured with
`isVariableWidth` and install deterministic geometry through the production
`setCellWidthsAndPositions()` API; harness guards prevent a silent fallback to
uniform-width layout.

The browser artifact is evidence for human review and recertification; it is
not updated automatically when a runtime snapshot fails.

```bash
npm run test:collection-view-contracts:full -- \
  --rig=horizontal-focus-strategies --capture-only=true
```
