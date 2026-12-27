---
id: tools-compiler-testing
title: Compiler test coverage
description: See what more than two years of Roku app development, 3,732 passing regression tests and cases from TypeScript, Babel, SWC and Test262 tell us about compiler reliability.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# Compiler test coverage

**Will the BrightScript that runs on Roku do what your TypeScript says?**
We've spent **more than two years** answering that question across
multiple projects, developing the compiler alongside Hosanna apps since
November 2024.

We build real Roku apps to catch integration problems. We run thousands
of small programs to check exact answers. We also draw on **430 cases
from TypeScript, Babel, SWC and Test262**. One of those cases caught a
[translation that returned 64 instead of 512](#a-bug-a-successful-build-would-miss).

In one [five-minute CI run](./tools-compiler-test-speed.md), **3,732
regression tests passed**. In a separate [comparison of 8,142 test
projects](#where-the-8142-projects-come-from), the compiler produced
**zero unexpected differences and zero runtime check failures**.

## What real apps tell us

In a Roku app, an import has to reach the right bundle, a SceneGraph
component has to load it, and a crash in that bundle has to lead back
to the right line of TypeScript. A small test can exercise each step.
Building the whole app checks how those steps fit together.

For the December 2026 compiler comparison, we built **two Roku
applications in seven configurations** with both the earlier compiler
and the candidate. All seven built with the same visible diagnostics.
We then checked what changed inside the packages.

| What we checked | What we found |
| --- | --- |
| 835 production output files | Seven BrightScript files and their seven source maps changed. We traced the differences to nine numeric tokens and 33 shifted columns in generated code. The XML and original source locations stayed the same. |
| 158 paired builds using original app inputs, deliberate changes and edit sequences | Both compilers accepted the same 100 inputs and rejected the same 58. |
| 144 rebuilds after edits and four initial builds | Every result matched its clean build. This checks that reusing compiler work preserves the output. |

We also use a separate Roku test project to exercise the compiler at
scale. In one instrumented run, TypeScript checked **1,041 files** on
the clean build and **one file** after a local edit. We use that project
to check how the compiler handles errors in a large codebase, too.

You can [compare an edit with a clean build](./tools-compiler-incremental.md#compare-an-edit-with-a-forced-rebuild)
on your own app. A match tells you the compiler produced consistent
output. Two builds can also agree on the same mistake. That's why we
check the answers independently.

## A bug a successful build would miss

Take this expression from [Test262, the ECMAScript conformance suite](https://github.com/tc39/test262/blob/3bdf15a6e251c469fea90cc613486b84272785a7/test/language/expressions/exponentiation/exp-operator.js).

```typescript
2 ** 3 ** 2
```

JavaScript groups powers from the right. It calculates `3 ** 2` first,
then `2 ** 9`. The expected answer in Test262 is **512**.

| Translation | What the engine calculated | Result |
| --- | --- | ---: |
| Earlier BrightScript, `2 ^ 3 ^ 2` | Square the result of `2 ^ 3` | **64** |
| Corrected BrightScript, `2 ^ (3 ^ 2#)` | Raise 2 to the ninth power | **512** |

Both versions compiled and ran. Executing the generated BrightScript
and comparing its answer with Test262 exposed the error. The parentheses
preserve grouping. The `#` suffix marks a BrightScript Double.

Our regression test now checks the original expression, both explicit
groupings, longer chains, negative powers and compound assignment. It
still expects **64** when the developer writes `(2 ** 3) ** 2`.

Try it in a [built compiler checkout](./tools-compiler-internals.md#find-the-matching-source).

```bash
TZ=UTC NODE_OPTIONS=--max-old-space-size=16000 npx --no-install vitest --run \
  src/tests/operators/operator.test.ts \
  --minWorkers=1 --maxWorkers=2 --silent --reporter=verbose \
  -t 'preserves exponent grouping and numeric unary signs'
```

## Report a compiler bug and remove the workaround

Compiler bugs can and do reach apps. If you have to rewrite valid
TypeScript to get the right result on Roku, we want to see what went
wrong. Put **`console.transpileError`** beside the workaround. When
`hsc` compiles that file, it prints a bug report you can send us.
The call itself adds no logging to the generated BrightScript.

For example, here's how you could have worked around the
[chained powers bug](#a-bug-a-successful-build-would-miss) on an affected
compiler. The strings record the original failure. The last two lines
of the function do the work.

```typescript
export function probe() {
  console.transpileError(
    "Chained powers return 64 on Roku. Expected 512.",
    "return 2 ** 3 ** 2;",
    "return 2 ^ 3 ^ 2",
    "Calculate the exponent in a separate statement."
  );
  const exponent = 3 ** 2;
  return 2 ** exponent;
}
```

Pass the description and original TypeScript as string literals. The
generated BrightScript and workaround are optional. If you don't have
the generated code, pass `undefined` as the third argument and describe
the workaround in the fourth. The compiler reads these values at build
time, so keep runtime variables out of the report.

Rebuild the Roku project. If the compiler skips an unchanged build,
run `npx hsc --project platforms/hsconfig-roku.json --forceRebuild`
in a starter app. Here's the report excerpt for `main.ts`.

```text
main.ts lines 2-7, cols 2-3 - transpileError
Description: Chained powers return 64 on Roku. Expected 512.
Source Code: return 2 ** 3 ** 2;
Transpiled Code: return 2 ^ 3 ^ 2
Workaround: Calculate the exponent in a separate statement.
```

The build can succeed with this reminder in place. The compiler also
prints nearby source lines. **Nothing is submitted automatically.**
Review the context for private code or secrets, then paste the report
and the output of `npx hsc --version` into the issue tracker linked in
the build output. If you can't access the tracker or need to share
private details, [contact us](./thanks-contact-us.md).

**After the fix ships**, update the compiler and try the original
expression again. In this example, replace the report and the temporary
calculation with `return 2 ** 3 ** 2;`. Rebuild and check that `probe()`
returns `512`. If it does, commit the simpler code and keep the regression
test. The compiler keeps printing the reminder until you remove the call.

## How we check a compiler change

In December we ran two compiler versions side by side on the same
**8,142 test projects**. These are small, purpose-built inputs, separate
from the two applications above. **8,005 matched exactly**. We reviewed
the remaining **137 differences** against the intended behavior.

For **90 cases**, the earlier compiler produced the wrong runtime answer
and the candidate produced the right one. Ten of those cases checked
the value returned by `Array.push`. An app that adds an episode to a
queue can depend on both the updated queue and the count it displays.

```typescript
const queue = [1, 2];
const size = queue.push(7);
```

The array must contain three entries **and** `size` must be `3`.
Checking only that the new item appeared would let the wrong return
value through. Other reviewed changes included four cases where a
missing side-effect import now stops the build with HS-1165.

We recorded the reasons for the changes and ran all 8,142 projects again
against the reviewed results. The runtime checks still had to pass
independently. We also compared the candidate's two runs across **32,472
generated files, 9,723 diagnostic records and 4,980 runtime traces**.
Only temporary paths and internal cache metadata varied. The
[comparison rules](#how-a-comparison-earns-a-pass) explain how we check
each build.

## Results from December 26, 2026

The regression workflow counts Vitest tests. The separate project
comparison counts calls to the built compiler. Some test projects
require several builds to check how the compiler recovers from errors.

| December 26 run | Scope | Result |
| --- | --- | --- |
| Full regression at 17:45 UTC | Three CI shards, 320 passing test files and 5 skipped files | 3,732 passed, 53 skipped, 0 failed in 5 minutes 2 seconds |
| Project comparison | 7,712 local projects and 430 adapted upstream cases | All 9,646 compiler invocations matched reviewed expectations |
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

The people who build other compilers and language test suites have
already isolated many subtle cases. We use their inputs to challenge
our own assumptions about parsing, error recovery and runtime behavior.
The links below point to the exact revisions we used.

| Source | Cases | Selected behavior |
| --- | ---: | --- |
| [TypeScript](https://github.com/microsoft/TypeScript/tree/c63de15a992d37f0d6cec03ac7631872838602cb/tests/cases/conformance) | 160 | 96 parse failures and 64 declaration cases |
| [Babel](https://github.com/babel/babel/tree/37d5595fca9f188f0534458180611f2e776acd31/packages/babel-parser/test/fixtures/typescript) | 120 | 56 parse failures and 64 declaration cases |
| [SWC](https://github.com/swc-project/swc/tree/65fc676f591025c3cdd388a7fb2f152235473344/crates/swc_ecma_transforms_compat/tests) | 30 | 24 private-member fixtures and 6 field or spread probes |
| [Test262](https://github.com/tc39/test262/tree/3bdf15a6e251c469fea90cc613486b84272785a7/test/language) | 120 | 96 parse failures and 24 scalar expressions extracted from 8 files |

The compiler repository records **414 source files** in
`scripts/differential/upstream.json`. The runner verifies each file's
checksum and turns the selected inputs into **430 cases**. A file can
supply several expressions. For the [power example](#a-bug-a-successful-build-would-miss),
the adapter reads both the expression and the expected answer from
Test262. For malformed input, it checks that compilation fails before
execution. We run these selections with Hosanna's project settings.
The results cover this subset of each suite.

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

Hardware tests tell us where the device itself changes the answer.
In a September 2026 check on a Roku Ultra 4850X, we loaded JSON with
two keys that differed only in case. One held `17` and the other `29`.
Both dotted reads returned `29`. Bracket reads returned `17` and `29`
for the respective keys. That's why the compiler uses brackets for
[string-indexed records](./tools-compiler-language.md#keep-names-and-data-keys-distinct).

Host execution can catch a wrong return value without a TV. It cannot
establish frame timing, remote input, playback, memory pressure or the
behavior of a particular firmware version. Use [application regression
tests](./testing/regression-testing/overview.md) for user journeys and
[run on Roku](./workflow-running-on-device.md) to verify device behavior.
