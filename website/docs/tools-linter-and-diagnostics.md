---
sidebar_position: 4
id: tools-linter-and-diagnostics
title: Linter and Diagnostics
description: Hosanna ESLint rules, compiler diagnostics, and suppression syntax
---

# Linter and Diagnostics

Hosanna uses both ESLint and compiler diagnostics to catch code that TypeScript can express but the Roku BrightScript runtime cannot support safely.

The ESLint plugin reports issues early in the editor and in `npm run lint`. The Hosanna Compiler reports the same class of issues during `hsc` compilation. Many ESLint rule names are mapped to Hosanna `HS-xxxx` diagnostic codes so one suppression can intentionally quiet both tools.

## Project Scripts

Current Hosanna app projects use scripts like:

```json
{
  "lint": "eslint --config eslint.config.mjs ...",
  "lint:strict": "HOSANNA_ESLINT_STRICT=1 eslint --config eslint.config.mjs ...",
  "roku:build": "hsc --project platforms/hsconfig-roku.json"
}
```

`lint:strict` enables stricter Hosanna checks, including strict `Date` usage reporting.
Follow [Compiler and tool setup](./environment-setup-transpiler-license-and-tool-setup.md)
to migrate older scripts to the npm compiler dependency.

## Rule Coverage

The linter covers common Roku hazards:

- unsupported JavaScript APIs (`Promise`, `JSON`, `Object`, `String`, `Array`, `Math`, `Number`, `crypto`, `Buffer`)
- unsupported language forms (including `await` outside the compiler's experimental subset, nested functions, inline classes, IIFEs, rest/spread cases, and unsupported compound assignment)
- unsafe equality and binary comparisons
- reserved words and unsupported regex flags
- invalid conditional compilation patterns
- AsyncFunctionPointer restrictions, including inline or bound callbacks
- AppConfig JSON validation
- generated import and Hosanna import-prefix discipline
- numeric literal and unsafe number parsing restrictions

Some folders intentionally relax Hosanna rules, such as build tooling, platform target shims, tests, and generated files.

## Suppression Syntax

Prefer fixing the code. Suppress only when the code has been reviewed and the runtime behavior is intentional.

Compiler-native suppression:

```ts
// hs:disable-next-line HS-1019
const same = a === b;
```

Spacing is also accepted:

```ts
// hs: disable-next-line HS-1019
const same = a === b;
```

File-level suppression:

```ts
// hs:disable HS-1019
```

Block comments are accepted at file level:

```ts
/* hs:disable HS-1019, HS-1005 */
```

Re-enable after a file-level disable:

```ts
// hs:enable HS-1019
```

You can also use diagnostic names where supported:

```ts
// hs:disable ThisInNonArrowClosure
```

ESLint suppression can suppress the mapped compiler diagnostic:

```ts
// eslint-disable-next-line @hosanna-eslint/no-basic-type-binary-comparison
const same = a === b;
```

The compiler maps Hosanna ESLint rule names to HS codes. For example:

| ESLint rule | Compiler code |
| --- | --- |
| `no-await-expression` | `HS-1032`, `HS-1150` through `HS-1156` |
| `no-unsupported-string-methods` | `HS-1048`, `HS-1109` |
| `no-conditional-compilation-else` | `HS-1091` |
| `no-mixed-conditional-compilation` | `HS-1011` |
| `no-basic-type-binary-comparison` | `HS-1019`, `HS-1054`, `HS-1058`, `HS-1118` |
| `no-any-unknown-equality-unsafe` | `HS-1118` |
| `no-unsigned-right-shift` | `HS-1119` |
| `no-callfunc-too-many-arguments` | `HS-1120` |
| `no-member-assignment-on-callable-reference` | `HS-1121` |

The compiler and ESLint each default to reporting `HS-1032` for `await`. For files compiled with `transpileOptions.enableAsyncAwait: true`, configure `'@hosanna-eslint/no-await-expression': ['error', { enableAsyncAwait: true }]`. This accepts supported async arrows and awaited call arguments while retaining diagnostics for unsupported forms. See [Experimental Async/Await on Roku](/hosanna-ui/docs/javascript-runtime-async-await#enable-the-compiler-flag).

The ESLint plugin 2.1.0 checks a narrower subset than HSC 1.61.0.
For example, it still reports `HS-1151` for a sequential await in a
`for...of` loop. See [compiler and editor differences](./javascript-runtime-async-await.md#process-pages-one-at-a-time)
before rewriting a loop.

For a [hosted Solid screen](./solid.md), the local plugin accepts named
imports under `@hs-generated/solid/`. Continue to use the authored
framework modules for Hosanna controls and views.

### Synchronous closure captures

With HSC 1.60 or later and the [local ESLint plugin](./workflow-local-toolchain.md),
you can allow writes to a shared local or parameter across synchronous
functions. Scope the setting to the files using this compiler behavior.

```js
{
  files: ['src/app/sync/**/*.ts'],
  rules: {
    '@hosanna-eslint/no-closure-variable-modification': [
      'error', { allowSynchronousCaptures: true },
    ],
  },
}
```

The option excludes async functions, module bindings, catch parameters
and per-iteration bindings. For a captured value that changes across an
async boundary, use a property on a shared object.

## Diagnostic Filters

Compiler config supports `diagnosticFilters` for broader project-level filtering. Use them sparingly because they hide diagnostics across a larger scope than a line comment.

Line comments are the preferred form for local, reviewed exceptions.

The compiler also supports persistent diagnostic config in global `~/.hsc/config.json` or project-local `.hsc/config.json`. Use this when a diagnostic should have a different default severity for a user or project without editing every `hsconfig`.

For example, to demote `HS-1138` to a hint:

```json
{
  "diagnosticSeverityOverrides": {
    "HS-1138": "hint"
  }
}
```

With the default `diagnosticLevel` of `warn`, demoted hints do not appear in normal build output. Run `hsc --diagnosticLevel hint` to include them. See [Hosanna Compiler](/hosanna-ui/docs/tools-transpiler#persistent-diagnostic-config) for config paths, precedence, and supported fields.

## Platform Exclusion

For code that should not be compiled for Roku, use platform exclusions instead of suppressing every diagnostic:

```ts
// hs:exclude-from-platform roku
export function webOnlyHelper() {
  return window.location.href;
}
```

The directive works at file prefix and node/line level. Use this when a helper is genuinely web-only rather than Roku-compatible code with one local exception.
