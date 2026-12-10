# CollectionView focus-transition regression contract

This deterministic fixture mirrors the essential shape of
`CollectionViewFocusTransitionsRig` without importing the samples app. It owns
three heterogeneous real `HorizontalRow` instances: a landscape row using the
CollectionView Continuous default, an Instant portrait row, and a Start/End
square row.

The hermetic contract mounts those rows in a real production `CollectionView`
and exercises its real `CollectionViewFocusManager` and internal transition
strategies. It protects these observable behaviors:

- Continuous remains the default and interpolates visible geometry;
- Instant applies destination geometry immediately and waits for settled
  vertical layout before revealing the indicator;
- Start/End fades out at the source and in at the destination for fast presses;
- queued Start/End traversal stays partially visible until settled;
- entering a Continuous row clears queued Start/End state.

The focus-indicator poster is observed directly as the rendering boundary.
Generated handles, timers, mock call history, and sample assets are excluded.
Routine execution is hermetic and does not read or mutate
`hosanna-ui-samples`.

```bash
npm run test:collection-view-contracts:runtime
```
