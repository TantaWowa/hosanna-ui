---
id: tools-compiler-internals
title: How the compiler works
description: Follow a TypeScript expression through type checking, name resolution and BrightScript generation, then trace the result back to source.
---

# How the compiler works

Why does a single TypeScript operator turn into a function call on Roku?
Consider this example from the compiler's tests.

```typescript
export function probe(n: number) {
  return n >>> 1;
}
```

`>>>` shifts bits to the right and fills the high bits with zeros.
BrightScript has no direct equivalent. With the default diagnostic settings,
`hsc` reports warning **HS-1119** and emits this return statement.

```text
return hs_unsigned_right_shift(n, 1)
```

The helper runs as BrightScript on Roku. For `probe(7)`, it returns `3`.
The warning tells you where the compiler supplied the missing operation.
You can [run the test](./tools-compiler-testing.md#run-the-example) to check
the warning, generated files and result together.

## Follow the expression through the source

The [compiler repository](https://github.com/TantaWowa/hosanna-compiler)
contains the compiler, written in TypeScript, and the BrightScript
helpers that ship with the app. Paths below start at the repository root.

1. **Read the project.** `src/ProgramBuilder.ts` resolves the
   [compiler configuration](./tools-transpiler.md#config-notes).
   `src/Program.ts` builds the TypeScript program from the selected files
   and TypeScript settings. The type checker knows that `n` is a number.
2. **Represent the operation.** `src/ir/lower.ts` converts the checked
   syntax tree into a typed intermediate representation (IR). The binary
   expression keeps its operator, operands and original source location.
   `src/ir/bindings.ts` connects the use of `n` to the parameter declared
   by `probe`. This matters when a nested function reuses a name.
3. **Choose the BrightScript operation.** `src/emitter/BinaryExpression-utils.ts`
   recognizes `>>>`, reports HS-1119 against the TypeScript expression and
   emits a call instruction. `src/ir/instructions.ts` selects the helper name.
   To inspect the arithmetic itself, look up `hs_unsigned_right_shift` in
   `src/hs_bridge_core.brs`.
4. **Write the Roku files.** `src/SourceGenerator.ts` writes individual
   modules or groups them into bundles. `src/emitter/BundleWriter.ts`
   records the source positions as it writes the code. For projects with
   SceneGraph XML templates, `src/RokuSourceGenerator.ts` inserts the script
   references the component needs.

## Trace a generated line back to TypeScript

In this test, `components/probe.xml` loads `pkg:/source/source-0.brs`
and the runtime helpers. In the matching `source-0.brs.map`, the start
of the helper call maps to the `n` in `n >>> 1` in `main.ts`.
This lets you find the expression even when many TypeScript files share
a bundle.

For an app crash, keep the maps from the exact build that produced the
stack trace. Use [Roku Stack Source Maps](./tools-roku-stack-source-maps.md)
to resolve the frame. If the expression is correct but the behavior differs
on Roku, check the [runtime limits](./javascript-runtime-limitations.md).

## Find the matching source

Run `npx hsc --version` from your app. For open-source releases, the
`README.md` in `node_modules/@tantawowa/hsc` links to the exact GitHub
revision used to build that package. The default branch can contain later
changes. Check the [license for your release](./the-basics-pricing-and-licensing.md).

From a checkout of that revision, use the Node.js version in `.nvmrc` and
install development dependencies. The install builds the compiler.

```bash
npm ci
node dist/cli.js --version
```

After changing the source, run `npm run build`. When debugging an incremental
build, add `--forceRebuild` to the compiler command to step through code
that would otherwise come from the cache. The
[compiler debugging guide](https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/developer-tips.md)
lists breakpoints, source position conventions and related tests.
