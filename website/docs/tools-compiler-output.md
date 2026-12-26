---
id: tools-compiler-output
title: Read the generated BrightScript
description: Compile and run a two-file project, inspect its module getters and XML, decode source maps and follow a closure and a pair of array loops.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# Read the generated BrightScript

Start with two TypeScript files. By the end you'll have a runnable test
project, a BrightScript bundle, its source map and a SceneGraph component.
You'll also know where to look when a function returns the wrong value or
a component can't find a script.

## Build a small project

Use the [compiler source checkout](./tools-compiler-internals.md#find-the-matching-source)
with dependencies installed and `dist/cli.js` built. Run these commands
from the repository root in one shell. The files live in a new temporary
directory. The lab uses the comparison harness shipped in the source tree
and requires no app, account or Roku.

```bash
export LAB="$(mktemp -d)"
cat > "$LAB/math.ts" <<'EOF'
export function half(n: number) {
  return n >>> 1;
}
EOF
cat > "$LAB/main.ts" <<'EOF'
import { half } from "./math";

export function probe(n: number) {
  const next = half(n);
  return next + 1;
}
EOF
```

The test harness's `project` function adds the same TypeScript settings,
Roku project, diagnostic settings and XML template used by the comparison
suite. Its `build` function invokes the built CLI and runs the result
in `brs-engine`. The engine calls `probe(7)`. This script checks the
exit status and verifies the answer separately.

```bash
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build, project } from "./scripts/differential/build.mjs";
import { checkRuntime } from "./scripts/differential/probes.mjs";

const dir = process.env.LAB;
const files = {};
for (const name of ["main.ts", "math.ts"]) {
  files[name] = readFileSync(join(dir, name), "utf8");
}
const fixture = { files, config: {}, expected: [4] };
for (const [name, text] of Object.entries(project(fixture))) {
  writeFileSync(join(dir, name), text);
}
const result = await build(dir, resolve("dist/cli.js"), fixture);
console.log(result.diagnostics.map(d => d.code));
assert.equal(result.exit, 0);
assert.ok(!checkRuntime(result.runtime, fixture.expected));
console.log(result.runtime.find(line => line.includes("RESULT:")));
JS
```

Expect **HS-1119** and **`RESULT:[4]`**. The brackets hold the answers
to the harness's calls. This project makes one call that returns a number.
If you change the example, change the expected answer only after working
out the behavior you want. These helpers are internal to the compiler
checkout. An app build normally uses [`npx hsc --project`](./tools-transpiler.md#role).

## Inspect the package tree

```bash
cat "$LAB/hsconfig.json"
cat "$LAB/output/components/probe.xml"
cat -n "$LAB/output/source/source-0.brs"
```

The project selects `*.ts` and `probe.xml`. Its output directory is
`output/components` and its bundle path relative to that directory is
`../source`. The compiler replaces the template's `<!-- SCRIPTS -->`
marker with script imports. The result looks like this.

```xml
<component name="Probe" extends="Group">
<script type="text/brightscript" uri="pkg:/source/source-0.brs" />
<script type="text/brightscript" uri="pkg:/components/hs_bridge_core.brs" />
<script type="text/brightscript" uri="pkg:/components/hs_bridge_reflection.brs" />
<script type="text/brightscript" uri="pkg:/components/hs_bridge_data.brs" />
</component>
```

Check that each `pkg:/` URI resolves relative to the package root.
Looking only under `components` misses the application bundle. A starter
app can use a different file name template and split a large project across
many bundles. Use the actual XML to identify the right files.

## Follow the function call

<DiagramZoom>

![The harness calls probe with 7, the main module gets the math module, half calls the unsigned shift helper and probe adds 1 to give 4.](/img/diagrams/compiler-module-call.svg "diagram:compiler-module-call")

</DiagramZoom>

In `source-0.brs`, search for `module.probe` and `module.half`.
Here are the relevant statements from the two bodies, with whitespace
and generated fallbacks omitted.

```text
hs_local_next = __hs_m_math_2().half(n)
return hs_local_next + 1
```

```text
return hs_unsigned_right_shift(n, 1)
```

Three details explain how to read larger modules.

1. The local `next` appears as `hs_local_next`. BrightScript uses `next`
   in loop syntax. Search for a distinctive call or use the source map
   when the original identifier is absent.
2. The import becomes a getter followed by a method call. In this build
   `__hs_m_math_2()` returns the object that owns `half`. The suffix
   depends on the project. Treat these names as generated details.
3. The operator becomes a call into `hs_bridge_core.brs`. If the wrong
   argument reaches the helper, inspect the caller. If the right argument
   reaches it but the answer differs, test the helper and its numeric conversions.

Here is the getter from the example.

```text
function __hs_m_math_2()
  if m.__hs_m = invalid then m.__hs_m = {}
  if m.__hs_m.math_2 = invalid
    m.__hs_m.math_2 = __hs_m_create_math_2()
    m.__hs_m.math_2.__hsModuleInit()
  end if
  return m.__hs_m.math_2
end function
```

On first access the getter creates a module, stores it, then runs its
initializer. A second call in the same context finds the entry and returns
it directly. Notice the order of storage and initialization. Seeing a module
entry during a circular import does not guarantee that its initializer
has finished. Keep initialization dependencies one-way where possible.

## Decode the source map

In the December 26 source build, the call and the shift landed on lines
9 and 45. Run this command against your own build. It finds each piece of
generated text first, so a change in indentation or surrounding code need
not invalidate the lookup.

```bash
node <<'JS'
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { SourceMapConsumer } = require("source-map");
const file = join(process.env.LAB, "output/source/source-0.brs");
const lines = readFileSync(file, "utf8").split("\n");
const map = JSON.parse(readFileSync(file + ".map", "utf8"));
SourceMapConsumer.with(map, null, consumer => {
  for (const text of ["__hs_m_math_", "hs_unsigned_right_shift("]) {
    const row = lines.findIndex(line => line.includes(text));
    if (row < 0) throw new Error("Missing " + text);
    const position = { line: row + 1, column: lines[row].indexOf(text) };
    console.log(position, consumer.originalPositionFor(position));
  }
});
JS
```

<DiagramZoom>

![Bundle line 9 maps to main.ts line 4 at half(n). Bundle line 45 maps to math.ts line 2 at the shift expression.](/img/diagrams/compiler-map-trace.svg "diagram:compiler-map-trace")

</DiagramZoom>

Source map lines start at **1** and columns at **0**. Columns count UTF-16
code units. An emoji before the expression can occupy two units. The
bundle writer combines locations from several modules into one map, so
subtracting a fixed line offset from a stack frame will fail at module
boundaries. Use the exact script and map from the same build. For a real
device trace, use [Roku Stack Source Maps](./tools-roku-stack-source-maps.md).

## Follow a captured variable

Try replacing `main.ts` with this independent example. For the harness,
remove `math.ts` from the list of inputs if you create a fresh lab and
use `expected: [[8, 10, 10]]`. Each example below returns an array, so
the outer array still represents the single call.

```typescript
export function probe(n: number) {
  let total = n;
  const add = (step: number) => {
    total += step;
    return total;
  };
  return [add(1), add(2), total];
}
```

<DiagramZoom>

![The caller starts total at 7. The first call writes 8 and the second writes 10. The final outer read sees 10.](/img/diagrams/compiler-live-capture.svg "diagram:compiler-live-capture")

</DiagramZoom>

The outer function creates `total = { v: n }`. The generated scope holds
a reference to that cell. Inside the closure, look for this write and read.

```text
__hsScope.vars["total"].v = __hsScope.vars["total"].v + (arguments[0])
return __hsScope.vars["total"].v
```

The first invocation becomes `hs_closure_call(add, invalid, [1])`.
Sharing the cell makes the second invocation start at eight. The final
outer read distinguishes a working capture from a closure that updates a
private copy. This example covers a synchronous closure in one interpreter.

## Check that a fallback stays lazy

```typescript
export function probe(n: number) {
  const obj = { count: 0 };
  const fallback = () => ++obj.count;
  const present = n ?? fallback();
  return [present, obj.count];
}
```

For `probe(7)` the expected answer is `[7, 0]`. Checking only the first
item would miss a compiler that called the fallback unnecessarily. The
generated branch keeps the call inside `else`.

```text
hs_tmp_1 = n
if hs_tmp_1 <> invalid
  present = hs_tmp_1
else
  present = hs_closure_call(fallback, invalid, invalid)
end if
```

A constant fallback can take a shorter path. For example, `level ?? 5`
can become `hs_coalesce(level, 5)`. Inspect the expression's side effects
before assuming two different translations should look the same.

## Count the loops behind an array chain

```typescript
export function probe(n: number) {
  const items = [n, n + 1, n + 2];
  const even = items.filter(item => item % 2 === 0);
  return even.map(item => item * 2);
}
```

For `probe(7)` the first loop reads `[7, 8, 9]` and builds `[8]`. A second
loop doubles that item to produce `[16]`. The generated code includes
`for hs_tmp_3 = 0 to hs_tmp_2.count() - 1` and a separate loop over the
filtered result. The intermediate array costs storage.

When this exact operation is on a measured hot path, you can express it
in one pass.

```typescript
export function probe(n: number) {
  const items = [n, n + 1, n + 2];
  const doubled: number[] = [];
  for (const item of items) {
    if (item % 2 === 0) doubled.push(item * 2);
  }
  return doubled;
}
```

Both versions returned `[16]` in the engine. Combining loops can change
the order of effects if either callback does more work. Check empty inputs,
multiple matches and callback order, then measure on your target device.
For more choices like this, see [language limits and workarounds](./tools-compiler-language.md).
