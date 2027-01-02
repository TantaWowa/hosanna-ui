# Roku Solid projects on SceneGraph 1.3

This is an opt-in prototype. It reads the unmodified TypeScript and TSX in an external [Roku rsg-sdk v2.20.0 checkout](https://gitlab.com/rokudev/rsg-sdk/-/tree/v2.20.0/examples) and emits conventional BrightScript and XML with HSC. It does not add a JavaScript engine to the channel. Existing Hosanna apps and the [single-anchor command](../solid-anchors/README.md) retain their original paths.

## Reproduce the build

Use Node 24.17 or newer in the 24.x series with the usual HSC access. Run from this worktree.

```sh
npm ci
npm run monorepo:bootstrap
git clone --depth 1 --branch v2.20.0 https://gitlab.com/rokudev/rsg-sdk.git ../rsg-sdk
git -C ../rsg-sdk rev-parse HEAD
node test/solid-catalog/build.mjs ../rsg-sdk --list
node test/solid-catalog/build.mjs ../rsg-sdk showcase flex-grid/cowboy-tv flex-grid/helloworld
node test/solid-catalog/build.mjs ../rsg-sdk
```

The pinned SDK commit is `a2e44aae8b2b214572fd700a053f9537a293df68`. The builder reads the sources and assets directly. It does not install the example apps’ dependencies or execute their build hooks. After changing tools, rebuild with `npm --prefix packages/tools run build`. The builder uses the HSC version pinned in the [root manifest](../../package.json).

Each target has its own new working directory, ZIP and JSON report in `test-results/solid-catalog/` or the directory specified by `SOLID_OUTPUT`. A slash in a target name becomes a dash in output filenames. A failed build returns nonzero. Use a fresh output folder when collecting evidence to prevent stale ZIPs from being mistaken for successful builds.

### HSC 2.4.2 build check

Run this offline subset after bootstrap with the SDK revision above.

```sh
export SOLID_OUTPUT="$(mktemp -d)"
node test/solid-catalog/build.mjs ../rsg-sdk baseline-app dynamic-component key-handler \
  anchor-node extends-example flex-grid/helloworld focusable-group \
  focus-boundary-sg-components focus-boundary-sg-tree brightscript-only
npm --prefix packages/tools test -- src/generation/solid/project.test.ts
```

On 2 January 2027, all ten targets packaged. At `a9a5c042`, three packaged and HSC reported 39 unsafe operations across the other seven. The table counts each HS-1163 occurrence once.

| Target | Before | After |
| --- | ---: | ---: |
| dynamic-component | 5 | 0 |
| key-handler | 5 | 0 |
| anchor-node | 2 | 0 |
| extends-example | 1 | 0 |
| flex-grid/helloworld | 4 | 0 |
| focusable-group | 15 | 0 |
| focus-boundary-sg-components | 7 | 0 |
| baseline-app and focus-boundary-sg-tree | 0 | 0 |

`brightscript-only` is the tenth target and bypasses HSC. All ten generated anchors across the nine Solid apps passed strict XML parsing before and after HSC inserted their 40 script references. Every script resolved inside its ZIP. The nine HSC maps contained the generated TypeScript sources and stayed outside the ZIPs. A separate control reading `value().count` from `createSignal<any>()` still failed with HS-1163. This check covers packaging only. Runtime and visual behavior need separate preview and device runs.

For standalone projects, the generator reads the application's installed Roku SDK types. The catalog can also use the matching declarations in Tools' development dependencies. With a packed CLI, install the SDK packages your app imports in the app itself. Local type-only modules stay under the source directory and do not enter the runtime file list. The generator uses TypeScript's intermediate maps to recover types for the lowered calls and callbacks. The staged HSC maps identify the generated TypeScript. The local TSX sidecars extend that chain for supported expressions.

### Replay standalone screens in Edge

Build a fresh catalog with the pinned checkout above. Keep that checkout and the catalog outside Git.

```sh
export SOLID_OUTPUT="$(mktemp -d)"
node test/solid-catalog/build.mjs ../rsg-sdk baseline-app key-handler dynamic-component
node test/solid-catalog/preview.mjs ../rsg-sdk
node packages/tools/dist/cli.js preview "$SOLID_OUTPUT/dynamic-component.zip"
```

The [focused check](preview.mjs) opens the ZIPs directly in Microsoft Edge, blocks external requests and verifies that local maps stay out of the channel. It uses the following checkpoints from an Ultra 4850X running Roku OS 16.0.4 at 1920×1080. Use Device Deck for an exclusive reservation on `ms` before repeating the hardware run and return the device home and release it in cleanup.

| ZIP | Keys | Expected observations |
| --- | --- | --- |
| `baseline-app` | Launch and relaunch | Baseline App above Roku RSG. The 100 and 80 pixel labels meet at y=550, with the full stack centered on y=540. |
| `key-handler` | Right, Down, Select, Play, Right, Left, Play, Left, Play, Right | Modifier, Inner, Inner, Outer, Outer, Modifier, Outer, Outer, Outer, Modifier. Play cycles the modifier filter. Reload clears the last event. |
| `dynamic-component` | Down, Right, Select, Select, Left, Select, Up, Select, Select, Select | Focus enters the intrinsic section. Props change in place and switching types removes the previous node. The router then visits Settings, About and Home. |

Use Space for Play and Enter for Select. The [four-stack regression](../brs-preview/conformance/vertical-layout.mjs) verifies the shared layout on both browser paths. These observations cover the listed interactions. The measured Ultra background differed from the browser background. This check does not establish typography or motion parity.

For a breakpoint, follow the [staged debug recipe](../../website/docs/solid-standalone.md#pause-in-your-tsx). The builder copies local `.ts.map` files beside the package identities referenced by the HSC map. The replay verifies an actual pause at `dynamic-node.tsx` line 33, column 13, inspects the live key and focus, and resumes to variant B. It calls the anchor's generated `hsDisposeAnchor` twice and mounts a new instance in the same session. A write to the old key handler must leave the callback silent. The next live key must fire on the new instance. The test also removes only the TSX sidecars in a separate temporary copy and verifies generated TypeScript fallback. The original ZIPs and external sources stay untouched.

### Replay an existing Scene and standalone FlexGrid

Keep the same SDK revision and build outside the checkout. Use the two ZIP stems to select these checks.

```sh
export SOLID_OUTPUT="$(mktemp -d)"
node test/solid-catalog/build.mjs ../rsg-sdk anchor-node flex-grid/helloworld
node test/solid-catalog/preview.mjs ../rsg-sdk anchor-node flex-grid-helloworld
```

The replay checks the required `@roku-sdk/rsg-ts:defineAnchorNode` and `@roku-sdk/flex-grid:defineFlexGrid` adapters, compares each unpacked ZIP with its staged files and verifies local TSX sources. In the staged anchor it pauses at `view-one.tsx` line 55, column 25, inspects the latest input and button focus, then resumes to count 1. For manual steps see [Send input to a running Scene](../../website/docs/solid-standalone.md#send-input-to-a-running-scene).

The Ultra 4850X reference used OS 16.0.4 at 1920×1080 and SDK v2.20.0 revision `a2e44aae8b2b214572fd700a053f9537a293df68`. Launch with `sample=Launch`. In the table, `input(id)` means a subsequent `/input?contentId=id`. Compare the same ZIP on each target and keep captures and packages out of Git.

| Example and measured ZIP SHA-256 | Inputs | Settled result |
| --- | --- | --- |
| `anchor-node` · `407567dc387b941f7487a7a390a2340349e995f1c185bdb6938f620ddb15594b` | Select, input(sendDataButton), Select twice, input(exampleButtonGroup), Select, Down, Select, input(sendDataButton), Select | The first counter goes from 0 to 2. Removing that view and mounting the second gives a new counter that goes from 0 to 1. |
| `flex-grid-helloworld` · `f6531336c14df566eac541ac90cc59ba010f755153828a7d5aa16f22b885817a` | Right, Down, input(helloWorldApp), Down, Up, Select, Up | The upper-left cell visits (0,0), (0,1), (1,0), (1,0), (2,0), (1,0), (1,0), (0,1). The browser check reads all 30 visible labels at each step. |

The [device event regression](../brs-preview/device-events.mjs) isolates port lifetime and callback order from the examples. On the Ultra, the first and second inputs reached the original and replacement ports respectively. Detaching discarded the third. Rebinding delivered the fourth once. An independent probe saw the Scene observer, Task result and one-shot Timer in that order on three inputs. This establishes callback order only. Button icon, text and inactive background differences remain visible.

### Try an external Solid project

Use a trusted, local project with one entry at `src/index.ts` or `src/index.tsx` and one Scene declared in XML. After the bootstrap above, run

```sh
export SOLID_OUTPUT="$(mktemp -d)"
node test/solid-catalog/build.mjs ../rsg-sdk --app ../my-roku-project
```

The harness writes `external-app.json`, `external-app.zip` and a staging directory. The JSON lists reachable source files and required adapters. Retain the directory to inspect `src/solid/app`, the emitted BrightScript and source maps. The conventional launcher supplies input delivery and a launch beacon. Append `--app-launch-beacon` if the application already signals `AppLaunchComplete` after its first screen loads.

Stage the app's own XML and BrightScript in `src/compiled-components` or `pkg/components`. The harness includes images, fonts and data from their usual `pkg` folders. It does not run the upstream build, reproduce the project's manifest, copy arbitrary root files or provision service credentials. Inspect any native components and data before deploying. Keep private sources, configuration, archives and recordings outside the framework repository.

### Inspect generation

To inspect only the generation step, run

```sh
node packages/tools/dist/cli.js generate:solid ../rsg-sdk/examples/showcase/src/index.ts --project --outDir src-generated/solid-showcase
```

Inspect `solid-project.json` for inputs, emitted modules, registered anchors, required adapters and named gaps. The output folder should be dedicated to this project. The project command generates files, while the catalog builder supplies the HSC configuration, example assets, SceneGraph host and manifest. The development harness is local to this worktree.

## What runs where

- `packages/tools/src/generation/solid/` resolves reachable local imports, reads anchor declarations, converts JSX to factories and lifts reactive properties into readers. It leaves async functions, awaits and Promise reactions in TypeScript for HSC. It preserves the original example files. Application startup is based on statically discovered registrations. Arbitrary SDK build hooks and module loading are outside this experiment.
- `src/hosanna-solid/` owns the opt-in reactive graph, properties, SceneGraph bindings, focus, dynamic libraries, timers, grids, slideshows, resources and device adapters. The graph runs independently of the Hosanna UI renderer. The standard renderer and its render loop are unchanged.
- `src/hosanna-bridge-targets/roku/solid/HsSolidFetch.*` performs read-only package and HTTPS text transfers on a Task. There is no synchronous wait for a network response in the render callback.
- This folder owns the app build harness. The examples supply the original Scenes, XML, BrightScript controls and assets. The host forwards launch inputs, signals launch and watches for exit. Where an example omits a channel icon or splash, the harness uses the SDK Baseline assets. The original BrightScript control Scene runs inside the same host.
- The generated channel allows BrightScript, XML, assets and selected data files. Its manifest uses `rsg_version=1.3` and contains no `ts_path`. The harness uses the installed compiler unchanged.

### Async projects

`generate:solid --project` marks projects using async syntax, promises, resources or fetch with `hosanna:async` in `solid-project.json`. The catalog builder applies the reported `transpileOptions` (`enableAsyncAwait` and `deferPromiseCallbacks`) and includes the SDK’s `HsPromise` and closure pool. Synchronous projects keep the compiler defaults.

A standalone anchor registers the [timer bridge](../../src/hosanna-bridge-targets/roku/solid/HsSolidAsync.brs.template) before mounting. HSC queues promise reactions and await continuations in the same interpreter. A one-shot SceneGraph Timer wakes the queue on demand and the anchor stops observing it on disposal. A pending resource can share one reaction across mounts. Changing keys or closing a screen detaches its listener. Code between awaits still runs synchronously. Keep blocking work in a Task.

To inspect this path, build `transition-showcase`, `flex-grid/plain-grid` and `runtime-showcase`. Compare `src/solid/app`, `hsconfig.json` and `channel/components/source_0.brs` in their staging directories. Check a synchronous build such as `baseline-app` for the absence of the timer bridge.

## Coverage on hardware

Roku Ultra 4850X, OS 16.0.4 build 853, 16 December 2026. The 27 device example directories produced 39 targets across their configurations. The HSC path compiled 36 apps plus one TSX library from 308 distinct reachable TSX files. One additional app and library use the SDK’s existing BrightScript. The separate stack decoder is Node software and is excluded from the device count.

The recorded procedure includes the following paths.

| Target | Remote interaction or observation |
| --- | --- |
| Showcase | Down twice, Right, OK, Down twice, OK. The Genre List selects Horror and the dialog reports item 3. |
| Cowboy TV | Wait for artwork, Down, Right twice, Down. Featured changes to The Last Ranch before the next shelf receives focus. |
| FlexGrid Hello World | Right twice, Down twice, Left. The second new row starts in its own column 0. |
| Master Sample | Wait for the HTTPS feed, Right, Down, OK. The item opens at Play. Playback was outside the proof. |
| Anchor Node | Increment in the first view, switch views and increment again. The second view observes shared count 2 and changes it to 3. |
| Pooled Item Row | Move eight cards, select and move back. The sample logs eight card creations. |
| Fetch Conformance | 23 of 24 checks passed. G1 groups missing browser globals. Several passing checks cover the presence of members only. |
| Boot exception variants | Three handler paths log their phase and simulated report. The late-registration control logs an exception before registration. A blank screen is intentional for the early failures. |
| DCL | Sideload both libraries, then the host. Load all four host/library combinations and unload the four views. Both libraries reached ready in both hosts. The SDK’s BrightScript host reports two failed statuses when it clears the library names on unload. The four views disappeared. Libraries cannot launch directly. |

Reserve a physical target through Device Deck before any device operation. Use the leased target for installation, remote input and capture. Release the lease even after failure. Do not select a device by a configured address alone.

## Application compatibility

- The opt-in adapter handles lazy props on function components, keyed `Show`, list children in layouts and content nodes, nested helpers and common destructured resource actions. The resource accessor exposes `loading`, `state`, `latest` and `error`. Changing the source or disposing the owner releases the previous listener. A refresh can keep the last successful value visible.
- Conditional declarations such as `const data = cached ? cached : await load()` call only the chosen branch. HSC generates a BrightScript state machine and keeps each call’s locals across suspension. Local declarations become closures at their declaration site. Put direct calls after the declaration. Arbitrary JavaScript evaluation order around an embedded await is outside this subset.
- Focus can be requested before the view mounts. A native node that gained focus gives it back to its anchor on cleanup. Grid handles support position changes and selection, and held keys repeat discrete steps until release, focus loss or disposal. Repeat timing is independent of animation.
- The Video and Audio adapters expose playback controls. Position and duration events use milliseconds while `seekTo` takes seconds. Device validation needs both remote input and a visible playback state. A silent recording cannot establish audio quality.

## Limits and next work

- The dynamic library host uses Roku’s [developer library identifiers](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-core-concepts-dcl). The analyzer rejects both `:dev` references for Store use. Published libraries require their assigned app IDs. The other 38 packages had zero analyzer errors. Warnings include monitoring, dialog beacons, billing and long generated lines. This is a prototype, with no Store certification claim.
- [roUtils.IsSameObject](https://developer.roku.com/dev/docs/routils) sets a Roku OS 15.0 floor for the identity path. Only the named Ultra was measured. The [memory monitor](https://developer.roku.com/dev/docs/ifappmemorymonitor) reads channel limits. The optional event hooks and Hermes heap display have no equivalent here.
- Ads and ChannelStore were exercised through their menus. No ad delivery, account action, purchase or payment was attempted. Runtime Showcase covers selected read-only services. Voice, registry, filesystem, crypto, lifecycle and tracing are incomplete or unavailable. Unsupported getters may raise a named diagnostic and some event subscriptions are inert. A successful launch does not imply every nested route works.
- The renderer supports a subset of Solid primitives, components, children, context, stores, focus and transitions. Dynamic lists can recreate their children. Smooth scrolling, shared external pools, per-template grid strategies, all keyboard/dialog variants, accessibility and rendering parity need further work. Color, focus, animation, input-repeat and geometry differences remain.
- HSC 1.61 supports selected awaits, catches and finite async generators. The adapter gives repeated block locals distinct names and converts a simple counted generator loop to a lazy `while` loop. More complex suspending loops, arbitrary thenables, async function expressions and awaits in `finally` remain outside the supported subset. The transport supports package files and HTTPS GET. Body and Blob handling are text-based. Request metadata does not implement browser networking policy. Typed array allocation in the heap demo uses ordinary arrays. There is no claim of Web API, JS heap or exception-stack parity.
- HSC handles synchronous local function declarations, mutations, forward references and shorthand captures. It can emit per-invocation records for mutable or hoisted bindings, including immutable values read by a hoisted helper. A compiler-owned record can still participate in a reference cycle. The Solid bindings, Fetch iterator and resources use the linter’s `allowSynchronousCaptures` option. After `npm ci`, older plugin versions warn on every captured write in these files. Run `npm run monorepo:bootstrap` to check them with the matching tools and linter.
- HSC 1.61 rejects some closures. The adapter splits self-referential initializers into a declaration and an assignment (HS-1116), converts nested async functions to arrows (HS-1035) and keeps a record for mutable or forward captures across async boundaries when HSC lacks a synchronous writer or forward reference (HS-1023, HS-1155). The adapter retains explicit `number` annotations on incremented or decremented locals and parameters. A deferred callback must run after assignment. Calling a converted async helper before its declaration is unsupported.
- A mutable scalar initialized with a number, string or boolean literal uses a SceneGraph field shared between anchor VMs. Other module state stays local to the VM. The context ID counter, alias expansion and split module-level destructuring are separate adaptations. The catalog leaves `strictObjectEquality` off.
- Effects are root-owned, child subscriptions and observers are detached on cleanup, and pooled views retain scoped roots until disposal. The prototype does not borrow a frame arena for long-lived application closures. Queued callbacks, unused response objects, timers, external pool ownership and library unloads need a longer lifetime study. The heap pass only confirms the first allocation phase. A useful next spike is repeated mount, navigation and teardown on a low-memory Roku with retained node counts, memory trends and dropped-frame measurements.
