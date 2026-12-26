---
id: tools-compiler-testing
title: Compiler test coverage
description: Inspect the results of 3,732 passing regression tests and 9,646 compiler invocations across 8,142 projects. Reproduce an execution test and an edit sequence.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# Compiler test coverage

**3,732 tests passed in 5 minutes 2 seconds.** The December 26, 2026
regression workflow also recorded **53 skipped and 0 failed**. A separate
comparison compiled **8,142 projects** against reviewed expectations.
All **9,646 compiler invocations** matched. The engine reported **zero
runtime check failures**.

These are two different measurements. The first counts Vitest examples,
including focused checks of individual compiler decisions. The second
counts projects passed through the built command-line compiler. A single
project can require several invocations. Keep those counts separate.

| December 26 run | Scope | Result |
| --- | --- | --- |
| Full regression at 17:45 UTC | Three CI shards, 320 passing test files and 5 skipped files | 3,732 passed, 53 skipped, 0 failed |
| Project comparison | 7,712 local projects and 430 adapted upstream cases | 0 differences from reviewed expectations |
| Execution within the comparison | 4,902 answer checks and 78 initialization-only runs | 4,980 successful executions |
| Rejection within the comparison | Invalid or unsupported projects | 4,666 expected failures with no generated files |
| Incremental checks within the comparison | 256 edit and recovery sequences | 752 results matched clean builds |

[Explore the CI timelines](./tools-compiler-test-speed.md) to see how the
tests run so quickly. The [test guide on GitHub](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/testing.md)
links to the test files, workflow and comparison tools. These figures
describe behavior exercised on a specific source snapshot. The workflow
disables line and branch coverage collection. Skipped cases supply no
evidence about the behaviors they describe.

## What can go wrong in a successful build?

A script can parse, load and return a plausible wrong answer. A correct
answer can also hide a diagnostic on the wrong token or an inaccurate
source map. Tests check these outcomes separately.

<DiagramZoom>

![The process can report a warning at the wrong location, a file can have a misleading map, and a runnable script can return the wrong answer.](/img/diagrams/compiler-checks.svg "diagram:compiler-checks")

</DiagramZoom>

| Risk | Example input or change | What a test checks |
| --- | --- | --- |
| Numeric overflow | `(0xffffffff >>> 0) + 1` | Generated BrightScript must return `4294967296`. Integer boundary tests compare with values calculated in JavaScript. |
| Incorrect binding | A nested function reuses the parameter name `key` and writes to an outer `total`. | The binder must associate the parameter reads and captured write with the right declarations. Execution can then check the final total. |
| Lost side effect | A fallback increments a counter. | Check both the selected value and whether the counter changed, as in the [lazy fallback lab](./tools-compiler-output.md#check-that-a-fallback-stays-lazy). |
| Misplaced diagnostic | `const a = ;` | TS1109 must point to the semicolon. Diagnostic tests also cover malformed source and different line endings. |
| Incorrect map | A string contains an emoji before another expression. | The writer must preserve generated text and UTF-16 positions. Tests compare mappings with the `source-map` library. |
| Stale output | Edit a working body, break its type, then repair it. | Compare paths, bytes, diagnostic records and execution against builds with empty caches. |
| Invalid test isolation | Two tests use the same file names but different declarations. | The second test must observe its own inputs, including a dependency that disappears and returns. |

## Run the example

The simplest way to see the test layers working together is a one-file
version of the [unsigned shift](./tools-compiler-internals.md).

```typescript
export function probe(n: number) {
  return n >>> 1;
}
```

Start in a [compiler checkout built from source](./tools-compiler-internals.md#find-the-matching-source).
Use the local version of Vitest. Select the file as well as the test name.

```bash
TZ=UTC NODE_OPTIONS=--max-old-space-size=16000 npx --no-install vitest --run \
  src/tests/sanity/differential.test.ts \
  --minWorkers=1 --maxWorkers=2 --silent --reporter=verbose \
  -t 'executes a warning-only build'
```

Look for **one passing test** with that name. Here is what it verifies.

1. The CLI exits successfully. Its structured diagnostic identifies HS-1119
   in `main.ts`, and the printed output identifies it as a warning.
2. `components/probe.xml` loads `pkg:/source/source-0.brs`. The bundle
   contains `hs_unsigned_right_shift`.
3. The source map embeds the original TypeScript text. The [two-file
   lab](./tools-compiler-output.md#decode-the-source-map) goes further
   and decodes individual positions.
4. The engine prints `RESULT:[3]` and reports a normal exit. This version
   shifts seven directly. The two-file lab adds one in its caller, so
   that lab expects four.

If the exact example passes, run nearby tests before changing shared code.
[Choose a local check](./tools-compiler-test-speed.md#choose-a-useful-local-check)
for the scope of your change. A filtered run with no executed tests
cannot confirm a fix.

## Where the 8,142 projects come from

The comparison suite combines small hand-selected cases, generated
expressions, edit sequences and inputs drawn from other language projects.
The five local selections below partition the 7,712 local cases.

| Local selection | Projects | Why include it |
| --- | ---: | --- |
| `legacy` | 2,672 | Original inputs, including diagnostic settings, deterministic expressions and 16 recovery sequences. |
| `focused` | 684 | Additional parser, control-flow, module, closure and related edge cases. |
| `generated` | 4,096 | 2,048 valid expressions and 2,048 invalid ones. The generator calculates reference answers for arithmetic as it constructs the input. |
| `edits` | 240 | Extended sequences with a successful edit before a failure and repair. |
| `regressions` | 20 | Reduced cases covering parameter binding patterns, interfaces, a malformed decorator and an unterminated string. |

Another way to explore the same local projects is by group. For example,
there are 448 closure cases, 240 module cases, 192 map cases and 192
Unicode cases. These are subsets of the table. List a group to find
a useful reproducer.

```bash
node scripts/differential/run.mjs --list --group closures | wc -l
node scripts/differential/run.mjs --show --case bindings-object-alias
```

### Adapted upstream cases

The upstream manifest selects **414 files** at pinned revisions. The
adapters produce **430 cases** because a file can contain several
expressions. The adapter verifies the selected inputs and uses Hosanna's
project settings. These cases exercise specific language behavior. They
do not establish conformance with the complete upstream suites.

| Source | Cases | Selected behavior |
| --- | ---: | --- |
| TypeScript | 160 | 96 parse failures and 64 declaration cases |
| Babel | 120 | 56 parse failures and 64 declaration cases |
| SWC | 30 | 24 private-member fixtures and 6 field or spread probes |
| Test262 | 120 | 96 parse failures and 24 scalar expressions extracted from 8 files |

A parse-negative input should stop at the compiler. For the selected
Test262 expressions the adapter reads the expected literal and the engine
runs the translated probe. This distinguishes diagnostics, initialization
and actual answer checks in the totals.

## How a comparison earns a pass

The runner can put two built compilers through the same project or check
one candidate against saved, reviewed results. The latter mode is called
`--golden`. For the recorded comparison it used the same compiler source
as the regression run.

- **Process and diagnostics.** Compare exit status, ordered diagnostic
  codes, severity, messages, filenames, ranges and output streams.
  An incomplete diagnostic stream matters even if the exit status agrees.
- **Files.** Compare relative paths and content digests for scripts, maps,
  XML and copied assets. Renames matter. Build-specific cache data is
  recorded separately. A rejected synthetic build must leave no generated
  output.
- **Execution.** Check the engine trace, normal termination and the
  expected answer where one exists. Matching a saved file digest cannot
  excuse a runtime failure. The 78 initialization checks exercise loading
  or the absence of executable code without asserting a computed answer.
- **Intentional changes.** The comparison tools keep a baseline and
  individually reviewed replacement results with reasons. The runner
  does not rewrite expectations. Inspect raw differences between versions
  as well as differences from the accepted result.

This is why 4,666 compiler rejections can contribute to a successful
comparison. Accepting one of those inputs, reporting the wrong error or
leaving a stale executable behind can all be regressions.

## Compare builds after an edit

Try a project that succeeds, changes, fails and recovers. Save its report
outside the checkout. The first command only lists local cases.

```bash
node scripts/differential/run.mjs --list | wc -l
report="$(mktemp -d)/comparison"
node scripts/differential/run.mjs --golden --candidate . \
  --case recovery-edit-annotation-direct-bundle --report "$report"
node -e 'const r = require(process.argv[1]); console.log(r.work, r.changed, r.runtimeFailures)' "$report/summary.json"
```

Each successful build calls `probe(7)`.

| Step | Function body | Required outcome |
| --- | --- | --- |
| Initial build | `return n + 2;` | Return `9`. |
| Edit | `const next = n + 4; return next;` | Return `11` and reuse two unchanged modules. |
| Type error | `const v: string = n; return v;` | Report TS2322 and emit no files. |
| Repair | `const v: number = n; return v;` | Return `7`. |

<DiagramZoom>

![The initial build gives 9. The next three warm builds are paired with independent clean builds for the edit, failure and repair.](/img/diagrams/compiler-repair.svg "diagram:compiler-repair")

</DiagramZoom>

A correct warm build should agree with a clean one at **each step**.
The failure matters even though the next edit fixes it. Check for **one
fresh case, seven builds, five engine runs** and empty `changed` and
`runtimeFailures` lists.

Across the suite, 16 original sequences have two comparisons each.
Another 240 have three each. That gives `16 × 2 + 240 × 3 = 752` pairs.
Each project already has its initial build. Adding the 752 warm steps and
752 clean controls gives `8,142 + 752 + 752 = 9,646` invocations.

## Repeat the project comparison

To run the full comparison against saved expectations, start at the
compiler root after `npm ci`. Fetching the pinned upstream fixtures needs
network access, `curl` and `tar`. The runner uses a new directory for
its report. Adjust the worker count for the machine.

```bash
work="$(mktemp -d)"
node scripts/differential/fetch-upstream.mjs "$work/fixtures"
node scripts/differential/run.mjs --golden --candidate . \
  --suite full --upstream "$work/fixtures" --jobs 6 --report "$work/report"
```

Read `summary.json` alongside `manifest.json`. Check the revision, seeds,
selection and fresh work counts. Exit code `0` means the selected checks
passed. Code `1` means a difference, broken invariant or runtime failure.
Code `2` means the run was incomplete. Keep local reports private because
they include paths and compiler output. The [contributor guide](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/testing.md)
links to the comparison instructions, including how to reduce a failing
case and compare two builds directly.

## What still needs a Roku

Host execution can catch a wrong return value without a TV. It cannot
establish frame timing, remote input, playback, memory pressure or the
behavior of a particular firmware version. Use [application regression
tests](./testing/regression-testing/overview.md) for user journeys and
[run on Roku](./workflow-running-on-device.md) to verify device behavior.
