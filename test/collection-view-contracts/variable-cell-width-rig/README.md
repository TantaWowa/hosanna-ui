# VariableCellWidth regression contract

The fixture preserves the four static and four eager/lazy source rows,
including the four 100-item rows. Browser evidence owns measured cell sizes
and positions. Hermetic tests use deterministic width inputs to traverse real
production variable-width rows without depending on browser font measurement.
The runtime harness installs those widths and positions through
`HorizontalRowLayout.setCellWidthsAndPositions()`, the same production entry
point used after variable-width content measurement. It fails immediately if
only one geometry array is supplied, the row is not configured with
`isVariableWidth`, or the layout did not retain the supplied positions.
Every reachable transition is replayed and its focus, virtual position,
animation trajectory, and rendered-cell geometry digest is compared with a
checked-in approved snapshot.

The browser artifact is evidence for human review and recertification; it is
not updated automatically when a runtime snapshot fails.

```bash
npm run test:collection-view-contracts:full -- \
  --rig=variable-cell-width --capture-only=true
```
