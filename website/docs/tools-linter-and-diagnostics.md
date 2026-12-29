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

Run `npm run lint` and the app's Roku build. HSC 2.4.2 checks for
unsafe operations on `any` (HS-1163) by default. The app starter uses the
recommended ESLint preset, so its lint command alone can miss those errors.

To catch them during linting, use a [typed flat config](https://www.npmjs.com/package/@tantawowa/hosanna-eslint-plugin/v/2.2.0)
with both `hosannaPlugin.configs.recommended.rules` and
`hosannaPlugin.configs.strict.rules`. The strict preset also reports
`new Date()` (HS-1099). A `lint:strict` script that sets
`HOSANNA_ESLINT_STRICT=1` only works if the project's ESLint config reads
that variable and enables the preset.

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

## View lifetime checks

The ESLint plugin 2.2.0 recommended preset includes two checks that require
TypeScript type information. Both report errors.

| Rule | What to fix |
| --- | --- |
| `@hosanna-eslint/no-duplicate-sibling-id` | Give each view declaration a unique static ID within its `getViews()` tree. Nested groups share the same `subView` lookup. |
| `@hosanna-eslint/no-view-capture-in-fragment-callback` | A function passed to `registerViewFragmentCallback` can outlive its screen. Use a module function and the host or data passed to it. |

The [fragment callback lifecycle](./appconfig-and-styles/fragment-callbacks-lifecycle.md)
explains which state survives when a fragment returns to the pool.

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
| `no-await-expression` | `HS-1032`, `HS-1150` through `HS-1152`, `HS-1154` through `HS-1156` |
| `no-unsupported-string-methods` | `HS-1048`, `HS-1109` |
| `no-conditional-compilation-else` | `HS-1091` |
| `no-mixed-conditional-compilation` | `HS-1011` |
| `no-basic-type-binary-comparison` | `HS-1019`, `HS-1054`, `HS-1058`, `HS-1118` |
| `no-any-unknown-equality-unsafe` | `HS-1118` |
| `no-unsafe-any-operation` | `HS-1163` |
| `no-unsigned-right-shift` | `HS-1119` |
| `no-callfunc-too-many-arguments` | `HS-1120` |
| `no-member-assignment-on-callable-reference` | `HS-1121` |

By default, `no-await-expression` reports `HS-1032` at each `await` or at
`async` when the function has no awaits of its own. For files compiled with
`transpileOptions.enableAsyncAwait: true`, configure
`'@hosanna-eslint/no-await-expression': ['error', { enableAsyncAwait: true }]`.
The updated rule accepts awaited guards, cleanup, loop bodies and flat
bindings. Older plugins can flag valid code. Check the
[compiler and plugin requirements](./javascript-runtime-async-await.md)
before rewriting it.

For a [hosted Solid screen](./solid.md), ESLint plugin 2.2.0 accepts named
imports under `@hs-generated/solid/`. Continue to use the authored
framework modules for Hosanna controls and views.

### Iterating nodes and dictionaries

HSC 2.4.2 and ESLint plugin 2.2.0 report HS-1122 when a `for…in` loop
can enumerate a SceneGraph node's fields. If `posters` is a `Record<string, ISGNPoster>`,
`for (const key in posters)` visits the dictionary keys without that warning.
Iterating `posters[key]` visits the fields of a node and still warns.
Read a known field directly if that is all you need.

### Synchronous closure captures

With [HSC 2.4.2 and ESLint plugin 2.2.0](./references-npm.md),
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
