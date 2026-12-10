# Performance sanity scenario matrix

This document defines what `npm run test:sanity` is intended to exercise for runtime-regression detection.

## Scope

`test:sanity` is a curated run of existing unit/integration-style tests that cover expensive or high-risk framework behavior:

- AppConfig parsing, style resolution, and translation plumbing.
- Fragment creation/reuse and fragment utility workflows.
- Focus manager traversal and callback-heavy focus transitions.
- Layout passes for Group/HGroup/VGroup/GridGroup.
- CollectionView data source lifecycle and navigation (left/right/up/down behavior via interaction suites).
- EPG program layout and EPG view behavior.

## Included test files

| Category | File |
|---|---|
| App config + parsing + types/translations | `src/hosanna-ui/views/lib/AppConfig.test.ts` |
| View composition + config-driven build | `src/hosanna-ui/views/lib/ViewBuilder.test.ts` |
| Fragment lifecycle | `src/hosanna-ui/views/lib/ViewFragmentProvider.test.ts` |
| Fragment helpers/utilities | `src/hosanna-ui/lib/FragmentUtils.test.ts` |
| Focus manager complex traversal | `src/hosanna-bridge-lib/FocusManager.test.ts` |
| Tick/layout orchestration | `src/hosanna-ui/lib/ViewManager.test.ts` |
| Group layout | `src/hosanna-ui/views/groups/Group.test.ts` |
| HGroup layout | `src/hosanna-ui/views/groups/HGroup.test.ts` |
| VGroup layout | `src/hosanna-ui/views/groups/VGroup.test.ts` |
| GridGroup layout | `src/hosanna-ui/views/groups/GridGroup.test.ts` |
| CollectionView data source + rows | `src/hosanna-list/CollectionViewDataSource.test.ts` |
| Collection interactions (directional nav paths) | `src/hosanna-list/CollectionViewInteractions.test.ts` |
| Collection focus transitions | `src/hosanna-list/CollectionViewFocusManager.test.ts` |
| CollectionView core behavior (row/scroll scenarios) | `src/hosanna-list/CollectionView.test.ts` |
| EPG program layout | `src/hosanna-list/EPGProgramLayout.test.ts` |
| EPG view behavior | `src/hosanna-list/EPGView.test.ts` |

## Notes

- This is intentionally broader than the previous minimal sanity trio so regressions in the key scenarios are more likely to surface.
- `npm run test:sanity:baseline` wraps this suite and compares wall-clock duration against `perf-baselines.json` per machine fingerprint.
