# VerticalFocusStrategies regression contract

This directory owns an independent deterministic fixture for 1, 2, and 10
rows and exercises Floating, Fixed, and Hybrid vertical strategies. Browser
evidence includes initial state, single Down, genuine long press, complete
Down/Up and horizontal traversal, animation frames, and the rig's eight
programmatic navigation actions.

The hermetic runtime suite instantiates the production `CollectionView` and
row classes, then compares initial state, full Down/Up journeys, long press,
animation frames, and all eight programmatic navigation actions against
checked-in approved snapshots. Framework-owned capture tooling launches the
private rig package in a disposable runtime:

```bash
npm run test:collection-view-contracts:full -- \
  --rig=vertical-focus-strategies --capture-only=true
```

`candidate.capture.json.gz` is lossless browser evidence. It must be reviewed
by a human before using it to approve or refresh runtime expectations.
