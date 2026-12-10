# SeasonList regression contract

This matrix covers empty and loaded states, Floating/Fixed/Hybrid vertical
strategies, all four main tabs, all three dependent season tabs, both sticky
headers, complete vertical/horizontal traversal, long press, row visibility,
cell geometry, and animation frames. The deterministic browser host uses local
assets and immediate data; the original delayed/network-backed example stays
untouched.

```bash
npm run test:collection-view-contracts:full -- \
  --rig=season-list --capture-only=true
```

Hermetic tests independently exercise production `CollectionViewDataSource`,
`CollectionViewDSLManager`, real production row classes, relayout, and ordered
sticky-header reconciliation. They replay every vertical strategy and selected
main/dependent tab variant, including full Down/Up journeys, long press,
animation frames, visibility, sticky state, and layout, against checked-in
approved snapshots. Dedicated contracts protect nested dependent sticky-row
restoration.

The browser artifact is evidence for human review and recertification; it is
not updated automatically when a runtime snapshot fails.
