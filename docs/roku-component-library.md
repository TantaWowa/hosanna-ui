# Shared Roku Component Libraries

Hosanna can author distributable Roku component libraries from TypeScript classes. A vendor writes normal Hosanna-compatible TypeScript, marks library entry points with decorators, and the toolchain generates the Roku SceneGraph XML/BRS wrappers needed for another channel to instantiate those classes with `CreateObject("roSGNode", "...")`.

This is intended for SDK-style libraries: analytics, auth, entitlement, diagnostics, video overlays, ad helpers, device helpers, and task-backed network work. The goal is to let a vendor expose a small number of Roku nodes with a broad API surface, without asking every consuming channel to embed a full Hosanna application.

The release artifact should be a Roku `.pkg` component library. Generated source files are build artifacts; do not distribute them as source zips unless the vendor intentionally wants to ship source.

## Mental Model

A shared component library has three layers:

1. The authored TypeScript class is the vendor API implementation.
2. The generated SceneGraph wrapper is the Roku boundary.
3. The generated web mock is the browser test boundary.

The TypeScript class should not know whether it is running inside a generated regular node, a generated task node, or a browser mock. It receives SceneGraph access through explicit injections and exposes its public SDK surface through explicit decorators.

```mermaid
flowchart LR
  A["Vendor TypeScript class"] --> B["Hosanna transpiler metadata"]
  B --> C["Generated Roku XML"]
  B --> D["Generated Roku BRS wrapper"]
  B --> E["Generated web mock wrapper"]
  C --> F["Roku .pkg component library"]
  D --> F
  E --> G["Browser tests and simulator"]
```

The generated Roku wrapper owns `m.top`, `m`, XML fields, XML functions, task `functionName`, and startup. The authored class owns business logic.

## Authoring API

The contract is **interface-driven**. A library class extends `HsSGNode<TTop>` (regular node) or `HsSGTask<TTop>` (task node) and is marked with a class decorator. `TTop` is an interface describing the generated component's public surface:

- Property signatures become XML `<field>` entries.
- Method signatures (or function-typed properties) become XML `<function>` entries, and the class must implement them as public instance methods.

```ts
import { node, taskNode } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode, HsSGTask } from '@hs-src/hosanna-bridge-lib/node-library';
```

| Construct | Purpose |
| --------- | ------- |
| `@node(name, extendsNode = "Node")` | Declares a generated regular SceneGraph component. `extendsNode` must be `Node` or `Group` in the MVP. |
| `@taskNode(name)` | Declares a generated Task component (always extends `Task`). The class must implement a public `run()`. |
| `HsSGNode<TTop>` / `HsSGTask<TTop>` | Author-facing base classes. The generated wrapper assigns the node to `this.top` — read and write public state through it. |

Exposure is explicit: only members of the `TTop` interface are part of the SceneGraph API. Plain class members stay private implementation detail. The legacy member decorators (`@field`, `@nodeFunction`, `@sgTop`, `@sgContextNode`) are rejected by the transpiler.

## Regular Node Example

Use a regular node when the class represents long-lived SDK state or an API object that the channel can keep around.

```ts
import { node } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface IVendorAnalytics extends ISGNNode {
  writeKey: string;
  lastEvent: Record<string, unknown>;
  track(name: string, properties?: Record<string, unknown>): void;
}

@node('VendorAnalytics', 'Group')
export class VendorAnalytics extends HsSGNode<IVendorAnalytics> {
  start() {
    console.info('VendorAnalytics ready');
  }

  track(name: string, properties: Record<string, unknown> = {}) {
    this.top.lastEvent = {
      name,
      properties,
      writeKey: this.top.writeKey,
    };
  }
}
```

Working examples live in [the rigs app](../rigs/src/hosanna-ui-examples/node-library/):

- `VendorAnalytics` — headless SDK node (browser tests: `node-library.test.ts`)
- `VendorAnalyticsTask` — task node with an async `run()` (same tests)
- `VideoControlsOverlay` — **visual** node built from raw SceneGraph primitives: takes a Video node by field or `setVideo()`, observes position/duration/state, renders a play/pause control bar with a progress fill, and fires `lastAction` for every transport toggle so a consumer can pipe play/pause analytics into `VendorAnalyticsTask` (browser tests: `video-overlay.test.ts`, including the full overlay→analytics wiring)

To package your own nodes, follow the [component-library starter](../templates/component-library/README.md).

Roku consumers see a normal SceneGraph component:

```brightscript
analytics = CreateObject("roSGNode", "VendorAnalytics")
analytics.writeKey = "prod-key"
analytics.callFunc("track", "screen_view", { screen: "home" })
```

The generated wrapper constructs `VendorAnalytics`, assigns the node to `top`, then calls `start()` if it exists. Avoid doing meaningful work in XML `init`; `start()` is the stable lifecycle hook.

## Task Node Example

Use a task node for asynchronous or blocking work: network calls, disk reads, cryptography, preflight checks, and other work that should not run on the render thread.

```ts
import { taskNode } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGTask } from '@hs-src/hosanna-bridge-lib/node-library';
import { createPortPromise, HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import {
  ISGNNode,
  ISGROMessagePort,
  ISGROUrlTransfer,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface IVendorAnalyticsTask extends ISGNNode {
  args: Record<string, unknown>;
  output: Record<string, unknown>;
}

@taskNode('VendorAnalyticsTask')
export class VendorAnalyticsTask extends HsSGTask<IVendorAnalyticsTask> {
  run(): HsPromise<unknown> {
    const { url, payload } = this.top.args as { url: string; payload: Record<string, unknown> };
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    const transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
    transfer.SetMessagePort(port);
    transfer.SetUrl(url);
    transfer.AsyncPostFromString(JSON.stringify(payload));
    return createPortPromise(port, 30000);
  }
}
```

Roku consumers run it like a normal Task:

```brightscript
task = CreateObject("roSGNode", "VendorAnalyticsTask")
task.observeField("output", "onAnalyticsOutput")
task.args = { url: "https://example.com/events", payload: { event: "launch" } }
task.control = "Run"
```

Generated task wrappers set `m.top.functionName = "run"` in `init`. The task thread constructs the class, assigns `top`, calls `run()`, and writes the settled return value to `m.top.output` when the top interface declares an `output` field. **Settlement is exit**: return a value or an `HsPromise`; when it settles, `state` becomes `done`. In the Roku browser emulator the generated mock reproduces this lifecycle: `control = Run` schedules `run()` asynchronously, `state` moves through `run` to `done`/`stop`, and `control = Stop` cancels cooperatively. Run-forever tasks are out of MVP scope.

## Generated Roku Output

For each decorated class the transpiler emits:

- `components/hosanna/generated/<NodeName>.xml`
- `components/hosanna/generated/<NodeName>.brs`

The XML declares the SceneGraph component, links the generated wrapper BRS, links the transpiled source bundles, links the minimal Hosanna runtime files, and declares exposed fields and functions.

Generated regular nodes:

1. Construct the authored class in `init`.
2. Attach `@sgTop` properties to `m.top`.
3. Attach `@sgContextNode` properties to `m`.
4. Observe each exposed field.
5. Copy top field changes into the class instance.
6. Call optional `start()`.
7. Expose XML functions that delegate to `@nodeFunction` methods.

Generated task nodes:

1. Set `m.top.functionName = "exec"` in `init`.
2. Construct the class inside `exec()`.
3. Attach `@sgTop` and `@sgContextNode`.
4. Call optional `start(m.top.args)`.
5. Write the result to `m.top.output` when the task declares an `output` field.

## Field Design

Prefer a small stable field surface. Fields are part of the public Roku API, so changing names or types is a breaking change for consumers.

Use field types that map cleanly to SceneGraph XML:

| Use case | Suggested type |
| -------- | -------------- |
| API key, token, mode | `string` |
| Enabled flags | `boolean` |
| Retry counts, limits | `integer` |
| Timeouts, percentages | `float` |
| Event payloads | `assocarray` |
| Batches or lists | `array` |
| Child node references | `node` |

Avoid exposing implementation details as fields. If a value is only useful to the TypeScript implementation, keep it as a plain class property.

## Function Design

Use `@nodeFunction()` for command-style operations. Keep arguments simple and BrightScript-friendly: strings, numbers, booleans, arrays, associative arrays, and SceneGraph nodes.

Good function shapes:

```ts
@nodeFunction()
identify(userId: string, traits: Record<string, unknown> = {}) {
  // ...
}

@nodeFunction()
track(eventName: string, properties: Record<string, unknown> = {}) {
  // ...
}

@nodeFunction()
flush() {
  // ...
}
```

Avoid overloaded APIs, callbacks, function-valued arguments, complex TypeScript-only types, and return values that require JavaScript-specific prototypes.

Treat callFunc arguments as **read-only** and return new values instead of mutating inputs: on Roku, arguments crossing the thread boundary are deep-copied, while on web they pass by reference — a mutating function would behave differently per platform.

## Context And SceneGraph Access

`@sgTop` is for the generated component instance. Use it when you need to read or write fields, append children, observe fields, or interact with the node as a SceneGraph object.

`@sgContextNode` is for wrapper context. On Roku this is `m`, which gives the wrapper access to scoped global AA behavior and generated helper state. In browser mocks it is the equivalent scoped context.

Use these injections instead of calling into generated wrapper internals.

```ts
@sgTop top!: ISGNNode;
@sgContextNode context!: unknown;
```

For MVP libraries, visual child-node composition is allowed through normal SceneGraph APIs. Hosanna declarative views are out of scope for generated component libraries.

## PortPromise And Timer Ticking

`createPortPromise` is the preferred bridge for Roku message-port APIs. It works by polling a message port and using `TimerService` for timeout behavior.

This means code using `PortPromise`, `HsPromise`, message ports, URL transfers, or asset downloads must run in a context where `TimerService._tick(deltaMs)` is driven.

The normal Hosanna app loop handles this. Generated task/browser mock loops must also tick timers so promise success and timeout paths progress. In custom tests, tick explicitly if there is no app loop.

Testing pattern:

```ts
const task = CreateObject('roSGNode', 'VendorAnalyticsTask');
task.args = { url: '/events', payload: { event: 'launch' } };
task.control = TaskControl.Run;

// In low-level tests without a running app loop, advance TimerService manually.
timerService._tick(16);
```

For vendor APIs, prefer task nodes for APIs that need `createPortPromise`. Keep regular nodes focused on configuration, state, queueing, and render-thread-safe calls.

## Browser Mock Generation

### Consuming third-party libraries in the browser

The browser bridge emulates `ComponentLibrary` loading through explicitly
registered SDK mocks. Keep mock implementations and registration in a `web/`
directory, which the standard Roku build excludes. Import the registration from
the browser entry point before the application loads the library:

```ts
import { registerWebComponentLibrary } from '@hs-src/hosanna-bridge-targets/web/sg/WebComponentLibraryRegistry';
import { WebVendorTracker } from './WebVendorTracker';

const unregister = registerWebComponentLibrary('https://vendor.example/sdk.pkg', {
  nodes: { Tracker: WebVendorTracker },
  // Optional async initialization. Throw or reject to simulate load failure.
  load: async () => {},
});
```

Each constructor must implement the browser SceneGraph node contract, normally
by extending `WebSGNode`, `WebSGTask`, or `WebSGGroup`. The mock owns the SDK's
fields, observer notifications, and functions. Override `CallFunc` for functions
called through `node.CallFunc(...)`. Register bare export names such as
`Tracker`; the loader supplies the namespace from its `id`.

Consumer code uses the usual SceneGraph API:

```ts
const library = CreateObject<ISGNComponentLibrary>('roSGNode', 'ComponentLibrary');
library.id = 'Vendor';
library.observeFieldScoped('loadStatus', () => {
  if (library.loadStatus === 'ready') {
    const tracker = CreateObject<ISGNNode>('roSGNode', 'Vendor:Tracker');
    tracker.CallFunc('track', 'screen_view');
  }
});
library.uri = 'https://vendor.example/sdk.pkg';
```

`uri` matches a registration exactly. The emulator never downloads or executes
the Roku package. A known URI moves asynchronously through `loading` to `ready`;
an unknown URI, invalid or occupied namespace, or rejected setup moves to
`failed`. Exports become available before the `ready` notification. Export and
namespace lookup are case-insensitive. Separate app scenes have separate loaded
namespaces, and a second loader cannot replace another loader's namespace.

Assign the URI again to retry. Changing `uri` or `id` invalidates the previous
load and removes that loader's old exports. Set `uri = ''` to cancel or unload;
`loadStatus` returns to `none`. Existing SDK node instances remain valid until
the consumer releases them. Clear the URI and remove field observers when the
consumer is released. The registration disposer removes the mock definition
for future loads; it does not destroy loaded SDK instances or cancel setup.

This is a browser mock boundary. Package signing, BrightScript execution,
library-local `pkg:` resolution and vendor playback or analytics behaviour must
still be verified on Roku. The framework emulates loading; each SDK supplies
the browser behaviour its consumer needs.

The web-only **Component Library** rig under **Browser SDKs** demonstrates
loading, observable analytics events, failure, retry and unload. Run its
regression journey with:

```bash
npm --prefix test/rigs run test:journeys:web -- component-libraries/component-library.test.ts
```

### Generating wrappers for Hosanna-authored libraries

`hosanna-tools generate` scans decorated node classes and emits:

```text
src-generated/node-library/register-node-library-mocks.ts
```

Call `registerNodeLibraryMocks()` before browser tests or simulator code creates the generated nodes.

```ts
import { registerNodeLibraryMocks } from '../../../src-generated/node-library/register-node-library-mocks';

registerNodeLibraryMocks();

const analytics = CreateObject('roSGNode', 'VendorAnalytics');
analytics.writeKey = 'dev-key';
analytics.track('screen_view', { screen: 'home' });
```

The generated web wrapper registers with `registerWebSgNodeFactory`, so `CreateObject('roSGNode', '<GeneratedName>')` behaves like Roku. Field reads/writes, function delegation, the task `control`/`state` lifecycle, scoped global AA, and task output are handled by the wrapper.

For one-line task runs and node mounting in tests, use the harness in `@hs-src/hosanna-bridge-targets/web/sg/node-library-harness`:

```ts
import { mountLibraryNode, runLibraryTask } from '@hs-src/hosanna-bridge-targets/web/sg/node-library-harness';

const analytics = mountLibraryNode<IVendorAnalytics>('VendorAnalytics', { writeKey: 'dev' });
const output = await runLibraryTask('VendorAnalyticsTask', { payload: { event: 'launch' } });
```

`runLibraryTask` sets `args`, sets `control = Run`, pumps `TimerService` between microtask flushes until `state` reaches `done`/`stop`, and returns `output`. TimerService derives elapsed time from `systemService.now()`, so tests with a fake clock should advance it via the `onTick` option.

## Development Workflow

1. Create library classes in normal Hosanna TypeScript source.
2. Define a `TTop` interface for each public SceneGraph surface; extend `HsSGNode<TTop>` or `HsSGTask<TTop>`.
3. Add `@node('Name', 'Group')` or `@taskNode('Name')` to each entry point.
4. Implement interface functions as public instance methods; implement `run()` for tasks.
5. Read/write public state through `this.top`.
6. Run `npm run generate` to refresh browser mocks.
7. Run focused web tests against `CreateObject('roSGNode', '<Name>')` or the `runLibraryTask`/`mountLibraryNode` harness.
8. Run Roku compile to inspect generated XML/BRS output.
9. Build the component library package.
10. Test the packaged library from a plain Roku sample channel.

Recommended focused checks while developing:

```bash
npx vitest run path/to/library-node.test.ts
npm run generate
npm run build:roku
```

From the monorepo root, validate generator changes with `node scripts/monorepo.mjs check tools` and lint rule changes with `node scripts/monorepo.mjs check eslint-plugin`.

## Testing Strategy

Test at three levels.

Compiler tests verify that decorated TypeScript produces the expected XML/BRS wrapper files. These tests should cover basic nodes, task nodes, fields, functions, source script links, runtime script links, injection, duplicate names, invalid bases, invalid field types, and unsupported function exposure.

Browser tests verify that generated mocks behave like Roku from the consumer's point of view:

```ts
registerNodeLibraryMocks();

const analytics = CreateObject('roSGNode', 'VendorAnalytics');
analytics.writeKey = 'dev';
analytics.track('launch', {});
expect(analytics.lastEvent.name).toBe('launch');
```

Task tests should verify `control = Run`, `args`, `output`, success, timeout, and timer ticking.

Package tests should use a plain Roku app that does not import the library source. The sample channel should instantiate nodes by name, set fields, call functions, observe task output, and confirm the `.pkg` boundary is correct.

## Diagnostics

The transpiler and linter reject or warn on unsupported patterns:

- Duplicate generated node names.
- `@taskNode` with a non-`Task` XML base in the MVP.
- `@node` with a base other than `Node` or `Group` (no browser emulation).
- Top-interface members named after built-in SceneGraph members or the wrapper contract (`render`, `visible`, `callFunc`, `setField`, ...) — the transpiler rejects them; `npm run generate` warns and skips them in the web mocks.
- `@field` with an unsupported or unmappable XML type.
- `@nodeFunction` on private, static, constructor, or unsupported methods.
- `@sgTop` or `@sgContextNode` outside `@node` or `@taskNode` classes.
- Invalid decorator arguments.

These diagnostics exist in the shared toolchain rather than as project-local scripts, so vendors get the same behavior in compiler output, editor linting, and CI.

## Packaging And Distribution

The vendor-facing artifact is a Roku component library `.pkg`. Consumers should depend on the package, not copied generated XML/BRS source.

Recommended distribution policy:

- Publish versioned `.pkg` artifacts.
- Document public node names, fields, functions, and task outputs.
- Treat generated source as build output.
- Do not distribute source zips unless the license explicitly allows it.
- Keep semantic versioning tied to the SceneGraph API surface.

This packaging model supports commercial distribution, but it is not hard IP protection. Roku package distribution and license terms reduce accidental source redistribution; they do not make generated code impossible to inspect.

## Consumer Integration

A consuming Roku app should treat the library like any other component library:

```brightscript
analytics = CreateObject("roSGNode", "VendorAnalytics")
analytics.writeKey = "prod"
analytics.callFunc("identify", "user-123", { plan: "premium" })
analytics.callFunc("track", "screen_view", { screen: "home" })
```

For task APIs:

```brightscript
task = CreateObject("roSGNode", "VendorAnalyticsTask")
task.observeField("output", "onAnalyticsTaskOutput")
task.args = {
  url: "https://example.com/events",
  payload: { event: "launch" },
}
task.control = "Run"
```

Document whether consumers should create one long-lived regular node, create short-lived task nodes per operation, or use a regular node that internally creates task nodes for background work.

## Versioning Guidance

Breaking changes:

- Renaming a generated node.
- Removing a field or function.
- Changing a field type.
- Changing task `args` or `output` shape incompatibly.
- Changing lifecycle timing in a way consumers can observe.

Non-breaking changes:

- Adding a new optional field.
- Adding a new function.
- Adding keys to an associative-array output while preserving existing keys.
- Fixing internal behavior without changing public SceneGraph contracts.

Use a changelog that speaks in Roku component terms, not only TypeScript terms. Consumers care about node names, fields, functions, task args, and task outputs.

## MVP Boundaries

The MVP is intentionally narrow:

- Headless/library SDK nodes first.
- Normal SceneGraph child-node APIs are supported.
- Hosanna declarative view composition is not part of the generated library model.
- The current broad Hosanna runtime may be linked initially.
- A lighter runtime core is a follow-up.
- Custom task base classes are not part of the MVP; use `Task`.
- Source packaging restrictions are licensing and distribution policy, not a hard security boundary.

These constraints keep the first release useful for vendors while preserving a clear path to smaller runtime bundles and richer component models later.
