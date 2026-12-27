---
sidebar_position: 1
id: javascript-runtime-implementation
title: JavaScript Runtime Implementation
description: Understand how Hosanna compiles TypeScript for Roku, supplies JavaScript-compatible runtime helpers, and reports portability problems.
---

# JavaScript Runtime Implementation

In a standard Hosanna build, the **Hosanna Compiler (HSC)** translates
TypeScript to BrightScript. It includes helper functions for JavaScript
features that BrightScript handles differently. These helpers run as
BrightScript, including for [hosted Solid screens](./solid-first-screen.md).

Use this guide to trace compiled output, understand a diagnostic or
investigate behavior that differs between the Roku emulator and a device.
If you want a JavaScript engine to run the UI on the device, see
[Hosanna or Hermes?](./roku-runtimes.md#choose-a-runtime).

## Compilation model

Start in a [Hosanna app starter](./environment-setup-getting-started.md).
Setup links the installed SDK and generates the app modules. The Roku
build then compiles the project using `platforms/hsconfig-roku.json`.

```bash
npm run setup
npm run build:roku
```

![Hosanna compiler pipeline from TypeScript project inputs through diagnostics and a typed intermediate representation to BrightScript, SceneGraph XML, runtime helpers, and source maps](/img/diagrams/typescript-roku-build-pipeline.svg "diagram:typescript-roku-build-pipeline")

HSC processes the app in several steps.

1. Read the Roku compiler configuration and TypeScript project.
2. Resolve types for views, structs, modules, closures, async functions
   and long integers.
3. Report unsupported or ambiguous constructs.
4. Lower the TypeScript tree into a typed intermediate representation
   (IR). Emit BrightScript and runtime helper calls from that IR.
5. Bundle or split the generated BrightScript according to the project
   settings.
6. Write source maps that trace generated locations back to TypeScript.

Inspect the output under `platforms/roku/src` to diagnose a problem.
Make fixes in the TypeScript source or compiler configuration and rebuild
so the next build keeps them.

Use the guide for the behavior you’re checking.

| If you need to… | Read |
| --- | --- |
| Trace a runtime helper back to the TypeScript that produced it | [How the compiler works](./tools-compiler-internals.md) |
| Include code in selected builds | [Conditional compilation](./javascript-runtime-conditional-compilation.md) |
| Pass a handler to a worker | [Async function pointers](./javascript-runtime-async-function-pointers.md) |
| Keep large timestamps and counters intact | [64-bit integers](./javascript-runtime-long-integers.md) |
| Wait for a promise and resume | [Async/await](./javascript-runtime-async-await.md) |
| Check a JavaScript feature before using it | [Runtime limits](./javascript-runtime-limitations.md) |

## Compiler diagnostics

Read HSC’s first diagnostic when a build fails. Even valid TypeScript
can behave differently in BrightScript or require expensive work on a
device. The diagnostic points to the code that needs attention.

Use the VS Code source-map navigation or
[Roku Stack Source Maps](./tools-roku-stack-source-maps.md) to inspect the
generated location when a transform is unclear.

### Project-level filtering

Use a project filter only after reviewing every occurrence. For example,
this setting in the Roku compiler project hides two diagnostic codes.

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

Place this directive directly above a statement to suppress every compiler diagnostic for that statement.

```typescript
// hs:disable-next-line
operationWithReviewedGeneratedOutput();
```

To keep other diagnostics visible, name only the codes you have reviewed.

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

Use these steps to trace an issue that appears only on a Roku device.

1. Reproduce the problem with the same `hst` platform, environment and
   target as the failing build.
2. Read the first compiler diagnostic.
3. Map the generated `.brs` location back to TypeScript.
4. Inspect the helper or transformed construct around that location.
5. Reduce the code to the smallest unsupported pattern.
6. Add a focused regression test and verify it on Roku before suppressing
   a diagnostic.

For common semantic differences—dates, regular expressions, number parsing,
closures, and unsupported library methods—start with
[Runtime Limitations](./javascript-runtime-limitations.md).
