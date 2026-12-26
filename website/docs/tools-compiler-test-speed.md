---
id: tools-compiler-test-speed
title: How the tests stay fast
description: Compare two measured CI timelines and see how virtual projects, in-process BrightScript execution and parallel workers keep compiler feedback fast.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

import CompilerTimeline from '@site/src/components/shared/CompilerTimeline';

# How the tests stay fast

**3,732 tests passed in 5 minutes 2 seconds** on December 26, 2026.
That is elapsed time for the full regression workflow, including setup
and its final check. The compiler team gets that feedback by running
independent batches concurrently, keeping ordinary test inputs small and
executing generated BrightScript inside the test worker.

A separate check took **15 minutes 50 seconds** to compare 8,142 projects.
It deliberately pays for fresh CLI processes to catch problems that only
show up in real builds. [See the results of both suites](./tools-compiler-testing.md).

## Explore two CI runs

Choose a start time to compare two runs on the same day. Both have the
same six-minute scale and passed the same number of tests. Each row shows
a job's start and end relative to the workflow start, with the regression
test step highlighted inside it.

<CompilerTimeline />

The longest job determined when the final check could begin. In the
17:45 UTC run, shard 2 finished before shard 1 started. Shard 3 began
almost immediately, but its test step started at 2:06. A sum of test
durations would miss both scheduling delays and overlap.

| Batch | Passed | Skipped | Vitest at 17:45 UTC | Vitest at 02:41 UTC |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1,212 | 29 | 28.55 s | 38.49 s |
| 2 | 1,324 | 11 | 31.05 s | 42.19 s |
| 3 | 1,196 | 13 | 156.46 s | 248.34 s |
| **Whole workflow** | **3,732** | **53** | **5 min 02 s** | **5 min 58 s** |

The chart uses GitHub Actions job and step timestamps to the nearest
second. Vitest reports its own duration inside the test command, so the
table's batch times are a little shorter. The workflow totals include
checkout, dependency setup, runner scheduling and the final check. These
two runs show the range observed here. They cannot predict how long a
different machine or a future change will take.

## Run independent files in parallel

The regression workflow assigns Vitest shards `1/3`, `2/3` and `3/3`
to three jobs on self-hosted Mac Studio runners. Each job permits one to
eight Vitest workers. Available runners determine how much overlap the
workflow actually gets. The final **Full regression** job requires all
three shards to succeed.

A test count alone gives a poor estimate of cost. Shard 3 ran fewer
passing tests than shard 2 and spent substantially longer in Vitest.
A test that checks a binding in memory can be much cheaper than one that
starts a compiler, reads files and exercises multiple rebuilds. To
investigate a slowdown, first separate time waiting for a runner, job
setup and the test step. Then compare the slow files inside that step.

## Take a short path for a language test

Suppose a change to an operator might return the wrong answer. A test can
supply just the TypeScript expression, the support files and the expected
answer. The compiler still has to check and translate the code. The
runner can skip a whole app build, package upload, channel launch and
remote-control sequence.

<DiagramZoom>

![A Vitest scenario passes virtual files through the compiler, stages the generated scripts and runs a BrightScript payload in the same worker.](/img/diagrams/compiler-virtual-test.svg "diagram:compiler-virtual-test")

</DiagramZoom>

1. **Make a virtual project.** `src/test-utils/test-utils.ts` constructs
   `HsTestFile` inputs. `ProgramBuilder.runTestFiles` gives the compiler
   an in-memory view of the project. A test can exercise imports and
   declarations without creating a directory tree for each input.
2. **Run the compiler.** The program checks types, lowers the source and
   emits BrightScript. A diagnostic test can stop after checking the
   expected error and range. An execution test keeps the generated code.
3. **Stage the runtime.** The utility reuses the core bridge text and
   constructs fresh test file objects. `src/test-utils/brs-runner.ts`
   prepares a payload in a separate temporary location. A virtual source
   project can still use real files for execution.
4. **Execute inside the worker.** The runner loads the Node bundle from
   `brs-engine` on demand and calls `executeFile` in the process. It
   observes engine messages, errors and the exit reason. This avoids
   starting a separate interpreter process for each ordinary scenario.

The engine version is pinned. A change in engine behavior can look like a
compiler regression. For example, a JSON parser that rejects a primitive
number can break a round trip in a runtime helper. The compiler repository's
`brs-engine.md` explains the pin and the cases to check before an upgrade.

## Reuse library work without leaking a test

Reparsing standard TypeScript declarations for every tiny input repeats
work. Reusing the test's own declarations can hide broken code. The
in-memory compiler host treats those two kinds of source differently.

<DiagramZoom>

![For compatible settings, the next test can reuse standard library syntax trees. A fixture with the same name but a missing dependency must be parsed and resolved again.](/img/diagrams/compiler-test-reuse.svg "diagram:compiler-test-reuse")

</DiagramZoom>

In `src/typescript/im-memory-compiler-host.ts` the host keys the previous
program by the root directory and compiler options. For a matching key,
it can pass the previous program to TypeScript and reuse parsed standard
library files when the compiler permits it. It keeps one previous build.
The virtual files supplied by the current test are parsed again, including
fixture declarations. The compiler also clears cached type information
that could otherwise outlive its checker.

Consider three compilations using the same file names.

| Compilation | Input change | Required observation |
| --- | --- | --- |
| A | `main.ts` imports a value from an existing module. | The import resolves and its type comes from this module. |
| B | The module disappears. The importing file keeps its name. | The checker reports the missing dependency. |
| C | The module returns with different contents. | The checker resolves the new declaration and type. |

A stale successful lookup would mask the error in B. A stale missing-file
lookup would break C. The isolation tests also change compiler options,
replace ambient declarations and check library nodes for old type results.
Run all five scenarios together from a [built compiler checkout](./tools-compiler-internals.md#find-the-matching-source).

```bash
TZ=UTC NODE_OPTIONS=--max-old-space-size=16000 npx --no-install vitest --run \
  src/tests/sanity/virtual-program.test.ts \
  --minWorkers=1 --maxWorkers=2 --silent --reporter=verbose
```

## Pay for fresh processes where they matter

The separate project comparison checks the built CLI, diagnostics on
standard output and error, persistent caches, file paths and engine traces.
A virtual program cannot fully exercise those interfaces. The comparison
starts a new CLI process for each invocation and an engine process for each
successful build. It can schedule independent projects across workers
while keeping every edit and repair in a project in order.

The measured six-worker run used **9,646 CLI invocations and 4,980 engine
runs in 950.43 seconds**. Across all workers that is about **8.6 projects
per second**. This is aggregate throughput for the recorded workload.
A single project can require seven builds. A rejected input requires no
engine process.

An interrupted comparison can resume verified, complete cases. The runner
records the inputs and checksums and restarts unfinished cases from the
beginning. A recheck reads a completed recording against current reviewed
expectations without recompiling it. When reading a report, separate
`work.fresh` from `work.recorded`. Check the [comparison protocol](./tools-compiler-testing.md#repeat-the-project-comparison)
before comparing two timings.

## Choose a useful local check

| Goal | Command or guide | How to interpret it |
| --- | --- | --- |
| Find relevant tests | `npm run test:plan` | Recommends tests. It executes none. |
| Check a specific fix | [Run one warning-only case](./tools-compiler-testing.md#run-the-example) | Confirm the named test ran and inspect the actual assertion. |
| Check nearby behavior | Run the relevant file with the two-worker command above. | Include related callers when changing a shared utility. |
| Get a broader local signal | `npm run test:sanity` | One local run passed 356 tests in 25.87 seconds. The filter skipped 186. These tests overlap with CI. |
| Check files or state across invocations | [Compare builds after an edit](./tools-compiler-testing.md#compare-builds-after-an-edit) | Exercise real disk output and recovery. |

If you're timing a change, hold the Node version, worker count, test
selection and input revision constant. Record the wall clock and the
test counts. A smaller selection or a skipped run can look faster while
checking less. The [contributor test guide](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/testing.md)
links to the workflow, runner and isolation tests.
