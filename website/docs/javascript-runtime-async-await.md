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

Use HSC 2.2.0 or a compiler build with the same changes for awaited
cleanup, guards, `while` and counted `for` bodies, and destructuring
awaited results. HSC 1.61.0 rejects these examples. Check
`npx hsc --version` in your app.

The ESLint plugin and Hosanna UI ship separately. Plugin 2.1.1 still
flags supported loops and cleanup. Use
[matching local packages](./workflow-local-toolchain.md) to try the
updated rule and framework before release.

For handwritten TypeScript, async/await is off by default. Try one flow
on your target devices first. Keep promises in the interpreter that creates
them and keep async work out of the frame loop.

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

With the flag omitted or `false`, each `await` reports `HS-1032`. An async
function, method or arrow without an await of its own reports `HS-1032` at
`async`. An await in a nested callback belongs to that callback. Older
compilers could silently return a plain value and break callers using `.then()`.

To keep the flag off, remove `async` and return a promise explicitly.
For example, use `function label() { return Promise.resolve('New'); }`
or chain an operation with `read().then(value => use(value))`.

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
| Values in expressions | Ordinary array elements, conditional expressions and short-circuit guards |
| Bindings | Flat object parameters and flat object or array locals initialized directly by `await` |
| Control flow | `if` and `else if` tests and branches, early returns and awaits in `try`, `catch` and `finally` |
| Iteration | Sequential awaits in ordinary `while`, counted `for` and `for...of` bodies, plus finite `async function*` producers consumed with `for await...of` |
| Functions | Named module functions, instance methods and arrows with block or expression bodies. Each returns a promise even without an await |
| Values | Hosanna `HsPromise` values, other supported async calls, rejected promises, and plain values |
| Results | `then`, `catch`, and `finally` observers on the returned async-result promise |
| Classes | Instance fields, inheritance, and supported `super` method chains |

The compiler also supports the existing Hosanna Promise statics, including `resolve`, `reject`, `all`, and `race`, within the normal supported API constraints.

### Wait for cleanup

Use `return await` when cleanup depends on the operation finishing.

```ts
async function readAndClose() {
  try {
    return await read();
  } finally {
    await close();
  }
}
```

Here `close()` runs once, even if `read()` throws or rejects. The function
stays pending through cleanup. Successful cleanup preserves the original
result or error. A throw, rejected await or explicit return in `finally`
replaces that outcome. Nested finalizers run from the inside out.

With `return read()`, cleanup starts as soon as `read()` returns its
promise. The operation can still be pending when `close()` runs.

### Choose which operation to run

```ts
async function getTitle(cached: string | undefined) {
  if (await isReady()) return cached ?? await readTitle();
  return (await canRetry()) ? await retry() : 'Waiting';
}
```

Only the selected branch runs. A rejected test skips both branches and
reaches the enclosing `catch` or rejects the async result. You can await
either side of `&&`, `||` or `??`. For example, `cached || await readTitle()`
fetches a title for an empty string. The `??` version keeps `''`, `0` and
`false`. Guards can nest in assignments, returns, call arguments and array
elements.

### Bind fields and array elements

```ts
async function showResults() {
  const { data: ids, label = 'New' } = await loadIds();
  const [first, second] = await Promise.all([readItem(ids[0]), readItem(ids[1])]);
  show(label, first, second);
}
```

Use one `const` or `let` declaration per awaited result. Object keys can
be identifiers, strings or numbers. Rename a field with `data: ids`, or
skip an array element with `[first, , third]`. A synchronous default runs
only for a missing or `undefined` value and can use an earlier binding.
A rejected await skips the bindings and defaults.

### Poll sequentially

```ts
async function poll(limit: number) {
  for (let attempt = 0; attempt < limit; attempt++) {
    if (await isReady()) return true;
  }
  return false;
}
```

Keep the initializer, test and update synchronous. Use a `let` counter or
assign to an existing local. Each iteration waits for the previous one.
After `continue`, a counted loop runs the update once and
a `while` loop goes straight to its test. A `break`, `return` or uncaught
error skips the update. Any cleanup on the way out finishes first.

### Process pages one at a time

Use `for...of` to process an array in order. An async generator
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

With TypeScript type information, ESLint checks the source of `for await`.
When linting without types, the rule catches an array literal and leaves
other source types to HSC.

## Unsupported shapes and workarounds

Check the compiler build as well as ESLint. HSC validates generator support
and counts the blocks in the generated state machine.

| Unsupported shape | Diagnostic | Rewrite |
| --- | --- | --- |
| Await in an ordinary `while` test or counted `for` initializer, test or update | `HS-1151` | Await before the loop or in the body and stop with `break` |
| Await in `for...in` or in `do...while` outside an async generator | `HS-1151` | Use `while` or `for...of` |
| A counted `for` that suspends in an async generator | `HS-1151` | Use `while` with a synchronous test |
| Await in a `while` or `do...while` test in an async generator | `HS-1150` | Move the await into the body |
| `for await` over a synchronous collection | `HS-1151` | Supply an `AsyncIterable` or use ordinary `for...of` |
| Synchronous generators or disabled async generators | `HS-1141` | Use an async generator with `enableAsyncAwait` |
| Delegating with `yield*` | `HS-1155` | Yield each item explicitly |
| Await in `switch` | `HS-1152` | Use `if/else` or await the selector before the switch |
| Await in an optional call | `HS-1150` | `if (callback) { callback(await read()); }` |
| Await in arithmetic, a comparison, a unary operation, a receiver, a spread call or array, or a statement with multiple declarators | `HS-1150` | Use a temporary in the selected branch, e.g. `const value = await read(); return value + 1;` |
| Await in a binding default | `HS-1150` | `let { value } = await read(); if (value === undefined) value = await fallback();` |
| `async function () { … }` expression | `HS-1154` | Use an arrow or a named module function such as `load` above |
| A reassigned local captured across an async arrow | `HS-1155` | Share a `const` object and update its properties |
| Nested patterns, rest, computed keys or destructured locals without a direct awaited initializer in a suspending function | `HS-1155` | Await into a temporary and read individual properties or elements |
| Array patterns in parameters, rest parameters, destructured catches or destructured loop bindings in a suspending function | `HS-1155` | Use a simple identifier and read properties or elements in the body |
| Shadowing, nested `var`, `__hs*` names or `roLongInteger` locals in async state | `HS-1155` | Rename locals, declare them at function scope or compute in a synchronous helper |
| Static async methods or nested function declarations | `HS-1155` / `HS-1035` | Move the function to module scope |
| More than 200 state-machine blocks | `HS-1156` | Split the function |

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

The following behaviors require a Hosanna UI build that includes the
`HsPromise.finally` and `Promise.race` fixes. Hosanna UI 2.6.5 predates
both. Updating HSC alone leaves that framework unchanged.

- `HsPromise.finally` waits for a promise returned by its callback, as in
  `source.finally(() => close())`.
  A successful cleanup preserves the original value or rejection. A thrown
  error or rejected cleanup replaces it. Return the promise from the callback
  so the chain can wait for it.
- `Promise.race` takes the first ready input in array order, including a
  rejection, a plain value or a legacy promise. For example, with
  `async function load() { return 1; }`, the expression
  `await Promise.race([load(), Promise.resolve(2)])` yields `1` in both
  callback modes. Reversing the inputs yields `2`. If every input is
  pending, the first to settle wins. Hosanna rejects an empty race.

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

To roll back, remove `async`, replace awaits with `HsPromise` chains and return
promises explicitly. Remove the compiler and ESLint opt-ins together. The shared
scheduler remains in use if `deferPromiseCallbacks` is enabled separately.
