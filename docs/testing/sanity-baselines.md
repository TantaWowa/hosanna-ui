# Sanity timing baselines

Hosanna's sanity baseline runner (`npm run test:sanity:baseline`) measures both:

1. **Whole-suite duration** (`suiteDurationMs`)
2. **Per-test duration** (`testDurationsMs` keyed by full test name)

This makes regressions easy to pinpoint while still guarding the full run time budget.

## How it works

- The runner executes `npm run test:sanity` with Vitest's JSON reporter enabled.
- It stores parsed per-test timings from `assertionResults[].duration`.
- It compares current timings against `perf-baselines.json` for the current machine fingerprint.

## Missing baseline behavior

If the current machine has no baseline entry:

- The sanity tests still run to completion.
- The runner prints a copy/paste command that can merge the new baseline entry into `perf-baselines.json`.
- It also prints the raw JSON entry for manual review.

This allows baseline bootstrapping without failing immediately on first run.

## Updating baselines

Preferred local flow:

```bash
npm run test:sanity:baseline
```

Then copy the emitted command from terminal output to merge the new baseline entry.

If you intentionally want automatic local baseline writing on missing entries:

```bash
HOSANNA_SANITY_BASELINE_RECORD=1 npm run test:sanity:baseline
```

## Baseline schema highlights

Each baseline entry now includes:

- `suiteDurationMs` - total sanity suite duration
- `testDurationsMs` - map of `"<suite full test name>": <milliseconds>`
- `tolerancePercent` - threshold used for both suite and per-test regression checks

`sanityDurationMs` is still emitted for backward compatibility with older tooling.
