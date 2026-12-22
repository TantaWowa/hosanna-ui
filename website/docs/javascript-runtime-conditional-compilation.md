---
sidebar_position: 2
id: javascript-runtime-conditional-compilation
title: Conditional Compilation
description: Remove platform and environment branches at Roku compile time with hsconfig build flags.
---

# Conditional Compilation

**Conditional compilation** lets the Hosanna Compiler (HSC) remove code
from a BrightScript build. Use it to omit a development-only diagnostic
or isolate an operation that only BrightScript supports. For a setting
that the running app reads, use [Build Config](./javascript-runtime-build-config.mdx).

To [switch a hosted app between BrightScript and Hermes](./roku-runtimes.md#switch-runtimes),
choose the package at launch. Keep runtime choices out of your screens.
In Tools 5.4.0 the Hermes bundler sets both `__ROKU__` and `__WEB__` to
`false` for app code. Neither flag identifies the device’s JavaScript
engine.

## Define flags

In the starter, merge Boolean values into `buildFlags` in
`platforms/hsconfig-roku.json`. Preserve the existing flags. For a
custom app, use the project passed to HSC by your Roku build.

```json
{
  "buildFlags": {
    "DEV": true,
    "TELEMETRY": false,
    "EXPERIMENTAL_PLAYER": true
  }
}
```

Wrap each key in double underscores to refer to it in TypeScript.

```typescript
declare const __DEV__: boolean;
declare const __TELEMETRY__: boolean;
declare const __EXPERIMENTAL_PLAYER__: boolean;
```

Hosanna UI already declares its standard flags such as `__DEV__`. Add
only your own flags to the app’s global type declarations. Run
`npm run build:roku` in the starter and check the generated BrightScript
with each flag enabled and disabled.

## Defaulted flags

- An explicit `buildFlags.ROKU` value becomes `__ROKU__`.
- Without that explicit value, `__ROKU__` reflects whether the compiler source
  platform is `roku`.
- An explicit `buildFlags.PROD` becomes `__PROD__`.
- Without it, `__PROD__` is the opposite of `DEV` when `DEV` is defined.
- Other `__NAME__` identifiers must have a Boolean value in `buildFlags`; an
  unresolved flag cannot safely reach BrightScript.

These defaults describe HSC output. Keep device-specific operations in the [Roku bridge](./the-basics-platformspecific-code.md).

## Supported expressions

Flag-only expressions can contain:

- flag identifiers;
- Boolean literals;
- `!`;
- `&&`;
- `||`; and
- parentheses.

```typescript
if (__DEV__ && (__ROKU__ || __EXPERIMENTAL_PLAYER__)) {
  installPlaybackDiagnostics();
}
```

When the expression is true, the compiler emits the block body without the
`if`. When false, it emits nothing for the statement.

## No runtime values

Do not mix flags with runtime data:

```typescript
// Invalid conditional compilation
if (__ROKU__ && session.isSignedIn) {
  startPlayback();
}
```

Split build-time and runtime decisions:

```typescript
if (__ROKU__) {
  if (session.isSignedIn) {
    startPlayback();
  }
}
```

Equality checks, calls, property reads, `typeof`, ternaries, arithmetic, and
other runtime expressions are not part of the flag evaluator.

## No `else` or `else if`

A flag-only `if` cannot have an alternate branch:

```typescript
// Invalid
if (__WEB__) {
  installWebPlayer();
} else {
  installDevicePlayer();
}
```

Write independent complementary checks:

```typescript
if (__WEB__) {
  installWebPlayer();
}

if (!__WEB__) {
  installDevicePlayer();
}
```

This restriction keeps eliminated code and diagnostics deterministic. It also
avoids turning one statically evaluated arm into an unexpected runtime chain.

## Flag design

- Prefer a small vocabulary based on capabilities or release policy.
- Keep mutually exclusive flags complementary and test every supported
  combination.
- Do not use `DEV` as a proxy for a platform.
- Ensure CI compiles both sides of important flags; code removed in every
  routine build can silently decay.
- Use `hs:exclude-from-platform roku` for an entire Roku-incompatible file
  instead of wrapping every declaration in `if (!__ROKU__)`.
