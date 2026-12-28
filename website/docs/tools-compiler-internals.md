---
id: tools-compiler-internals
title: How the compiler works
description: Trace the compiler architecture from project inputs and typed trees through module binding, BrightScript emission, diagnostics and SceneGraph packaging.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# How the compiler works

The Hosanna Compiler (`hsc`) translates a checked TypeScript project into
BrightScript that runs on Roku. It knows which declaration a name refers
to, which operations the target can perform directly and which ones need
help from the runtime. You can follow those decisions all the way from
one line of TypeScript to a Roku stack frame.

Consider a function in `math.ts` that halves an unsigned 32-bit integer.

```typescript
export function half(n: number) {
  return n >>> 1;
}
```

The type checker accepts this expression. BrightScript has no unsigned
right-shift operator. With default diagnostics, the compiler reports
**HS-1119** at the expression and emits this line.

```text
return hs_unsigned_right_shift(n, 1)
```

For `half(7)`, the helper returns `3`. For `half(-1)`, the unsigned bit
pattern starts with 32 ones. Shifting in a zero on the left gives
`2147483647`. Replacing the helper with division would give a different
answer. [Run the test](./tools-compiler-testing.md#run-the-example)
or [build the example with a caller](./tools-compiler-output.md).

## Where the compiler fits

Hosanna Tools prepares the app's generated sources, invokes `hsc` with a
Roku project and packages the results with the manifest and assets. The
compiler itself runs on your development machine or a build worker.
The logic that implements `>>>` runs on the device as part of the app.

<DiagramZoom>

![The development machine prepares and packages the channel, Roku runs BrightScript, and debugging tools map stack frames back to TypeScript.](/img/diagrams/compiler-ownership.svg "diagram:compiler-ownership")

</DiagramZoom>

A browser preview can help you check layout and interaction. It runs
JavaScript, so a working preview tells you little about the code generated
for `half`. Compile the Roku target to see its diagnostics and inspect its
actual output. See [Roku runtimes](./roku-runtimes.md) for the scope of
the BrightScript path described here.

## 1. Select the project and check types

Two configuration files answer different questions. Start with the
starter app's `platforms/hsconfig-roku.json`. It selects `tsconfig.roku.json`
through `tsConfig` and points `cwd` and `rootDir` at the app root.

| Input | Decision | What to check when a file is missing |
| --- | --- | --- |
| `files` and `excludedFiles` | Which source and non-code files belong to this Roku build? | The starter includes `src-generated/**/*.ts` and excludes browser-only files and tests. Check the actual path against both lists. |
| `tsConfig` | Which TypeScript files, declarations and compiler options form the checked program? | Check the selected TypeScript project, its imports and type errors. A declaration can provide types without supplying executable code. |
| `buildFlags` | Which conditional paths are active? | Compare the Roku flags with [conditional compilation](./javascript-runtime-conditional-compilation.md). |
| `sourceGenerationOptions` and `staticFiles` | Where do scripts go and which components load them? | Check bundle paths, XML templates and copied assets in the package tree. |

In the [compiler source](https://github.com/TantaWowa/hosanna-compiler),
`src/ProgramBuilder.ts` resolves the configuration. `src/Program.ts`
coordinates the build and `src/typescript/TSProgram.ts` manages the
TypeScript program. The compiler connects a selected file to its TypeScript
`SourceFile` and type checker. An explicitly requested TypeScript input
missing from the checked project can fail preprocessing. A wildcard match
outside that project can be omitted from output. Check both configurations
before changing a glob.

Why spend time on types? A call such as `value.trim()` can become a native
string operation when the receiver is a string. A method of the same name
on an application class must call that class's implementation. An unsafe
operation on `any` can produce [HS-1163](./tools-compiler-language.md#narrow-dynamic-inputs).

## 2. Lower the tree and resolve names

TypeScript supplies a syntax tree and answers questions about types.
The compiler creates its own typed intermediate representation (IR) from
that tree in `src/ir/lower.ts`. Lowering turns each supported construct
into a form the BrightScript emitter can visit. Nodes retain their source
location and a link to the TypeScript node for later type queries.

<DiagramZoom>

![The return statement contains a binary expression with the bound parameter n and the literal shift distance 1 as its children.](/img/diagrams/compiler-typed-tree.svg "diagram:compiler-typed-tree")

</DiagramZoom>

The binder in `src/ir/bindings.ts` associates a name with its declaration,
reads and writes. The spelling of a name alone cannot tell you which
variable to use. In this example two different variables are called
`key`, and both functions need the same `total`.

```typescript
function score(key: number) {
  let total = key;
  const add = (key: number) => {
    total += key;
  };
  add(2);
  return total;
}
```

For `score(7)` the initializer reads the outer `key`, the addition reads
the inner `key` and the return reads the updated `total`. The result
must be `9`. If it comes back as `14`, inspect parameter binding. If it
comes back as `7`, inspect [how the closure shares writes](./tools-compiler-output.md#follow-a-captured-variable).

## 3. Prepare the project before emitting functions

A module can import a function from a different file or extend a class
declared later in the input list. The compiler collects information across
files before translating the individual bodies.

1. `Program.prepareFile` analyzes the file and prepares the emitter. This
   gives later passes access to declarations and module information.
2. The module manager prepares class names. The class utilities finish
   processing classes and interfaces and validate relationships. A pair
   of members distinguished only by case can collide on Roku.
3. `Program.finishTranspile` visits the selected files. An [incremental
   build](./tools-compiler-incremental.md) can restore work whose inputs
   still match. Otherwise the emitter translates the file.

This separation explains why changing a function body and changing a
public declaration can have very different rebuild costs. A changed
declaration can affect what code other modules need to emit.

## 4. Choose an operation and check diagnostics

`src/emitter/EmitVisitor.ts` dispatches handlers by node kind. For `n >>> 1`,
the binary expression handler in `src/emitter/BinaryExpression-utils.ts`
reports HS-1119 against the original expression. `src/ir/instructions.ts`
renders the binary call instruction with the helper name. The implementation
of `hs_unsigned_right_shift` lives in `src/hs_bridge_core.brs`.

Other expressions need different translations. Look for these patterns
in the [worked examples](./tools-compiler-output.md).

| Source operation | What the output has to preserve |
| --- | --- |
| `next + 1` with numeric operands | The addition can appear directly in BrightScript. |
| `n >>> 1` | A shared helper implements zero-fill shift semantics. |
| `n ?? fallback()` | A branch keeps a side effect inside `fallback` from running when `n` is present. |
| A captured local that changes | The caller and the closure must read the same storage. |
| An imported function | A module getter provides the initialized object that owns the function. |

TypeScript diagnostics, errors during lowering and target-specific
diagnostics can arise at different stages. `Program.verifyTranspiledFiles`
checks diagnostics produced during emission before writing the generated
files. An unsupported operation can therefore fail a project that passed
the TypeScript checker. A warning such as HS-1119 normally allows output.
[Severity overrides](./tools-transpiler.md#persistent-diagnostic-config)
can change that decision.

## 5. Assemble the files Roku loads

`src/SourceGenerator.ts` organizes the output as individual modules or
bundles. `src/emitter/BundleWriter.ts` tracks positions as it appends code.
`src/RokuSourceGenerator.ts` fills the configured script placeholders in
SceneGraph components. In the example build the component loads four scripts.

<DiagramZoom>

![The example component loads the application bundle, core operations, reflection and data scripts. The debugger reads the separate source map.](/img/diagrams/compiler-artifacts.svg "diagram:compiler-artifacts")

</DiagramZoom>

The starter configures templates for the app and the asynchronous manager
Task. Each has its own script environment. A module initialized in one
environment cannot serve as shared mutable storage for the other.
[Pass data across the Task boundary](./tools-compiler-language.md#keep-work-off-the-scene-thread).

Static copies and the compiler's build record complete a successful disk
build. Check the generated XML as well as the bundle when a function exists
on disk but a component cannot call it. For a crash, keep the map from
the exact build and use [Roku Stack Source Maps](./tools-roku-stack-source-maps.md).

## Find the matching source

Run `npx hsc --version` from the app. The README in
`node_modules/@tantawowa/hsc` for HSC 2.4.0 links to the exact GitHub
revision used to build that package. Repository access is required.
The default branch can contain later changes. Check the
[license for your release](./the-basics-pricing-and-licensing.md).

You can [build the two-module example](./tools-compiler-output.md)
with the npm compiler alone.

From a checkout of that revision, use the Node.js version in `.nvmrc`
and install the dependencies. The install builds the compiler.

```bash
npm ci
node dist/cli.js --version
```

After changing the source, run `npm run build`. Add `--forceRebuild` to a
compiler invocation to step through modules that would otherwise come
from the cache. The [compiler debugging guide](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/developer-tips.md)
lists breakpoints and source position conventions. To try the whole path,
[compile two files and inspect the results](./tools-compiler-output.md).
