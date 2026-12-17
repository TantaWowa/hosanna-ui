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

The pinned SDK commit is `a2e44aae8b2b214572fd700a053f9537a293df68`. The builder reads the sources and assets directly. It does not install the example apps’ dependencies or execute their build hooks. After changing tools, rebuild with `npm --prefix packages/tools run build`. HSC 1.58.0 compiles the generated project.

Each target has its own new working directory, ZIP and JSON report in `test-results/solid-catalog/` or the directory specified by `SOLID_OUTPUT`. A slash in a target name becomes a dash in output filenames. A failed build returns nonzero. Use a fresh output folder when collecting evidence to prevent stale ZIPs from being mistaken for successful builds.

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

- `packages/tools/src/generation/solid/` resolves reachable local imports, reads anchor declarations, converts JSX to factories, lifts reactive properties into readers and lowers a limited set of async functions into continuations. It preserves the original example files. Application startup is based on statically discovered registrations. Arbitrary SDK build hooks and module loading are outside this experiment.
- `src/hosanna-solid/` owns the opt-in reactive graph, properties, SceneGraph bindings, focus, dynamic libraries, timers, grids, slideshows, resources and device adapters. The graph runs independently of the Hosanna UI renderer. The standard renderer and its render loop are unchanged.
- `src/hosanna-bridge-targets/roku/solid/HsSolidFetch.*` performs read-only package and HTTPS text transfers on a Task. There is no synchronous wait for a network response in the render callback.
- This folder owns the app build harness. The examples supply the original Scenes, XML, BrightScript controls and assets. The host forwards launch inputs, signals launch and watches for exit. Where an example omits a channel icon or splash, the harness uses the SDK Baseline assets. The original BrightScript control Scene runs inside the same host.
- The generated channel allows BrightScript, XML, assets and selected data files. Its manifest uses `rsg_version=1.3` and contains no `ts_path`. The proprietary compiler is consumed as installed. Its source has not been modified.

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
- Conditional declarations such as `const data = cached ? cached : await load()` call only the chosen branch. The adapter uses continuations and explicit capture records. Local declarations become closures at their declaration site. Put direct calls after the declaration. Arbitrary JavaScript evaluation order around an embedded await is outside this subset.
- Focus can be requested before the view mounts. A native node that gained focus gives it back to its anchor on cleanup. Grid handles support position changes and selection, and held keys repeat discrete steps until release, focus loss or disposal. Repeat timing is independent of animation.
- The Video and Audio adapters expose playback controls. Position and duration events use milliseconds while `seekTo` takes seconds. Device validation needs both remote input and a visible playback state. A silent recording cannot establish audio quality.

## Limits and next work

- The dynamic library host uses Roku’s [developer library identifiers](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-core-concepts-dcl). The analyzer rejects both `:dev` references for Store use. Published libraries require their assigned app IDs. The other 38 packages had zero analyzer errors. Warnings include monitoring, dialog beacons, billing and long generated lines. This is a prototype, with no Store certification claim.
- [roUtils.IsSameObject](https://developer.roku.com/dev/docs/routils) sets a Roku OS 15.0 floor for the identity path. Only the named Ultra was measured. The [memory monitor](https://developer.roku.com/dev/docs/ifappmemorymonitor) reads channel limits. The optional event hooks and Hermes heap display have no equivalent here.
- Ads and ChannelStore were exercised through their menus. No ad delivery, account action, purchase or payment was attempted. Runtime Showcase covers selected read-only services. Voice, registry, filesystem, crypto, lifecycle and tracing are incomplete or unavailable. Unsupported getters may raise a named diagnostic and some event subscriptions are inert. A successful launch does not imply every nested route works.
- The renderer supports a subset of Solid primitives, components, children, context, stores, focus and transitions. Dynamic lists can recreate their children. Smooth scrolling, shared external pools, per-template grid strategies, all keyboard/dialog variants, accessibility and rendering parity need further work. Color, focus, animation, input-repeat and geometry differences remain.
- The continuation queue covers selected awaits and catches. It omits async generators and lacks general promise or streaming semantics. The transport supports package files and HTTPS GET. Body and Blob handling are text-based. Request metadata does not implement browser networking policy. Typed array allocation in the heap demo uses ordinary arrays. There is no claim of Web API, JS heap or exception-stack parity.
- Captured mutable variables use explicit cells because HSC snapshots primitive captures. HSC callback objects need closure-aware calls. Module scalar sharing between anchors uses SceneGraph fields. A module-level postfix increment emitted a comparison in BrightScript, so the adapter updates context IDs through a local record. HSC also needed explicit local alias expansion and split module-level destructuring. Those are compiler improvement candidates.
- Effects are root-owned, child subscriptions and observers are detached on cleanup, and pooled views retain scoped roots until disposal. The prototype does not borrow a frame arena for long-lived application closures. Queued callbacks, unused response objects, timers, external pool ownership and library unloads need a longer lifetime study. The heap pass only confirms the first allocation phase. A useful next spike is repeated mount, navigation and teardown on a low-memory Roku with retained node counts, memory trends and dropped-frame measurements.
