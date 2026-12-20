---
sidebar_position: 1
id: javascript-runtime-implementation
title: JavaScript Runtime Implementation
description: Understand how Hosanna compiles TypeScript for Roku, supplies JavaScript-compatible runtime helpers, and reports portability problems.
---

# JavaScript Runtime Implementation

For the standard Roku runtime, the Hosanna Compiler
transforms the application's TypeScript into BrightScript and supplies runtime
helpers for JavaScript behavior that BrightScript does not provide directly.

This page applies to HSC output, including [Solid screens](./solid.md).
The [runtime guide](./roku-runtimes.md) explains frame scheduling and the
experimental [Hermes developer build](./roku-hermes.md), which runs a
JavaScript UI on a Roku device.

The browser simulator executes JavaScript with implementations of the Roku
contracts. Application code must satisfy TypeScript and Roku compiler/linter
rules even when it already works in the simulator.

## Compilation model

A normal Roku build:

```bash
npx hst build roku dev device
```

![Hosanna compiler pipeline from TypeScript project inputs through typed diagnostics and transforms to BrightScript, SceneGraph XML, runtime helpers, and source maps](/img/diagrams/typescript-roku-build-pipeline.svg "diagram:typescript-roku-build-pipeline")

At a high level, the compiler:

1. loads `hsconfig.json` and TypeScript project information;
2. resolves types needed for transforms such as views, structs, modules,
   closures, async functions, and long integers;
3. reports unsupported or ambiguous constructs;
4. lowers supported JavaScript operations to BrightScript or Hosanna runtime
   helpers;
5. bundles or splits generated BrightScript according to source-generation
   settings; and
6. writes source maps so generated locations can be traced back to TypeScript.

Generated BrightScript is a diagnostic artifact, not an authoring surface.
Change the TypeScript or compiler configuration and rebuild rather than editing
generated output.

See the focused guides for:

- [Conditional Compilation](./javascript-runtime-conditional-compilation.md);
- [Async Function Pointers](./javascript-runtime-async-function-pointers.md);
- [64-bit Integers](./javascript-runtime-long-integers.md);
- [Async/Await](./javascript-runtime-async-await.md); and
- [Runtime Limitations](./javascript-runtime-limitations.md).

## Compiler diagnostics

`hsc` prints diagnostics during the Roku build. Treat them as portability or
correctness findings, not background noise: a construct can be valid TypeScript
and still have different or expensive BrightScript semantics.

Use the VS Code source-map navigation or
[Roku Stack Source Maps](./tools-roku-stack-source-maps.md) to inspect the
generated location when a transform is unclear.

### Project-level filtering

Filter a known diagnostic code in `hsconfig.json` only after reviewing every
current occurrence:

```json
{
  "diagnosticFilters": [
    "HS-1038",
    "HS-1058"
  ]
}
```

A project filter affects every matching diagnostic, including future code. A
targeted line suppression is usually safer.

### Targeted suppression

Suppress all compiler diagnostics on the next node:

```typescript
// hs:disable-next-line
operationWithReviewedGeneratedOutput();
```

Or suppress named codes:

```typescript
// hs:disable-next-line HS-1038, HS-1058
operationWithReviewedGeneratedOutput();
```

The compiler also supports file-level `hs:disable` comments and maps supported
Hosanna ESLint suppressions to their compiler diagnostics. Prefer the smallest
scope and include a reason in the surrounding comment or review.

Do not suppress an error merely because web tests pass. Verify the generated
BrightScript and run the Roku path that exercises it.

## Source directives

### Exclude code from Roku

At the beginning of a file, before executable code, this excludes the whole
file from Roku compilation:

```typescript
// hs:exclude-from-platform roku

export function browserOnlyFeature() {
  // ...
}
```

After executable code has begun, the directive applies to the following node:

```typescript
export const sharedValue = 1;

// hs:exclude-from-platform roku
export function simulatorOnlyFeature() {
  // ...
}
```

Keep whole-file directives in the comment-only prefix so their scope is
unambiguous.

### Opt out of module wrapping

`// hs:no-module` emits a file without Hosanna's module wrapper. It is intended
for low-level entrypoints and runtime utilities:

```typescript
// hs:no-module

function Main() {
  // ...
}
```

Top-level runtime statements in a no-module file produce invalid BrightScript
file-scope code and are rejected. Keep execution inside functions. Application
features should use ordinary modules unless a platform entrypoint specifically
requires otherwise.

### Embed BrightScript

`hs_native_roku` inserts a small BrightScript fragment in Roku output:

```typescript
function platformName(): string {
  hs_native_roku('return "roku"');
  return 'simulator';
}
```

Use it only for narrow platform interop that cannot be represented through the
bridge APIs. Raw fragments bypass TypeScript's understanding, are harder to
test across targets, and should not contain general application logic.

## Debugging generated behavior

![Roku source-map flow from authored TypeScript and generated BrightScript maps through stack parsing to annotated original locations](/img/diagrams/roku-stack-source-map-flow.svg "diagram:roku-stack-source-map-flow")

When a Roku-only issue appears:

1. reproduce it with the same `hst` platform, environment, and target used by
   the failing build;
2. read the first compiler diagnostic, not only the final failure;
3. map the generated `.brs` location back to TypeScript;
4. inspect the helper or transformed construct around that location;
5. reduce the code to the smallest unsupported pattern; and
6. add a Roku or Roku-specific test before suppressing a diagnostic.

For common semantic differences—dates, regular expressions, number parsing,
closures, and unsupported library methods—start with
[Runtime Limitations](./javascript-runtime-limitations.md).
