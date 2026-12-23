---
sidebar_position: 2
id: javascript-runtime-async-await
title: Experimental Async/Await on Roku
description: Enable and safely use Hosanna's experimental scheduled async/await subset on Roku.
---

# Experimental Async/Await on Roku

`async` and `await` let you write a sequence of operations that pause
for a promise and resume when it settles. Use them when one step needs
the result of a previous one. For long-running work off the UI thread,
use a [background Task](./solid-tasks.md). Awaiting a promise does not
move the work to a different thread.

For a [hosted Solid screen](./solid-first-screen.md), run the usual
`npm run setup` and `npm run build:roku`. Hosanna Tools checks the
generated manifest and enables the compiler feature when the screen
needs it. That applies to the whole compiler invocation. Other app
promises keep their existing callback timing. The
[standalone packager](./solid-standalone.md) enables `deferPromiseCallbacks`
when it includes the async adapter.

:::caution Experimental in BrightScript builds

This guide covers the limited subset in HSC 1.61.0. Check your compiler
with `npx hsc --version`. For handwritten TypeScript the feature is off
by default. Try one flow on your target devices before using it more
widely. Keep promises in the interpreter that creates them and keep
async work out of the frame loop.

:::

## Enable the compiler flag

For a pilot in your own TypeScript, merge the following option into
the Roku compiler project. The starter uses `platforms/hsconfig-roku.json`.

```json
{
  "transpileOptions": {
    "enableAsyncAwait": true
  }
}
```

With the flag omitted or `false`, `await` reports `HS-1032`. To keep it
disabled, write `read().then(value => use(value))`.

ESLint has its own opt-in. Add this override after the Hosanna preset for
the files compiled with the flag. Keep the rule enabled so the editor can
still flag unsupported forms.

```js
{
  files: ['src/roku-async-pilot/**/*.ts'],
  rules: {
    '@hosanna-eslint/no-await-expression': ['error', { enableAsyncAwait: true }],
  },
}
```

## Start with a supported shape

The following example waits for a response, reads its text and then
updates the UI. The app supplies `onMount`, `fetch`, `url` and `setContent`.
Here `fetch` is an app function. In hosted TSX, pass a request function
from the host or [use a Task resource](./solid-tasks.md#read-a-resource-in-tsx).

```ts
onMount(async () => {
  const res = await fetch(url);
  setContent(JSON.parse(await res.text()));
});
```

The compiler schedules the callback. Expression bodies such as
`const decode = async (res: Reply) => JSON.parse(await res.text());`
return the call result through a promise. Each invocation keeps its own
parameters and locals, even when the caller reuses the callback.

Ordinary calls can nest. HSC selects the receiver and callable before the
arguments, evaluates each argument once from left to right and resumes with
the same receiver. A rejected argument skips later arguments and the call.
An enclosing `try/catch` can handle it. Otherwise the returned promise rejects.

A named module function works too. It can be passed to more than one caller.

```ts
async function load() {
  const res = await fetch(url);
  setContent(JSON.parse(await res.text()));
}

onMount(load);
```

## Scheduling behavior

For the documented subset, Hosanna preserves the essential observable async ordering:

1. Calling an async function runs its body synchronously up to the first `await`.
2. Every `await` yields, including an await of a plain value or an already-settled promise.
3. The caller returns before the continuation runs.
4. Promise settlement registers or queues the waiting continuation; it never runs the generated step function inline inside `resolve()` or `reject()`.
5. A per-interpreter FIFO scheduler resumes queued continuations through Hosanna `TimerService`.

![Roku async lifecycle running to await, returning to the caller, queueing a continuation, and resuming later through the per-interpreter FIFO scheduler](/img/diagrams/roku-async-scheduler.svg "diagram:roku-async-scheduler")

For example, the trace below must be `start`, `caller returned`, `resumed 7`:

```ts
async function example() {
  console.log('start');
  const value = await 7;
  console.log(`resumed ${value}`);
}

example();
console.log('caller returned');
```

An `await` is the yield boundary. Once resumed, code runs synchronously until the next supported `await` or return. A long continuation can therefore block its SceneGraph interpreter and delay rendering or timer work, just as a long JavaScript job can block its thread. The scheduler may drain more queued work at the same checkpoint, so continuously enqueuing continuations can also starve unrelated work.

Each render or Task interpreter owns a separate queue. Do not create a promise in one interpreter and await it in another.

## Supported syntax

| Area | Supported forms |
| --- | --- |
| Await statements | `await value;`, `const value = await source;`, `value = await source;`, `this.value = await source;`, and `return await source;` |
| Call arguments | `use(await read())`, `combine(await first(), parse(await second()))` and calls in the statement forms above |
| Values in expressions | Ordinary array elements such as `[1, await load()]` and branches in a variable initializer such as `const value = ready ? await read() : fallback;` |
| Parameters | Flat object parameters such as `{ id, title: name = 'New' }` |
| Control flow | `if` / `else if` / `else`, early returns and awaits inside `try` and `catch` with synchronous `finally` cleanup |
| Iteration | Sequential awaits inside `for...of` and finite `async function*` producers consumed with `for await...of` |
| Functions | Named module functions, instance methods and arrows with block or expression bodies. Each returns a promise even without an await |
| Values | Hosanna `HsPromise` values, other supported async calls, rejected promises, and plain values |
| Results | `then`, `catch`, and `finally` observers on the returned async-result promise |
| Classes | Instance fields, inheritance, and supported `super` method chains |

The compiler also supports the existing Hosanna Promise statics, including `resolve`, `reject`, `all`, and `race`, within the normal supported API constraints.

### Process pages one at a time

HSC 1.61.0 can wait for each item of an array in order. An async generator
can also yield pages as the consumer requests them. In this example,
`loadPage` returns a promise. Breaking out of the consumer closes the iterator
without fetching the remaining pages.

```ts
async function* pages(ids: number[]) {
  for (const id of ids) {
    const page = await loadPage(id);
    yield page;
  }
}

async function showPages(ids: number[]) {
  for await (const page of pages(ids)) {
    showPage(page);
    if (page.done) break;
  }
}
```

A custom Roku TypeScript config needs the async iteration types. The current
starter includes `es2018.asyncgenerator` in `compilerOptions.lib`.

:::note Compiler and editor versions

The ESLint 2.1.0 `no-await-expression` rule accepts async arrows and awaited
call arguments with the opt-in enabled. It still flags some forms HSC 1.61.0
accepts, including the loops above, conditional initializers, array elements,
destructured parameters and `try` with `finally`. Check both tools in the
app. Use the promise chain below if you need a form that passes both checks.
:::

## Unsupported shapes and workarounds

Unsupported forms fail compilation with a specific diagnostic rather than silently producing unsafe BrightScript.

| Unsupported shape | Diagnostic | Rewrite |
| --- | --- | --- |
| Await in `for`, `for...in`, `while` or `do...while` in an ordinary async function | `HS-1151` | Use `for...of` for an array |
| `for await` over a synchronous collection | `HS-1151` | Supply an `AsyncIterable` or use ordinary `for...of` |
| Synchronous generators or disabled async generators | `HS-1141` | Use an async generator with `enableAsyncAwait` |
| Delegating with `yield*` | `HS-1155` | Yield each item explicitly |
| Await in `switch` | `HS-1152` | Use `if/else` or await the selector before the switch |
| Await inside the `finally` block | `HS-1153` | `return load().finally(() => cleanup());` |
| Await in a short-circuit expression, conditional test, non-initializer ternary or optional call | `HS-1150` | Put the await inside an `if` branch to preserve the guard |
| Await in an `if` test, arithmetic, a receiver, a spread call or another compound expression | `HS-1150` | `const value = await read(); return value + 1;` |
| `async function () { … }` expression | `HS-1154` | Use an arrow or a named module function such as `load` above |
| A reassigned local captured across an async arrow | `HS-1155` | Share a `const` object and update its properties |
| Nested, array or computed parameter bindings, destructured locals or catches and rest parameters in a suspending function | `HS-1155` | Accept one object or array and read its properties |
| Shadowing, nested `var`, `__hs*` names or `roLongInteger` locals in async state | `HS-1155` | Rename locals, declare them at function scope or compute in a synchronous helper |
| Static async methods or nested function declarations | `HS-1155` / `HS-1035` | Move the function to module scope |
| More than 200 state-machine blocks | `HS-1156` | Split the function |

For `ready && use(await read())`, write `if (ready) { use(await read()); }`.
This keeps `read()` behind the guard. For sequential work over a list of
numbers, build the chain inside an async function. Here `loadItem(item)`
returns a promise of a number.

```ts
let chain = Promise.resolve(0);
for (const item of items) {
  chain = chain.then(() => loadItem(item));
}
await chain;
```

Closures capture local values. A callback that must see later changes can
read a shared property each time it resumes.

```ts
const state = { count: 0 };
const readCount = async () => {
  await ready();
  return state.count;
};
state.count = 1;
```

Also outside the release contract:

- arbitrary third-party thenables;
- promises or awaiters crossing render/Task interpreter boundaries;
- browser APIs, Node.js APIs, or browser-style microtask integration;
- treating the scheduler as a background thread;
- unbounded async work or per-frame animation/game loops.

## Promise compatibility limits

Async-result promises queue `then`, `catch`, `finally`, and await reactions in registration order. Awaiting a legacy app-created `HsPromise` bridges its settlement into the async queue.

When `Promise.race` starts, the first ready input in array order wins, whether it is an async result, a legacy promise or a plain value. A ready rejection wins on the same terms. For example, if `async function load() { return 1; }`, then `await Promise.race([load(), Promise.resolve(2)])` yields `1` in both callback modes. Reversing the inputs yields `2`. If every input is pending, the first to settle wins. Hosanna rejects an empty race.

Calling `.then()` directly on a legacy `HsPromise` remains synchronous unless `deferPromiseCallbacks` is enabled. That is an existing Hosanna behavior and differs from native JavaScript. Code that requires native Promise behavior everywhere is not a suitable pilot for this feature.

## Performance expectations

Use async/await for clearer orchestration of genuinely asynchronous operations, not as a performance optimization. On the validated Roku Ultra 4850X, the final two-step async state-machine benchmark measured about **612 microseconds per operation**, versus about **604 microseconds** for the comparable two-step `.then()` workload. The async state machine was approximately 1.3% slower, not faster.

Those figures are bounded microbenchmarks from one Roku model, not latency guarantees. The compiler test suite, a framework consumer, a host app, render and Task interpreters, and a bounded device soak passed, but lower-end-device and multi-hour coverage is still required before considering broad or default-on use.

## Pilot checklist

Before release:

- scope `enableAsyncAwait` to the Roku project and keep it off elsewhere;
- scope the ESLint override to reviewed pilot files;
- check each await against the supported syntax for both tools;
- avoid cross-interpreter promises and per-frame paths;
- test fulfillment, rejection, and ordering on the target Roku models;
- confirm the caller returns before each continuation runs;
- measure frame time, memory, throughput, and long-running behavior for the real workload;
- keep a Promise-chain implementation or flag rollback available.

To roll back, set `enableAsyncAwait` to `false` or remove it and replace remaining awaits with the existing `HsPromise` chaining style. The shared scheduler remains in use if `deferPromiseCallbacks` is enabled separately.
