# Performance benchmark usage examples

Use these examples from the `hosanna-ui` repository root. For implementation
details and the complete metric reference, see [README.md](README.md).

## Before the first Web run

```bash
npm install
npx playwright install --only-shell chromium
npm run perf:list
```

## Example 1: Check current uncommitted work

Compare the current working tree with the last commit on the current branch:

```bash
npm run perf:web -- \
  --scenario=cv-vertical-longpress-floating \
  --baseline-ref=HEAD
```

This is the fastest useful check while editing framework code. The runner does
not switch branches or remove uncommitted changes.

## Example 2: Inspect direct SceneGraph writes

```bash
npm run perf:web -- \
  --scenario=cv-vertical-longpress-floating \
  --baseline-ref=HEAD \
  --sg-fields
```

The normal report shows only `SG direct field writes`. `--sg-fields` adds the
per-field rows, such as `translation`, `visible`, `opacity`, and `width`.

Direct field-write counts are authoritative on Web. Roku native field writes
bypass the instrumented TypeScript setter and may appear as zero.

## Example 3: Check a complete branch against main

Compare the current branch and working tree with local `main`:

```bash
npm run perf:web
```

Compare with the latest fetched remote main instead:

```bash
git fetch origin main
npm run perf:web -- --baseline-ref=origin/main
```

Use an exact commit when the comparison must be reproducible:

```bash
npm run perf:web -- --baseline-ref=<COMMIT_SHA>
```

## Example 4: Run a focused group

```bash
npm run perf:web:horizontal
npm run perf:web:vertical
```

Each group runs its fixed, floating, and hybrid focus-animation scenarios. All
comparison tables are collected and printed together after the group finishes.

Run the dedicated vertical long-press fixture whose Grid, Horizontal, and List
supplementary headers are all eligible for focus with:

```bash
npm run perf:web -- --group=vertical-focusable-headers --baseline-ref=origin/main
```

## Example 5: Run on Roku

The Roku must be in developer mode and reachable by IP. Provide its developer
password without putting the value in source:

```bash
ROKU_DEVPASSWORD='<developer-password>' npm run perf:roku -- \
  --device=192.0.2.50 \
  --scenario=cv-horizontal-scroll-fixed \
  --baseline-ref=HEAD
```

Run all horizontal or vertical Roku scenarios with:

```bash
ROKU_DEVPASSWORD='<developer-password>' npm run perf:roku:horizontal -- --device=192.0.2.50
ROKU_DEVPASSWORD='<developer-password>' npm run perf:roku:vertical -- --device=192.0.2.50
```

## Example 6: Debug a Web scenario visually

Install full Chromium once for headed debugging:

```bash
npx playwright install chromium
```

Then run the benchmark with `--headed`:

```bash
npm run perf:web -- \
  --scenario=cv-horizontal-scroll-hybrid \
  --baseline-ref=HEAD \
  --headed
```

Normal benchmark runs use Playwright's standalone Chromium headless shell, so
they do not launch the foreground-capable desktop Chrome application or take
keyboard focus. Use `--headed` only to inspect the test app or reproduce a
scenario problem.

## Short result examples

### No meaningful difference

```text
Elapsed time:    1141 ms -> 1142 ms   (+0.1%)
Animation ticks: 71 -> 71             (0.0%)
```

This is consistent with normal timing noise when the supporting operation
counts are also unchanged. It is not evidence of a regression.

### Extra work detected despite similar elapsed time

One intentional supplementary-view regression produced:

```text
Elapsed time:           1350 ms -> 1351 ms   (+0.1%)
Total tick work:          20 ms ->   22 ms  (+10.0%)
ViewFragment updates:         49 ->      51   (+4.1%)
SG direct field writes:     3665 ->    4249  (+15.9%)
```

Elapsed time alone did not expose the change clearly, but the operation counts
showed additional framework work. This is why results require human review and
why timing and supporting metrics should be considered together.

### Reading the scheduling counters

```text
Tick gaps >16.7 ms: 12 -> 11 (-8.3%)
```

This means one fewer measured interval exceeded 16.7 ms. It is a scheduling
signal, not proof that exactly one fewer video frame was dropped.

## Result files

Every run writes ignored diagnostic files under `test-results/performance/`:

```text
<scenario>-<platform>-baseline.json
<scenario>-<platform>-candidate.json
```

The next run of the same scenario and platform replaces them. Compare an
existing pair manually with:

```bash
npm run perf:compare -- <baseline.json> <candidate.json>
npm run perf:compare -- <baseline.json> <candidate.json> --sg-fields
```

The benchmark intentionally has no automatic pass/fail threshold. The report
highlights differences; a developer decides whether they are acceptable for
the behavior being tested.

## CI behavior

Normal CI runs `cv-vertical-longpress-fixed` as the minimum Web check because it
covers multiple row types, sticky behavior, a CustomView hero, supplementary
headers, and vertical recycling. Changes to CollectionView, the benchmark, or
the measured ViewManager, fragment, decorator, and virtual SceneGraph paths
require review of the fixed vertical long-press scenario. Nightly runs the full Web suite. CI verifies that valid measurements can be
produced and uploads the JSON results; it does not fail solely because a timing
percentage increased.

The `⚠️ Web performance — review results` check publishes its comparison
reports in the GitHub workflow summary and emits a warning annotation. When a
change matches the review rule, the PR receives a `performance-review-required`
label, a single bot comment links to the latest workflow run, and the
`Performance results reviewed` status remains pending. The comment is updated
on later runs instead of creating duplicates. After a qualifying approval, a
trusted default-branch workflow verifies the successful status and removes the
label. These signals request human review; they do not apply a performance
threshold.

The path-to-action mappings live under `prScopeRules` in `hst.json`. Inspect
which rule and npm action a branch selects with:

```bash
npx hst ci:project-actions --base=origin/main --head=HEAD
```

Add `--run` to execute the selected npm action. The reusable evaluator belongs
to `hosanna-tools`; this repository only declares its project-specific rule.
