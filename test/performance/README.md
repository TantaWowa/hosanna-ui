# CollectionView and AppConfig performance benchmarks

The runner builds the test application in `app/` with the selected baseline
and the current framework source. It has no dependency on `hosanna-ui-samples`.

For a shorter copy-and-run guide with example results, see
[USAGE_EXAMPLES.md](USAGE_EXAMPLES.md).

Each command compares the same deterministic scenario using two framework
sources on the same machine or Roku device:

- **Baseline:** the Git revision selected by `--baseline-ref` (`main` by default).
- **Candidate:** the current `hosanna-ui/src` working tree, including uncommitted changes.

The runner does not switch branches or stash files. It materializes the baseline
in a temporary directory and leaves the working tree unchanged.

The unqualified suite (`npm run perf:web` or `npm run perf:roku`) retains the
nine existing scroll scenarios. Select the new listener and recycling scenarios
explicitly with `--scenario`, `--group=mixed-listeners`, `--group=mixed-grid`, or
`--group=recycling`. Listener scenarios require a feature-capable baseline so
an old baseline does not fail compilation on APIs it does not define.

`cv-horizontal-disabled-recycling` can run against feature-free `main` when
selected explicitly. Its shared scrolling fixture has no dependency on
the feature-only listener probe. The full `recycling` group still requires a
feature-capable baseline because it also contains the vertical listener case.

Each scrolling scenario performs three warm-up runs followed by five measured Web runs
or ten measured Roku runs. Each revision is launched twice on Web, producing 10
Web samples per scenario. Roku keeps three launches and produces 30 samples per
scenario. The app emits one machine-readable result after each launch:

```text
HS_PERF_RESULT {"scenario":"cv-horizontal-scroll-fixed",...}
```

Use `--launch-cycles=1` for a quick host or scenario smoke test. Regression
comparisons should keep the default two alternating baseline/candidate Web cycles.
Pass `--launch-cycles=3` when an investigation needs the previous, higher-sample
Web profile.

Normal framework logging is excluded from measured captures:

- Web: launch with `logLevel=error`, then temporarily suppress console methods
  during the measured section.
- Roku: use the production build, whose transpiler log level is `off`.

## Available scenarios

| Scenario | Journey |
|---|---|
| `cv-horizontal-scroll-fixed` | Horizontal scroll to item 10 using fixed focus animation. |
| `cv-horizontal-scroll-floating` | Horizontal scroll to item 10 using floating focus animation. |
| `cv-horizontal-scroll-hybrid` | Horizontal scroll to item 10 using hybrid focus animation. |
| `cv-vertical-longpress-fixed` | Vertical long-press scroll through the sticky-row fixture using fixed animation. |
| `cv-vertical-longpress-floating` | Vertical long-press scroll through the sticky-row fixture using floating animation. |
| `cv-vertical-longpress-hybrid` | Vertical long-press scroll through the sticky-row fixture using hybrid animation. |
| `cv-vertical-longpress-focusable-headers-fixed` | Vertical long-press from a cell through focusable Grid, Horizontal, and List headers using fixed animation. |
| `cv-vertical-longpress-focusable-headers-floating` | Vertical long-press from a cell through focusable Grid, Horizontal, and List headers using floating animation. |
| `cv-vertical-longpress-focusable-headers-hybrid` | Vertical long-press from a cell through focusable Grid, Horizontal, and List headers using hybrid animation. |
| `cv-horizontal-scroll-mixed-listeners` | Horizontal scroll to item 10 through ordinary cells while a second realized row has one listening cell and complex header. |
| `cv-vertical-longpress-mixed-listeners` | Floating vertical long-press from a listening row through nine ordinary rows, including listener overlap and exit. |
| `cv-horizontal-disabled-recycling` | Two out-and-back horizontal journeys with callbacks disabled, requiring pooled cells to reappear bound to different items. |
| `cv-grid-mixed-recycling` | Two out-and-back journeys through a 400-item, five-column grid with interleaved ordinary, item-only, row-only and combined listeners. |
| `cv-vertical-mixed-recycling` | Two out-and-back vertical journeys through ordinary rows with an unrelated listener, including public data-source row replacement and verified row/cell reuse. |
| `app-config-styles` | Resolve a nested 18-value card through AppConfig and measure cached lookups separately. |

The vertical fixture includes a CustomView hero, sticky selector row, and
header-backed grid, horizontal, and list rows. Confirm the registered list at
any time with:

```bash
npm run perf:list
```

## Run on Web

From the `hosanna-ui` root, run:

```bash
npm run perf:web
```

This runs the nine default scrolling scenarios. The runner streams build and
launch progress and prints all comparison tables together at the end.

Run all three vertical long-press focus-animation scenarios with:

```bash
npm run perf:web:vertical
```

Run the same three strategies with every rendered supplementary header eligible
for focus. The journey starts on a cell, skips those intermediate header stops,
and is accepted only when it reaches the last row:

```bash
npm run perf:web -- --group=vertical-focusable-headers
```

Run all three horizontal focus-animation scenarios with:

```bash
npm run perf:web:horizontal
```

For a bounded comparison of sparse focus-percentage listeners, run these two
scenarios serially against a revision that already supports focus percentages:

```bash
npm run perf:web -- --scenario=cv-horizontal-scroll-mixed-listeners --baseline-ref=HEAD
npm run perf:web -- --scenario=cv-vertical-longpress-mixed-listeners --baseline-ref=HEAD
```

Both revisions receive the same fixture. Its one listening cell and complex
header use registered fragment callbacks that only increment counters. Each run
requires their actual realized, initialized presentation and at least two polls
of animation between ordinary endpoints while both listeners remain on-screen.
The vertical run additionally requires cell/header delivery through zero and
the listener row leaving the screen. The next run brings it back through normal
CollectionView lifecycle. Current rows retain hidden cells, so this is visibility
and re-entry coverage, not a claim that those cells were returned to the pool.
Per-run checks are saved as `scenarioEvidenceSamples`; failed checks make the
run invalid and include the observed evidence in its diagnostic.

For actual recycling, the `recycling` group adds repeated, in-measurement
journeys. The horizontal scenario uses visible-window changes. The vertical
scenario removes and replaces the listening row through the public data source
between outbound and return legs. It requires row reset, the same pooled row
object bound to a new logical row, cell rebinding, initialized listener values,
and listener overlap while ordinary rows animate. This includes update-driven
recycling, not just hiding and showing retained rows.
The evidence also requires callback delivery through zero and delivery after
each replacement. `rowReplacementDurationMs` times the synchronous replacement
block, including fixture/evidence work. That block runs outside `_tick`; use
this field and end-to-end elapsed time alongside tick work, not tick work alone.

Use a feature-free baseline for disabled-feature overhead and a feature-capable
baseline when validating real callbacks. The measurements in
[PR #1440](https://github.com/TantaWowa/hosanna-ui/pull/1440) describe its historical
source revisions. Rerun the selected scenarios for a refreshed candidate.
Unit work assertions and unchanged node counts do not establish zero execution cost.

For a new checkout, install the browser once:

```bash
npx playwright install --only-shell chromium
```

The benchmark uses Playwright's standalone Chromium headless shell by default,
so normal runs do not launch the foreground-capable desktop Chrome application
or take keyboard focus. Headed debugging needs the full browser installed once:

```bash
npx playwright install chromium
```

Then add `--headed` when a visible browser is useful for debugging:

```bash
npm run perf:web -- --scenario=cv-horizontal-scroll-fixed --headed
```

## Run on Roku

The listener counters use explicit assignments. Both targets use a 5-second
default timeout; the mixed-grid journey uses 20 seconds. Recycling fixture rows
include their known `index`, so this fixture does not validate omitted-index
insertion. Both revisions use the same benchmark host and the
`@tantawowa/hsc` version in [its package manifest](app/package.json).

Roku uses the same comparison workflow against two production builds on the
same Device Deck-reserved device. The device must be in developer mode, reachable by IP,
and the terminal must provide the Roku developer password:

```bash
ROKU_DEVPASSWORD='<developer-password>' npm run perf:roku -- --device=192.0.2.50
```

This runs the nine default scrolling scenarios.

### Time recursive style resolution

Reserve an Ultra through Device Deck. Wake it and confirm that
`query/device-info` reports `PowerOn` before comparing revisions. Use the leased
IP for the entire run and release the device afterward.

```bash
npm run perf:roku -- --scenario=app-config-styles --device="$ROKU_IP" --baseline-ref=origin/main
```

Use `--baseline-ref=04ffaa6` to reproduce the comparison before the resolver
optimization. Each of three launches per revision measures four batches after
two warmups for each series. Compare the 12-sample medians separately.

- The main timer calls `AppConfig.resolveNestedStyles` 350 times with the
  [simulator benchmark's](../roku-style-resolution/README.md) 18-value card.
- Uncached lookups call `AppConfig.get('card')` 350 times with `maxEntries: 0`.
- Cached lookups repeat the 350 calls after priming a one-entry cache.

The runner checks resolved styles and constraint errors across all launches
outside the timed loops. Find the raw samples and outputs in
`test-results/performance/app-config-styles-roku-{baseline,candidate}.json`.

### Run scrolling scenarios

The runner uses the toolchain's `--replace` mode for each isolated launch so a
stale Roku log-stream session cannot block or contaminate the next capture.

For the complete vertical long-press suite:

```bash
npm run perf:roku:vertical -- --device=192.0.2.50
```

For the complete horizontal suite:

```bash
npm run perf:roku:horizontal -- --device=192.0.2.50
```

If `ROKU_DEVPASSWORD` is not already exported, prefix it to the grouped commands
in the same way as the full-suite example.

## Select the comparison

Choose the baseline according to the question being investigated:

### Check uncommitted changes against the current commit

```bash
npm run perf:web -- --baseline-ref=HEAD
```

This compares committed `HEAD` with the current working tree. Use this while
experimenting before committing a change.

### Check the complete branch against local `main`

```bash
npm run perf:web
```

The default baseline is the local `main` ref. Update it first if the comparison
must represent the latest remote main, or select the remote ref explicitly.

### Check against remote main or an exact known revision

```bash
git fetch origin main
npm run perf:web -- --baseline-ref=origin/main
npm run perf:web -- --baseline-ref=c930e9a8cc1c76acf753c66d023cd263773f2ac7
```

An exact commit is the most reproducible choice. If experimental changes have
already been committed, `HEAD^` compares the working tree with the previous
commit:

```bash
npm run perf:web -- --baseline-ref=HEAD^
```

The same `--baseline-ref` option works with Roku and grouped commands.

## Run only the useful scope

The horizontal and vertical group commands produce independent reports for
`fixed`, `floating`, and `hybrid`. Select one scenario when investigating a
specific path:

```bash
npm run perf:web -- --scenario=cv-vertical-longpress-fixed
npm run perf:roku -- --device=192.0.2.50 --scenario=cv-vertical-longpress-fixed
npm run perf:web -- --scenario=cv-vertical-longpress-focusable-headers-fixed
```

A practical workflow is:

1. During implementation, run one affected Web scenario against `HEAD`.
2. Run its Web group when the change is stable.
3. Run the affected Roku scenario or group on the controlled device.
4. Before review, run all scenarios against the intended branch baseline.

This keeps iteration reasonably fast while preserving complete final coverage.

The runner accepts an IP address rather than an alias. Each revision is launched
three times, with launch order alternating between baseline and candidate to
reduce warm-cache/order bias. Roku collects ten valid runs per launch and Web
collects five. All samples for each revision are combined before calculating
medians. Both sides run on the same hardware during the same invocation. The
focusable-header scenarios reject any run that does not settle on the last row;
the deterministic CollectionView contract suite remains the authority for the
complete focus trajectory.

## Results and human review

Fresh JSON results are written to ignored files under
`test-results/performance/`:

```text
<scenario>-<platform>-baseline.json
<scenario>-<platform>-candidate.json
```

A later run of the same scenario and platform replaces those files. They are
local diagnostic artifacts, not committed baselines. The meaningful baseline
is the revision selected during the current invocation.

For manually captured Web or Roku payloads, add the exact revision as the
`revision` field and compare them directly:

```bash
npm run perf:compare -- baseline.json candidate.json
npm run perf:compare -- baseline.json candidate.json --sg-fields
```

The report shows raw samples, valid/discarded trajectory counts, medians, and
the percentage difference for every metric. Interactive terminal output colors
improvements and changes up to +2% green, +2–5% yellow, +5–10% orange, and
changes above +10% red. Set `NO_COLOR=1`
to disable colors. It deliberately makes no automatic pass/fail decision;
performance remains a human review.

Interpret the signals together:

- Start with elapsed time, total tick work, maximum tick work, and long tick
  gaps. Timing is machine-sensitive and can contain scheduling noise.
- Use operation counts to explain timing. For the same visible result, increases
  in fragment updates, direct field writes, node updates, or child mutations
  indicate additional framework work even when elapsed time is noisy.
- `ViewManager` dirty/layout/cleanup passes count ticks that entered those work
  queues; they do not count every property assignment.
- Animation tick counts can legitimately vary with elapsed time. A lower tick
  count is not automatically an improvement.
- A zero Roku SceneGraph counter can mean the operation occurred below the
  instrumented TypeScript layer. It is not proof that Roku performed no work.

Each measured run also reports CollectionView animation tick count, total and
maximum time spent in CollectionView `_tick`, and reported tick intervals over
16.7 ms and 33.3 ms. The interval counters are scheduling signals, not confirmed
dropped-frame counts. It also reports ViewManager and FocusManager tick count/time,
how often ViewManager enters dirty-state, invalidated-layout, and pending-cleanup
processing, logical
ViewFragment updates, SceneGraph `update`, and all child-tree mutation calls:
append, create, insert, remove, reparent, and replace (including indexed and
bulk variants). It also counts `CreateObject`, scoped and unscoped field observer
registration/removal, SceneGraph `callFunc`, commands dispatched to async tasks,
and entry into `AsyncManager.onCommandChange()` from the task command observer.
These are supporting signals: they help explain an elapsed-time
change by showing whether the candidate performed more framework work.

On Web, the report also counts direct SceneGraph field assignments separately
from `node.update(...)`. These assignments pass through Web's `@sgField`
setter. Native Roku field assignment is handled by the SceneGraph runtime below
that TypeScript setter, so direct-field totals are authoritative on Web only and
may remain zero on Roku. Use Web mutation counts to explain work changes and
Roku timing to judge their real device impact.

The object, observer, function-call, and async callback counters follow the same
boundary rule. Web executes through the instrumented framework wrappers and is
authoritative. Roku operations performed directly by SceneGraph or in an isolated
task module may remain zero. In particular, `Async task dispatches` counts the
main-thread assignment to `task.command`, while `Async command callbacks` counts
the first statement of `AsyncManager.onCommandChange()` where that instrumented
metrics context is shared.

The normal table stays compact with only the total direct-field-write count.
Pass `--sg-fields` to include a row for every observed direct field name,
including `visible` and `translation`:

```bash
npm run perf:web -- --scenario=cv-horizontal-scroll-fixed --sg-fields
```

There is no single `ViewFragment.update()` method in the current framework.
The `ViewFragment updates` metric therefore counts both fragment data-map
application and fragment view-status application, which are the two logical
fragment-update paths used by this scenario. SceneGraph operation counters are
authoritative on Web. Roku may report zero for operations implemented below the
instrumented virtual-node layer, so those values are supporting information and
must not be treated as proof that the device performed no node work.

All instrumentation is benchmark-scoped. The runner injects it only into the
isolated temporary baseline and candidate framework copies, enables it only for
the measured scroll, and discards the copies afterwards. The framework working
tree and production source contain no benchmark instrumentation.

## CI coverage

The main CI workflow selects Web performance work in parallel with the framework build. Comparisons do not apply an automatic performance threshold:

- Changes to shared/Web runtime or benchmark inputs run
  `cv-vertical-longpress-fixed` as the minimum check because it
  exercises multiple row types, sticky behavior, a CustomView hero,
  supplementary headers, and vertical recycling in one journey.
- Changes matching the `prScopeRules` entry in `hst.json` require a reviewer to acknowledge the PR benchmark. Nightly runs the full Web suite. This includes CollectionView, BaseView, ViewFragment, the
  benchmark host, and the measured manager/decorator/virtual SceneGraph paths.
- When no project rule matches, unrelated documentation, unit tests, rig-only
  changes, and isolated native changes skip the comparison and browser setup.
  `scripts/framework-regression-plan.mjs --web-performance` selects this fallback;
  HST remains responsible for matching configured review rules.
- The pull request base SHA is used as the baseline, so the comparison measures
  the proposed framework source against the exact base of the PR.
- CI fails when the benchmark cannot build, launch, or produce valid samples.
  Performance differences still require human review.
- The check is named `Web performance`, publishes its selection and comparison
  reports to the workflow summary, and emits a warning when PR results
  need review.
- When project rules require review, CI adds the
  `performance-review-required` label, creates or updates one PR comment linking
  reviewers to the workflow summary, and publishes a pending commit
  status named `Performance results reviewed`. Any human reviewer who was
  selected on the PR can acknowledge the measurements by approving the current
  revision after the performance run completes. That approval changes the
  status to successful. A trusted `workflow_run` cleanup, executing from the
  default branch, verifies that status for the current PR head before removing
  the label. Approvals from unselected reviewers, earlier revisions, or before
  the measurements completed do not satisfy the gate. Repository administrators
  must configure this status as a required check to enforce acknowledgment
  before merge.
- PRs that do not match a review rule publish the same status as successful
  with `Full performance review is not required for these changes`, so making
  the status globally required does not block the minimum or skipped path.
  An earlier performance review comment and label are cleared for the new revision so
  subsequent review events cannot restore an obsolete acknowledgment requirement.
- Reviewer approvals are handled by the separate
  `Performance review acknowledgment` workflow, keeping review events from
  adding skipped build and benchmark checks to the PR.
- Label removal is handled separately by `Performance review label cleanup` so
  it receives a trusted write token without giving the review-triggered workflow
  issue-write permission. GitHub activates this cleanup only after its workflow
  file exists on the default branch.
- Baseline and candidate JSON files are uploaded as CI artifacts for 30 days.

Roku remains a controlled-device workflow and is not part of general CI.

File-change activation is project configuration, not framework-specific CI
code. Rules live under `prScopeRules` in `hst.json` and are evaluated by
`hst ci:project-actions`. The command prints the changed files, matched rules,
and selected actions. CI runs either the minimum scenario or the matched project action, so the benchmark is not run twice for one revision comparison.

To inspect the selection locally without running it:

```bash
npx hst ci:project-actions --base=origin/main --head=HEAD
```

## Add another scenario

Add a screen under `app/app-src/performance/scenarios`, add its deterministic
row/cell configuration to `app/assets/meta/app.config.json`, register its
factory in `PerformanceApp.ts`, and add its ID and description to
`PERFORMANCE_SCENARIO_DEFINITIONS`.

Prefer parameterized scenarios when the screen and journey are identical and
only one CollectionView setting changes, as with the horizontal and vertical
focus-animation modes.

## Mixed-grid registration review

Run `npm run perf:web -- --scenario=cv-grid-mixed-recycling --baseline-ref=HEAD`
to compare the reviewed revision with local fixes. Use the equivalent `perf:roku`
command with `--device=<IP>` for Express. This opt-in scenario requires a
feature-capable baseline. Use a default scenario separately for a feature-free
baseline comparison.

Each sample's `scenarioEvidenceSamples` records registration attempts, newly
allocated registration records, actual removals, item/row callbacks, visible
range changes and pooled rebinding. Counters are inserted into isolated benchmark
copies of both revisions. They are absent from shipped framework code. Elapsed
and tick timing includes their measurement overhead; operation counts establish
work volume independently of timer resolution.

### Timing protocol and polling tails

`cv-tick-v2` measures CollectionView work using native microseconds, reported in milliseconds. The browser uses its existing elapsed-time implementation. Do not compare v2 artifacts with historical unversioned artifacts: the comparator and launch combiner reject mixed timing protocols. Rerun both revisions with the same instrumentation.

Total tick count includes every measured tick until the scenario's completion poll runs. A poll can capture an extra almost-idle tick after movement finishes. Dividing total work by that count can therefore change the per-tick average even when animation work is unchanged. V2 also records active/idle tick counts and durations. An active tick has `isAnimating` true at entry or exit, including a final tick that settles movement. This is a classification of ticks, not a promise that idle ticks do no work. The two partitions sum to the original totals. Normalize active duration by its own active count when comparing active work per tick, and keep total work as a separate metric.

Clock resolution is not a confidence interval. Use independent matched launch pairs for uncertainty estimates, preserve warm-up exclusion and run order, and do not treat samples within one launch as independent launches. An interval containing zero does not establish equivalence to a chosen overhead limit.
