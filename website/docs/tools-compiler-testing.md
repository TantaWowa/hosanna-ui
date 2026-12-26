---
id: tools-compiler-testing
title: Compiler test coverage
description: See what Hosanna tests in generated BrightScript, diagnostics, source maps and incremental builds, and reproduce two checks locally.
---

# Compiler test coverage

A compiler can produce valid BrightScript that returns the wrong value.
Hosanna tests run generated code in `brs-engine` and check its results.
Other tests check what the compiler rejects, where it reports errors and
whether rebuilding after an edit gives the same output as a clean build.

## What the regression suite checks

| Question | Example assertion |
| --- | --- |
| Does the program return the right value? | The generated code for `(0xffffffff >>> 0) + 1` returns `4294967296` without wrapping to zero. |
| Do closures capture the right variable? | A nested function uses its own `key` parameter and updates the outer `total` variable. |
| Does the error point to the right code? | For `const a = ;`, diagnostic TS1109 points to the semicolon. |
| Can the debugger find the source? | Generated text and UTF-16 positions match a reference source map, including strings with emoji. |
| Can a rebuild safely reuse a module? | After an edit, the bundle, maps, XML, runtime files and diagnostics match a clean build. |

## Results from December 26, 2026

The compiler's continuous integration (CI) run recorded **3,732 tests
passed, 53 skipped and 0 failed**. The `Full regression` check requires
all three Vitest batches to pass on a ready pull request to `main`.
This workflow does not measure line or branch coverage.

A separate run compared **8,142 projects** against reviewed expectations
for the same compiler source. Some projects build several times to test
edits and error recovery. All 9,646 builds matched their expected outcomes.

| What the comparison checked | Result |
| --- | --- |
| Generated BrightScript | 4,902 runs checked answers and 78 checked initialization only. All runtime checks passed. |
| Invalid inputs | 4,666 builds rejected the input as expected and left no generated files. |
| Incremental builds | All 752 comparisons across 256 edit and recovery sequences matched clean builds. |

The [test guide on GitHub](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/testing.md)
links to the test files, the batch results and instructions for repeating
the comparison.

## Run the example

Start in a [compiler checkout built from source](./tools-compiler-internals.md#find-the-matching-source).
This command selects the [unsigned shift example](./tools-compiler-internals.md)
by file and test name.

```bash
TZ=UTC NODE_OPTIONS=--max-old-space-size=16000 npx --no-install vitest --run \
  src/tests/sanity/differential.test.ts \
  --minWorkers=1 --maxWorkers=2 --silent --reporter=verbose \
  -t 'executes a warning-only build'
```

Look for **one passing test**. It checks that the compiler exits successfully
with warning HS-1119, that the XML loads the bundle, that the bundle calls the
helper and that the map contains the TypeScript source. It then checks the
engine's output for `RESULT:[3]` and a normal exit. For a broader local check,
run `npm run test:sanity`.

## Compare builds after an edit

The comparison tool can run two compiler versions on the same project or
compare one version with saved expectations. It checks file paths and
contents, diagnostics in order, exit status and runtime results.

The 8,142 projects included 7,712 local cases and 430 adapted from
TypeScript, Babel, SWC and Test262. Hosanna runs those selected inputs
under its own compiler settings.

Try one repair sequence. Count the available inputs without compiling them,
then run one case and save its report outside the checkout.

```bash
node scripts/differential/run.mjs --list | wc -l
report="$(mktemp -d)/comparison"
node scripts/differential/run.mjs --golden --candidate . \
  --case recovery-edit-annotation-direct-bundle --report "$report"
```

Each step calls `probe(7)` if the build succeeds.

| Step | Function body | Expected outcome |
| --- | --- | --- |
| Initial build | `return n + 2;` | Returns `9`. |
| Edit | `const next = n + 4; return next;` | Returns `11` and reuses two unchanged modules. |
| Type error | `const v: string = n; return v;` | Reports TS2322 and emits no files. |
| Repair | `const v: number = n; return v;` | Returns `7`. |

The tool repeats the last three builds with empty caches. Check
`summary.json` in the report directory for seven builds and empty
`changed` and `runtimeFailures` lists.

## What still needs a Roku

The engine can check a return value without a TV. It cannot establish how a
particular Roku model handles rendering, remote input, playback or memory
pressure. Use [application regression tests](./testing/regression-testing/overview.md)
for user journeys and [run on Roku](./workflow-running-on-device.md) to
verify device behavior.
