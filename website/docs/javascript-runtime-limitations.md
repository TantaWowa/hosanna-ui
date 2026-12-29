---
sidebar_position: 3
id: javascript-runtime-limitations
title: JavaScript Runtime Limits
description: The source-backed JavaScript and TypeScript constraints that apply when Hosanna targets Roku.
---

# JavaScript Runtime Limits

The browser emulator runs JavaScript. A standard Roku build translates
your TypeScript to BrightScript. Code can work in the emulator and still
depend on a browser API or a numeric behavior that Roku cannot reproduce.

This guide covers HSC 2.4.2. Use it to check whether code can run on
[Hosanna’s BrightScript runtime](./roku-runtimes.md#choose-a-runtime).
For the JavaScript UI build, also check the [Hermes renderer limits](./roku-hermes.md#current-limits).
Hermes staging starts from a working BrightScript package.

## Converting a missing value to text

In a BrightScript build, `String(value)` returns `"null"` when `value` is
`undefined`. The JavaScript emulator returns `"undefined"`. If the text
matters, handle the missing value before conversion. For example,
`value === undefined ? "Unavailable" : String(value)` renders the same
fallback on both targets.

## Verify With Project Tooling

From a [starter app](./environment-setup-getting-started.md), run setup
after installing dependencies. Check the source with ESLint, then build
the Roku package to catch compiler errors.

```bash
npm run setup
npm run lint
npm run build:roku
```

Start with the first [diagnostic](./tools-linter-and-diagnostics.md).
Before suppressing an `HS-*` diagnostic, inspect the generated BrightScript
and exercise the affected path on a device.

## High-Impact Differences

### Browser and Node APIs

Roku code has no DOM, `window`, browser storage, Node.js filesystem, `Buffer`, or Node `crypto`. Use Hosanna abstractions such as views, `IHosannaDevice`, `IDeviceRegistry`, HTTP commands, and platform adapters. Keep browser-only code in web-target files and native-only work behind a bridge.

### Numbers, `Infinity`, and `NaN`

BrightScript has no JavaScript `Infinity` or native `NaN` value.

- `Infinity` produces `HS-1038` and is lowered to `2147483647`; do not rely on infinity arithmetic.
- The `NaN` keyword is rejected. Conversion helpers use Hosanna's NaN-like representation internally.
- Validate conversion results with `Number.isNaN(value)` or a documented fallback before arithmetic.
- `Number.isFinite` is non-coercing, matching JavaScript: numeric values can be finite; strings and booleans are not.
- `parseInt` supports prefixed hexadecimal, octal, and binary strings as well as an explicit radix.
- `parseFloat` supports decimal and exponent notation.

```ts
const parsed = Number.parseFloat(input);
if (Number.isNaN(parsed)) {
  return 0;
}
return parsed;
```

For values that require BrightScript's 64-bit integer form, opt in with `roLongInteger`:

```ts
const timestamp = HsDate.now() as roLongInteger;
```

The compiler cannot infer that requirement from TypeScript's `number` type.

### Dates

The compiler remaps supported `Date` construction and static calls to Hosanna's `HsDate` implementation and reports the conversion. Prefer `HsDate` explicitly in shared code so that the runtime dependency and supported surface are clear.

```ts
const now = HsDate.now();
const date = new HsDate(now);
```

Only the `HsDate` methods implemented by the framework are portable to Roku.

### APIs Are Allowlisted

Using a familiar JavaScript method does not prove it is available on Roku. The compiler checks the current shared allowlists and reports unsupported methods. Notable examples:

- supported array methods include `push`, variadic `unshift`, `flat`, `flatMap`, `findLast`, and `findLastIndex`;
- supported string methods do not currently include `codePointAt` or `normalize`;
- supported object statics include `assign`, `defineProperty`, `defineProperties`, `entries`, `getOwnPropertyNames`, `is`, `keys`, and `values`;
- object prototype and property-descriptor semantics are limited because BrightScript associative arrays do not have JavaScript prototype chains;
- only the console methods in the shared allowlist are portable.

Avoid copying a method table into application code or suppressing an unsupported-method diagnostic based on older documentation.

HSC 2.4.2 also supports `Object.fromEntries` with an array or Map of
key-value pairs. Use non-symbol keys. For a custom TypeScript project,
include `es2019.object` in `compilerOptions.lib`. Older lint metadata may
still reject the call.

### Functions and Closures

BrightScript function values do not have all JavaScript closure semantics.

- HSC 2.4.2 supports live local bindings in synchronous closures and ordinary nested synchronous functions. Earlier linters may still flag these forms.
- For a reassigned local captured across an async arrow, store the shared value on an object as shown below.
- Synchronous generators are unsupported. The opt-in async compiler supports finite async generators and `for await...of`.
- IIFEs are diagnosed; extract a named function or assign an arrow function before calling it.
- Check the [receiver rules](./tools-compiler-language.md#method-receivers) when passing a method to another object. An arrow keeps its lexical `this`.
- Function references passed across a SceneGraph Task boundary must be exported module functions. See [Async Function Pointers](/hosanna-ui/docs/javascript-runtime-async-function-pointers#define-an-exported-handler).

```ts
const state = { count: 0 };
const increment = () => {
  state.count += 1;
};
```

### Classes and Names

- Classes declared inside functions are unsupported.
- Private JavaScript class fields and methods are unsupported.
- Class and module member names must be unique under BrightScript's case-insensitive name rules.
- Duplicate class names are rejected where a runtime name would be ambiguous.
- TypeScript namespaces are unsupported; use ES modules.

### Modules and Static Data

Use TypeScript modules. JSON imports are not supported in Roku-transpiled source. Put runtime environment settings in the generated build config and load other static data through an application-owned asset or service layer.

```text
pkg:/assets/meta/build-config.json
```

Do not use `hs:no-module` for ordinary application files. It exists for entry-point and interop cases, and top-level runtime statements in such a file are invalid.

### Regular Expressions

BrightScript's `roRegex` does not support JavaScript's Unicode (`u`) or sticky (`y`) flags. The compiler reports these flags because Roku ignores them at runtime. Rewrite the expression instead of suppressing the diagnostic.

### Async/Await

Async/await is experimental and off by default. Enable `enableAsyncAwait`
in both HSC and ESLint for async module functions, instance methods and
arrows. With the flag off, `HS-1032` also covers an `async` declaration
with no awaits of its own.

Awaited guards and `finally` cleanup, sequential `while` and counted `for`
bodies and flat bindings from awaited results work in HSC 2.4.2 with
ESLint plugin 2.2.0. Keep loop headers synchronous and
move awaits out of `switch` statements.

Read [Experimental Async/Await on Roku](/hosanna-ui/docs/javascript-runtime-async-await) before enabling it. Legacy direct `HsPromise.then()` calls remain synchronous unless you enable `deferPromiseCallbacks`. Keep promises within one SceneGraph interpreter.

## Portability Checklist

Before shipping a shared feature to Roku:

1. Run the application linter and Roku compiler without hiding new `HS-*` diagnostics.
2. Replace browser or Node APIs with Hosanna services.
3. Check every unfamiliar built-in method against the installed supported-API package.
4. Exercise number conversion, equality, dates, regexes, and closure-heavy code on Roku.
5. Inspect generated BrightScript when a warning describes a lowering or slow path.
6. Use targeted `hs:disable-next-line HS-####` only after documenting why the emitted code is safe.

Keep suppressions narrow. A repository-wide suppression can hide a later use with different runtime behavior.
