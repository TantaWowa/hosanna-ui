---
id: tools-compiler-incremental
title: Incremental builds
description: See which compiler work survives an edit, compare cached and forced outputs, and recover safely after a failed Roku build.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# Incremental builds

You change one return statement and build again. Can the compiler keep
the BrightScript for every other module? Often it can. The harder question
is whether the edit changed anything those modules relied on, including
types, generated names and positions in a bundle.

The compiler source described here has two opportunities to save work.
It can skip an unchanged build entirely. When an input has changed, it
can still reuse parts of an eligible disk build. Check your
[compiler version](./tools-compiler-internals.md#find-the-matching-source)
before relying on module reuse in an older release.

When HSC skips an unchanged build, it prints no diagnostic block. An
empty log on that run cannot tell you whether the first build had warnings.
Save the first log or run the same project with `--forceRebuild` to see
its diagnostics again.

<DiagramZoom>

![An unchanged build can skip compilation. A body edit may reuse unaffected modules. A change in shared inputs can require a complete pass.](/img/diagrams/compiler-cache-paths.svg "diagram:compiler-cache-paths")

</DiagramZoom>

## What the compiler remembers

| Location | Purpose |
| --- | --- |
| `outDir/.hosanna-build-cache` | Stores build metadata, including the build hash and the record of generated files from a successful build. |
| `node_modules/.cache/hosanna-compiler` under the project working directory | Stores compressed module data for eligible projects. Missing or damaged entries cause the compiler to do the work again. |
| Generated `.brs` and `.brs.map` files | Supply the app and debugger. A bundle can live alongside the components directory. Keep each map with the matching script. |

Virtual test projects, partial builds and projects with their own TypeScript
incremental settings skip module caching. The [test runner's in-memory
reuse](./tools-compiler-test-speed.md) has a separate lifetime and purpose.

## Predict the effect of an edit

Suppose `main.ts` imports `half` from `math.ts`, as in the
[two-module lab](./tools-compiler-output.md). Change `return next + 1`
to `return next + 2`. The result changes, but callers still receive a
number. That allows the compiler to consider reusing the unchanged module.

| Edit | Why it matters |
| --- | --- |
| Change arithmetic inside a function with a stable return type | The body must be emitted again. The surrounding declarations may still be reusable. |
| Change a return from a number to a string | An inferred return type can change how a caller translates addition or a method call. |
| Add an import, change an exported constant or write shared state | Another file may rely on the changed information. The compiler can fall back to a full pass. |
| Add an expression that needs a temporary or a new switch | Generated numbering can change in other output. Affected files may need fresh analysis and emission. |
| Change build flags or compiler settings | Earlier output may describe different branches or different semantics. Treat the build as a new comparison. |

In `src/module-cache.ts`, the declaration signature can omit eligible
function and method bodies. For an inferred return it checks for a stable
`number`, `string`, `boolean` or `void`. Nested type declarations,
assignments and compiler directives can prevent that shortcut. An explicit
return type alone cannot guarantee reuse.

A module and its bundle have different boundaries. If one module grows by
a line, later code can move even when its text stays identical. A bundle
map can be reused when all its modules are reusable and their order is
unchanged. The compiler restores embedded sources from current inputs and
regenerates maps for changed bundles. Component imports and reflection
data are generated again during a rebuild.

## Compare an edit with a forced rebuild

Use the temporary project from [Build a small project](./tools-compiler-output.md#build-a-small-project).
Stay in the compiler checkout with `LAB` set. Start with the original
two files. Populate the cache and change the caller once.

```bash
node dist/cli.js --project "$LAB/hsconfig.json" --forceRebuild
node <<'JS'
const fs = require("node:fs");
const file = process.env.LAB + "/main.ts";
const before = fs.readFileSync(file, "utf8");
if (!before.includes("next + 1")) throw new Error("Start with the original main.ts");
fs.writeFileSync(file, before.replace("next + 1", "next + 2"));
JS
npm run verify:incremental -- --project "$LAB/hsconfig.json"
```

The verifier runs the incremental pass and a forced rebuild in separate
processes. It bypasses the unchanged-project shortcut, compares paths and
file contents including sibling bundles, and checks diagnostics before
display filtering. A failure or mismatch produces a nonzero exit. Both
passes write to the configured paths. The clean output remains in place.

In the example run, **six outputs and one diagnostic matched**. The warning
still came from `math.ts`. The expected value of `probe(7)` is now `5`.
The verifier compares compilations. To check the value too, rerun the
lab's Node harness with `expected: [5]`.

The incremental pass took 178 ms and the clean pass took 170 ms in this
small example. These times cover `Program.run` and exclude CLI startup.
Checking reuse costs work of its own. Measure a representative edit in
your app before drawing a conclusion about build speed. Matching output
alone cannot prove that any module was reused. The [repair test](./tools-compiler-testing.md#compare-builds-after-an-edit)
also checks a reuse count.

## Diagnose a stale result

1. Record the project, effective build flags, compiler version and first
   diagnostic. Keep the failing output and map together if you need to
   investigate a trace.
2. Check the XML script imports. A package step copying yesterday's bundle
   can look like a compiler cache problem. Inspect the package that
   actually reached the device.
3. Use `verify:incremental` in a disposable working copy if the difference
   appears after a specific edit. For a one-off rebuild in an app, run
   `npx hsc --project platforms/hsconfig-roku.json --forceRebuild`.
4. If both builds agree but the answer is wrong, reduce the case to a
   [runtime test](./tools-compiler-testing.md#run-the-example). If they
   disagree, compare the first different diagnostic or output and retain
   the exact edit sequence.

`--forceRebuild` bypasses compiled-data reuse. `--clearCache` removes
cache data before rebuilding. Both consult the prior output record for
cleanup. Clearing the cache first can destroy the conditions needed to
reproduce an incremental bug.

## Recover from a failed build

A failed build is never a package candidate. Before rebuilding, the
compiler can clean up files it previously generated when paths and contents
still match its ownership record. This covers bundles outside `outDir`
as well as maps and copies. Cleanup skips tracked files, links, pre-existing
files and locally modified content. If Git cannot determine ownership in
a checkout, the compiler takes the conservative path.

An older or damaged record can leave existing files behind. Protect your
own edits and tracked Roku files. Rebuild from a fresh checkout or move
only known generated files aside. Package the result after a successful
exit and verify the component imports. The comparison suite's
[no-output assertion](./tools-compiler-testing.md#compare-builds-after-an-edit)
uses isolated test projects where the runner knows every output path.

See the [debugging guide](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/developer-tips.md)
for breakpoints in the declaration and emission caches.
