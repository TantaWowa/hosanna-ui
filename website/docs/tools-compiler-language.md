---
id: tools-compiler-language
title: Language limits and workarounds
description: Fix common Roku translation problems involving dynamic inputs, missing values, equality, property names, numbers, regular expressions and async work.
---

import DiagramZoom from '@site/src/components/shared/DiagramZoom';

# Language limits and workarounds

Start with the behavior you need to preserve. Does zero mean muted? Do two
objects represent the same episode, or must they be the same in-memory
object? Does a caller need to wait for a result, or does expensive work
need to leave the scene thread? These decisions determine which translation
is safe on Roku.

These examples use the default diagnostics unless a setting is shown.
Check `npx hsc --version` in the app. Options and diagnostics can differ
between releases. See the [HSC 2.4.2 runtime limits](./javascript-runtime-limitations.md). Use the [generated code lab](./tools-compiler-output.md) to
exercise a small function under the matching compiler.

| If you see | Start here |
| --- | --- |
| HS-1163 on a property or call | [Narrow the receiver before access](#narrow-dynamic-inputs) |
| HS-1070 or a lost distinction between missing and cleared | [Preserve the state explicitly](#model-missing-and-cleared-values) |
| HS-1019 or a surprising equality result | [Choose a comparison](#choose-what-equality-means) |
| HS-1020 or a changed key in serialized output | [Check name and key casing](#keep-names-and-data-keys-distinct) |
| HS-1038, HS-1105 or HS-1119 | [Check numeric behavior](#handle-numeric-boundaries) |
| HS-1109 or HS-1095 | [Check built-ins and regex flags](#check-built-ins-and-regular-expressions) |
| HS-1032 or a frozen scene | [Check the async configuration and Task boundary](#keep-work-off-the-scene-thread) |

## Narrow dynamic inputs

This looks guarded, but `?.` only handles a missing receiver. A number is
present and still has no string `trim` method.

```typescript
function label(value: any) {
  return value?.trim();
}
```

This example produced **HS-1163** and **HS-1106**. The compiler permits
passing a dynamic value through a function. It needs a known type when
selecting a member, invoking a function, indexing, spreading, iterating
or doing arithmetic. Narrow the value where the operation happens.

```typescript
function label(value: unknown) {
  if (typeof value === "string") return value.trim();
  return "";
}
```

The generated code checks the string interface before calling `Trim()`.
`label(" Pilot ")` returned `"Pilot"` and `label(7)` returned `""`.
For a larger payload, validate its fields at the boundary, then pass a
typed record to the rest of the app. An assertion such as `value as User`
does no runtime validation. An annotation on the result of `value.user`
also arrives too late to protect that read.

## Model missing and cleared values

BrightScript represents both `undefined` and `null` as `invalid`. The
compiler can preserve the result of `typeof` in some expressions whose
origin it knows. After storing a value that may be either one, the
runtime value alone cannot tell you which. **HS-1070** flags an ambiguous
`typeof` when that distinction affects the answer.

For an optional volume, a single absent state is enough.

```typescript
function volume(level: number | undefined) {
  return level ?? 5;
}
```

`volume(0)` returned `0`, `volume(undefined)` returned `5` and `volume(7)`
returned `7`. Using `level || 5` would unmute the first case.

For an update to a saved title, an omitted field means keep the old title.
An explicit request to clear it must survive transport. Encode the
operation while the producer can still tell the two requests apart.

<DiagramZoom>

![A missing update keeps the title, a clear request removes it, and a set request supplies a new title.](/img/diagrams/compiler-value-states.svg "diagram:compiler-value-states")

</DiagramZoom>

```typescript
type Patch = { kind: "keep" } | { kind: "clear" } | { kind: "set"; value: string };

function applyTitle(current: string, patch: Patch) {
  if (patch.kind === "keep") return current;
  if (patch.kind === "clear") return "";
  return patch.value;
}
```

With `"Old"` as the current title, the three cases returned `"Old"`, `""`
and `"Pilot"` when the last patch carried `value: "Pilot"`. The receiver
never has to guess what `invalid` meant.

## Method receivers

An indexed call such as `row[key](value)` uses `row` as its receiver. A typed
`this` parameter takes no argument slot. An arrow keeps its lexical `this`.

HSC 2.4.2 saves the selected function when you extract a typed class method
with a fixed parameter list. Calling that callback without an explicit
receiver uses its original owner. If you bind the function with
`.bind(target)`, later calls keep `target` even if you use `.call` or `.apply`.
A raw function taken from an untyped record still uses BrightScript's
global `m` when called on its own.

Generated callbacks preserve the receiver's fields and writes. A raw
BrightScript method can still run on its original owner. If you borrow a
zero-argument method from a separately built file, HSC may lack the
information needed to bind another receiver. The runtime then raises
`Cannot borrow a zero-argument BrightScript method` before changing the
receiver or running the method. Call the method on its owner, or change
the raw function to accept the receiver as an explicit argument.

When upgrading an app that uses [code libraries](./native-development-roku-code-libraries.md#compatibility-rules),
rebuild the host and the libraries together.

## Choose what equality means

The default compiler keeps Hosanna's structural comparison for records.
That can surprise code written with JavaScript identity in mind. Run this
example with `probe(7)`.

```typescript
export function probe(n: number) {
  const a = { id: n };
  const b = { id: n };
  return [a === b, a.id === b.id, Object.is(a, b)];
}
```

| Expression | Default output | Result | With `strictObjectEquality` |
| --- | --- | --- | --- |
| `a === b` | `hs_equal(a, b)` | `true` | `false` |
| `a.id === b.id` | `a.id = b.id` | `true` | `true` |
| `Object.is(a, b)` | `hs_strict_equal(a, b)` | `false` | `false` |

Both configurations reported HS-1019 on the record comparison. To match
the selected episode across two responses, compare a stable ID. To ask
whether two references point at the same record, use `Object.is` on those
records. To change strict object comparisons across the project, merge
this setting into `hsconfig` in a compiler that supports it.

```json
{
  "transpileOptions": {
    "strictObjectEquality": true
  }
}
```

The first expression then emits `hs_strict_equal(a, b)`. Before enabling
the option globally, test aliases, separately loaded copies, empty arrays
and any state-update logic that skips work when values compare equal.

## Keep names and data keys distinct

BrightScript resolves names without regard to case. A class with fields
`title` and `Title` produced **HS-1020**. Rename the fields for their roles,
for example `displayTitle` and `sortTitle`. Move classes declared inside
functions to module scope, use ES modules for organization and avoid
JavaScript private fields such as `#title`.

External data poses a different problem. A service may require `episodeId`
with that exact spelling. Use brackets at the data boundary.

```typescript
export function probe(n: number) {
  const data: Record<string, number> = {};
  data["episodeId"] = n;
  return data["episodeId"];
}
```

The generated code used `data["episodeId"]` for both accesses. For typed
data records, `transpileOptions.preserveObjectKeyCase` can preserve mixed
case on eligible dotted writes. It leaves older stored keys as they were
and does not make dotted reads case-sensitive. Check the serialized keys
as well as the round trip. Reading back with the same incorrect spelling
can hide an integration bug.

## Handle numeric boundaries

### Replace an infinite sentinel

In the example build, `Infinity` produced **HS-1038** and the finite
integer `2147483647`. A sentinel such as `-Infinity` can silently become
the maximum when all real values fall below its replacement. Represent
an empty collection explicitly.

```typescript
function maxOrNone(values: number[]) {
  let best: number | undefined = undefined;
  for (const value of values) {
    if (best === undefined || value > best) best = value;
  }
  return best;
}
```

The maximum of `[-7, -2]` was `-2`. An empty input returned `undefined`.
When a large integer such as a timestamp needs an explicit Roku integer
type, follow the [long integer guide](./javascript-runtime-long-integers.md).

### Decide how invalid text should behave

The compiler can report **HS-1105** when a conversion may yield a
NaN-like result. For a display count where unparseable input should show
zero, give the conversion a fallback.

```typescript
function readCount(text: string) {
  const count = Number.parseFloat(text) ?? 0;
  if (Number.isNaN(count)) return 0;
  return count;
}
```

In this Roku translation the helper can return `invalid`. In JavaScript,
a failed parse returns `NaN`, which passes through `??`. The second
guard covers that case in the browser preview. The engine returned
`[0, 3.5, 0]` for `"bad"`, `"3.5"` and `"0"`. For a user-entered quantity
where partial parses such as `"3x"` must fail, validate the entire token.

### Keep bit operations explicit

The [unsigned shift example](./tools-compiler-internals.md) reports
**HS-1119** because it needs a helper. Check `0`, `-1` and the high bit
along with ordinary positive numbers. A shift and a subsequent addition
can cross a 32-bit boundary. The regression suite checks that
`(0xffffffff >>> 0) + 1` returns `4294967296`.

## Check built-ins and regular expressions

A TypeScript declaration describes a method's shape. Roku also needs an
implementation. These choices matter even when the emulator succeeds.

| Source | What can go wrong | Practical change |
| --- | --- | --- |
| `"Pilot".normalize()` | This example failed with HS-1109. | Normalize text upstream when preparing searchable fields. Keep the original display text. Test accented characters in both forms. |
| `/a/uy` | HS-1095 reported each unsupported flag. A basic match can still succeed. | For a sticky match, track the cursor and match at the start of the remaining substring. If Unicode semantics matter, move that transformation to a service that supports them. |
| JSON module import | The Roku compiler cannot use an imported JSON module as application code. | Use a typed TS constant for a small static table, or load a packaged asset through the app's data layer. |
| `window`, DOM or Node APIs | Only the development environment supplies them. | Put platform-specific operations behind an adapter. Use Hosanna views, the device registry and HTTP services for app logic. |

Check the installed supported-API metadata and [lint diagnostics](./tools-linter-and-diagnostics.md)
before relying on another release's method list. A suppression leaves the
underlying runtime behavior unchanged.

## Keep work off the scene thread

An `async` declaration can trigger **HS-1032** even when there is no
`await` in its body. The feature is experimental and disabled by default
in a direct compiler invocation. Use the [async setup guide](./javascript-runtime-async-await.md)
to align the compiler, linter and scheduler for your version.

<DiagramZoom>

![A local await resumes in the same interpreter. A SceneGraph Task receives data, works in a different interpreter and returns data to the scene.](/img/diagrams/compiler-task-boundary.svg "diagram:compiler-task-boundary")

</DiagramZoom>

Suppose the viewer opens episode 7 and immediately moves to episode 8.
A response for 7 arriving last must not overwrite the selection.

1. Give each request a distinct ID. Send that ID and the episode ID as
   data to a [background Task](./solid-tasks.md).
2. Have the Task return the request ID with the decoded result. Keep
   promises and captured locals within their interpreter. If a framework
   API needs a function pointer, use an [exported module handler](./javascript-runtime-async-function-pointers.md).
3. Apply the result only when its request ID still matches the active
   request. Test both completion orders and leaving the screen early.

For ordinary synchronous callbacks, a [captured local](./tools-compiler-output.md#follow-a-captured-variable)
can share updates. For a reassigned local captured across an async arrow,
use an explicit state object in the same interpreter. Moving CPU-heavy
work after `await` still runs it on the original interpreter.

## Verify a workaround

Run `npm run lint` and `npm run build:roku` in a configured starter app.
Check the generated operation and exercise the boundary case that motivated
the change. Use [incremental verification](./tools-compiler-incremental.md)
if a problem appears only after edits. For a platform-specific API,
rendering issue or performance decision, verify on a Roku.

If a compiler bug forced the rewrite, [use `console.transpileError` to
report it](./tools-compiler-testing.md#report-a-compiler-bug-and-remove-the-workaround).
The build output will remind you which workaround to revisit after a fix.
