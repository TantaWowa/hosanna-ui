# CollectionView long-press interior-stop contract

This contract protects the approved vertical focus lifecycle for focusable
supplementary headers across real `HorizontalRow`, `GridRow`, and `ListRow`
instances. It has two independent layers: guarded browser evidence from a
framework-owned deterministic host, and a hermetic production-runtime replay.

## Approved product rules

- A held Down from a cell accelerates toward the last focusable row without
  focusing intermediate supplementary headers.
- `LongPressEnd` for a hold owned by CollectionView retargets the active
  animation to an interior row; an unowned end event does not move focus.
- A hold allowed to finish reaches the first or last focusable row.
- Held Up skips the current row header; short Up takes it.
- Held Down from a focused header leaves the header and accelerates; short Down
  only restores that row's remembered cell.
- Ordinary header/cell stops continue to work after a hold and during queued
  rapid Up/Down presses.

## Running

```bash
npm run test:collection-view-contracts:runtime
```

The runtime config discovers this directory through the
`*-rig/**/*.contract.test.ts` convention. Routine tests use the production
`NativeKeyInputSequencer`, `CollectionViewView`, supplementary view, row, and
layout classes. They have no browser, samples checkout, network, or video
dependency.

## Deterministic fixture

The eight rows preserve the authored H/P/X matrix and add meaningful row-type
coverage: H0/H1/H2 are consecutive focusable headers, P3 is passive, H4 is
focusable, X5 is hidden, and H6/H7 are focusable. The rows rotate through
Horizontal, Grid, and List implementations and use stable local item IDs and
assets.

The framework-owned browser host launches its private
`CollectionViewSupplementaryViewsRig` copy from a disposable runtime. The
runner installs the current framework checkout into that runtime and removes
the runtime after capture.

Direct source URL used by the capture runner:

```text
http://localhost:5170/?adapters=keyboard,mouse&defaultSpringboardRig=CollectionViewSupplementaryViewsRig&noAutoOpenLastScreen=true&cvContractStrategy=<fixed|floating|hybrid>
```

## Candidate matrix and retained observables

For Fixed, Floating, and Hybrid, capture:

- initial state;
- complete short Down/Up traversal through every header and cell stop;
- completed Down and Up holds;
- Down and Up holds released at deterministic interior cell slots (row 2 item
  0 and row 5 item 2, respectively), then settling one in-flight cell later at
  row 2 item 1 and row 5 item 1 when the browser's deferred key-up arrives;
- held Down beginning on H0's focused header;
- short Up inside H1's GridRow from item 4 to item 0 before a second Up
  takes H1's focusable header;
- short Up inside H2's ListRow from item 1 to item 0 before a second Up
  takes H2's focusable header;
- four queued rapid Down presses from H1's GridRow cell, preserving the H2
  header/cell ordering before settling on H2's second ListRow cell;
- four queued rapid Up presses from H4's GridRow cell, preserving the H4 and
  H2 header ordering before settling inside H2's ListRow at item 2.

Every settled checkpoint retains focus/target indices, runtime row types, virtual positions,
visible rows, active visible/sticky/focused row and cell geometry, focus
indicator geometry, and the explicit header/footer/cell focus slot. Inactive
pooled-row translations are excluded because they preserve an arbitrary last
render tick rather than observable settled geometry. Held and rapid journeys
additionally retain a deduplicated supplementary-focus trajectory. Ordinary
animation interpolation frames are excluded because their timer sampling is
not contractual; the supplementary focus sequence is contractual. Rapid-input
trajectories retain the initial cell, every supplementary stop, the first cell
restored after a supplementary stop, and the final slot; arbitrary in-flight
cells between those boundaries are excluded.

## Approval state

The browser artifact remains `CANDIDATE — HUMAN APPROVAL REQUIRED` until the
complete matrix is captured twice, structurally reviewed, and explicitly
approved. No gzip candidate, exact runtime snapshot, or comparator mapping may
be added before that separate approval.
