# Roku Library Publishing: Component Libraries and Code Libraries

Status: in implementation — phases 2, 3, 4(v0), 6 landed; device spike artifacts ready (blocked on device); phase 5 (code libraries) not started
Related: [roku-component-library.md](../roku-component-library.md), [hosanna-ui-core-extraction-notes.md](../hosanna-ui-core-extraction-notes.md)

## Implementation Status (2026-06-10)

| Piece | State | Where |
|---|---|---|
| Emulation contract alignment (run(), state machine, scheduled start, settlement-is-exit, task-scope service bridging) | ✅ done | `hosanna-tools/src/generation/node-library-generator.ts`; integration tests `src/hosanna-ui-examples/node-library/node-library.test.ts` |
| `HsSGNode<TTop>`/`HsSGTask<TTop>` author bases | ✅ done | `src/hosanna-bridge-lib/node-library.ts` |
| `runLibraryTask`/`mountLibraryNode` harness | ✅ done | `src/hosanna-bridge-targets/web/sg/node-library-harness.ts` |
| Group/Task base restriction | ✅ done | transpiler `NodeLibraryGenerator` diagnostic + tools emitter |
| hosanna-core profile (`includeHosannaCore`, `hosannaCoreFiles`) | ✅ done | transpiler `config-utils.ts` (`DEFAULT_HOSANNA_CORE_FILES`) |
| Completeness check (HS-1135, lowering-injected classes; Error for standalone/core targets, Warning otherwise) | ✅ done | transpiler `CoreCompletenessCheck.ts` |
| Publish mode v0 (`libraryMode: 'standalone'`, manifest emission, layout fix, no app-shell templates) | ✅ done | transpiler `HsConfig`/`NodeLibraryGenerator`/`RokuSourceGenerator` |
| `hst complib:package` / `complib:serve` | ✅ done | `hosanna-tools/src/support-tools/complib.ts` |
| Sample vendor library built+packaged end to end | ✅ done | `platforms/hsconfig-roku-complib.json` → `npm run roku:complib:package` |
| Device checklist verification | ⏸ artifacts ready, needs ROKU_HOST/ROKU_PASSWORD | Component library and Roku consumer |
| Code libraries (module prefixing, `hs_lib_init`, `hs_registerReflectionData`, ABI key, m.global key prefixing/audit) | ❌ not started | phase 5 below |

**Publish mode v0 model:** closure computation is deferred — a library is its own *project* (a dedicated hsconfig whose `files` are the lib sources plus `includeHosannaCore`), so "everything in the program" *is* the closure and the existing scope-all script imports are already correct. Walking the import graph out of a big app repo remains a later optimization.

## Goal

Hosanna has three pillars to demonstrate:

1. Roku apps.
2. Games (in progress; shares the core-runtime prerequisite below).
3. Shared Roku libraries authored in TypeScript (this proposal).

Pillar 3 splits into **two delivery mechanisms**, sharing one publish pipeline:

| | Component library | Code library |
|---|---|---|
| Artifact | Roku component library zip (dev) / signed `.pkg` (prod) | Folder of `.brs` files the consumer copies into their project |
| Loaded | At runtime via `ComponentLibrary` node | At build time via `<script>` imports / source folder |
| API boundary | SceneGraph nodes: fields, functions, task args/output | BrightScript classes/functions (transpiled Hosanna modules) |
| Typical use | Vendor SDK: analytics, auth, entitlement, ad helpers | Orchestrator class driving nodes; logic for main or task threads |
| hosanna-core | **Embedded** (one copy per library zip) | **Peer dependency** (never embedded) |
| Scope model | Each lib component's scope contains only the lib's own scripts | Lands in the consumer's scopes (main source scope, tasks, components) |
| Namespacing | Moot at function level (scope isolation); `m.global` keys must be lib-prefixed | Generated module names auto-prefixed; user classes dev-namespaced; `m.global` keys lib-prefixed |

We deliberately do **not** solve cross-package dedup / "mixing" (sharing one runtime between a Hosanna app and Hosanna libs at compile time). Duplication is accepted at publish time, per library. The diamond problem (two code libraries wanting different core versions) is the consumer's to resolve: pick one core that satisfies all libs; init asserts compatibility at runtime.

## Current State (what already exists)

- `@node` / `@taskNode` decorated classes generate `<NodeName>.xml` + wrapper `<NodeName>.brs` (`hosanna-transpiler/src/node-library/NodeLibraryGenerator.ts`), with diagnostics, task `run()` plumbing, and function tunnels.
- Browser mocks: `hosanna-tools` `generateNodeLibraryMocks` → `registerNodeLibraryMocks()` — the web half of dev mode works.
- Generated node XML uses `xmlScriptTemplates` with `scope: ['all']`: `RokuSourceGenerator.executeRokuPlatformFinish` injects a `<script>` tag for **every file in the program**. Fine for in-app dev mode; disqualifying for publishing.
- Transpiled output wraps every source file in a module closure: `hs_core_module_create("AppUtils_1")` with global accessor `__hs_m_AppUtils_1()`. Class names do not become global functions.
- Core init (`hs_bridge_core.brs`) pulls metadata from exactly two **global virtual provider functions**:
  - `hs_getReflectionData()` → `{ hierarchy, constructors, enums, modules }` stashed into `m.__hs_class_registry`, `m.__hs_class_constructors`, `m.__hs_enums`, `m.__hs_modules`.
  - `hs_getBuildData()` → path roots.
  Reflection keys support a `"path,ClassName"` disambiguation format already.
- All registry state lives in `GetGlobalAA()` = the scope's `m`. Each component instance / thread is its own universe; the only shared surface is `m.global` (and the scene).
- The hosanna-core boundary is already specced in [hosanna-ui-core-extraction-notes.md](../hosanna-ui-core-extraction-notes.md) (AppUtils, TimerService, Promises, decorators, HsDate, sg-api primitives, system services, debug transport). It came out of the game runtime work — pillars 2 and 3 share this prerequisite.

## Roku Platform Facts

Verified against Roku docs (ComponentLibrary node reference):

- A component library is packaged like a channel: manifest (`rsg_version`), `components/` tree. Dev = plain zip; production = signed `.pkg`. Inside the library, `pkg:` URIs resolve to the **library's own root** — self-containment comes for free.
- Host loads it with a `ComponentLibrary` node (`uri`, `loadStatus`: none/loading/ready/failed) and instantiates nodes namespaced by the node's `id`: `CreateObject("roSGNode", "VendorLib:VendorAnalytics")`. Inside the library, components reference each other by bare name (verify at runtime — spike item).
- Unsigned libs must be served over HTTPS for published channels (HTTP OK sideloaded); signed libs sharing the channel's devid may use HTTP. Libraries cannot be published to the Streaming Store — vendors host them.
- No `main.brs` — a library is never an executable; only the host has an entry point.
- RAF: the documented restriction is that RAF cannot be **delivered via** a ComponentLibrary. Whether lib-scope scripts can declare `Library "Roku_Ads.brs"` (firmware-resolved) is unverified — spike item. Note regardless: the host's RAF instance cannot be passed to a lib node through node fields (intrinsic objects don't survive field serialization), so an ad SDK either declares RAF in its own scope or keeps RAF calls host-side.
- BrightScript function scope is per component scope: duplicate copies of the runtime in the app and N component libraries coexist. The collision surfaces are `m.global` keys and (for code libraries only) global function names within a shared scope.

## Design

### Build modes

**In-app dev mode** (exists, needs layout cleanup): nodes generated inside a host Hosanna app, XML referencing `CompName/CompName.brs` plus the app's shared transpiled files (`scope: ['all']` is acceptable here). Interactive debugging on device; browser via the existing web mocks. Target layout: per-node subfolder rather than flat `components/hosanna/generated/`.

**Publish mode** (new): `libraryMode: 'standalone'` in hsconfig (or `hst complib build`). Self-contained output:

```text
vendor-lib.zip
├── manifest                          # rsg_version, lib metadata, version
├── components/
│   ├── VendorAnalytics.xml           # scripts: own brs + ../hosanna-core/*.brs
│   ├── VendorAnalytics/
│   │   ├── VendorAnalytics.brs       # generated wrapper
│   │   └── VendorAnalyticsImpl.brs   # transpiled class + import closure
│   ├── VendorAnalyticsTask.xml
│   ├── VendorAnalyticsTask/…
│   └── hosanna-core/                 # ONE shared copy per library zip
```

Duplication granularity is **per library, not per node**: all node XMLs in a zip script-import the same shared core files. (Roku still compiles scripts per component scope at runtime, so memory duplicates per node type either way — but package size and maintenance don't have to.)

Mechanically this is a scope policy, not new compiler architecture:

1. Compute the **import closure** from each `@node` / `@taskNode` entry class.
2. Union with the hosanna-core profile (explicit named file list — see prerequisite below).
3. Emit only those files; rewrite script imports to lib-relative `pkg:` paths; emit manifest.
4. The existing per-file scope tagging (`isTaggedInScope`) is the mechanism; publish mode constrains it instead of `['all']`.

Closure trap (already flagged in the core-extraction notes): transpiler lowering creates hidden deps invisible to the TS import graph — `Date.now()` → `HsDate.now()` via `hs_getStaticMemberByClassName`. The closure walker must account for lowering-injected runtime symbols; a build-time completeness check ("every target using static class lookup includes HsDate et al.") is the safety net.

**Code library publish** (`libraryMode: 'code'`, implemented): plain module `.brs` files a consumer copies into their own scopes. Key design refinement discovered during implementation: **prefixed-embedded core instead of core-as-peer for modules**. Module names (and `__hs_m_*` accessors) are prefixed with `libraryName`, so a code library can EMBED its transpiled core-profile modules without colliding with the consumer's — eliminating the cross-build module-numbering problem entirely (per-build counters never need to match because nothing is shared at module level). Only the `hs_*` runtime layer (`hs_bridge_core.brs`) is a peer: exactly one copy per scope, supplied by the Hosanna host app or imported once by a plain consumer. The library emits `<libraryName>_hs_lib_init()` (push-registers reflection via `hs_registerReflectionData`, idempotent, ABI-checked) instead of the global `hs_getReflectionData`/`hs_getBuildData`, and a consumer README. `@node`/`@taskNode` classes are rejected in code mode (build those as a standalone component library). No ropm integration; consumers manage installation and the single-runtime-copy rule themselves.

### Metadata registration protocol (the `hs_lib_init` design)

Problem: both metadata providers are single global functions today. A code library shipping its own `hs_getReflectionData` into a scope that already has one is a duplicate-function compile error. Fix: invert pull to push.

1. **Core API**: `hs_registerReflectionData(libName, data)` — merges `{hierarchy, constructors, enums, modules}` into the scope registries. Idempotent via `m.__hs_libs_registered[libName]`. Warns on key conflicts. Reflection keys for library classes use lib-prefixed paths (the existing `"path,ClassName"` format), making collisions structurally avoidable. **(implemented in hs_bridge_core.brs)**
2. **ABI version key**: core sets `m.__hs_core_abi = <n>`. Library init asserts a compatible core at runtime and fails loud, instead of failing weird.
3. **Generated lib init**: publish mode emits `<libname>_hs_lib_init()` instead of the global provider:
   - if core is not initialized in this scope, initialize it (component-library case: core is embedded; code-library case: core is a peer the consumer already imported — assert it exists);
   - then `hs_registerReflectionData("<libname>", <data>)`.
4. **Module name prefixing**: the per-build numeric suffixes (`AppUtils_1`, `__hs_m_AppUtils_1()`) are not unique across separately built artifacts. Publish mode must auto-prefix generated module names and accessors (`vendorlib__AppUtils_1`). This is the one namespace developers *cannot* manage themselves; it is mechanical toolchain work.
5. **App builds unchanged** for now: the app keeps its `hs_getReflectionData` pull path; optionally migrates later to being just another contributor through the same push API.

Init ergonomics: the code-library pattern is an orchestrator class or main/background-thread logic, so the consumer imports the lib's scripts into the scopes they chose and calls `<libname>_hs_lib_init()` once at the top of that scope (start of `main()`, task init). Optional nicety, not a requirement: lazy one-line guards on generated public entry points. For component libraries none of this is consumer-visible — the generated wrapper's `init()` handles it inside the lib's own scope.

### Global state rules

- `GetGlobalAA()` is the scope's `m`: every transpiled singleton (IOC container, TimerService) is per-scope on Roku. Isolation is the default.
- The only shared surface is `m.global` / scene. Rule for **both** mechanisms: any `m.global` key or scene-level state written by library or core code is prefixed with the library name at generation time. The audit is a small grep of core for `m.global` writes.
- Flip side to document: nodes in the same library do not share singletons implicitly (unlike web, where the IOC container is process-global). Intra-library sharing goes through node fields, `callFunc`, or lib-prefixed `m.global` keys. The "regular node internally creating task nodes" pattern must be written with this in mind.

### Web emulation

Vitest and the browser emulator use the JS bridge. The generator already emits per-node wrapper classes (`WebSGNode`/`WebSGTask` backed) registered via `registerWebSgNodeFactory` — `CreateObject('roSGNode', name)` resolves the kind at generation time, no runtime sniffing.

**Blessed base types: `Group` and `Task` only.** Arbitrary `extendsNode` values would require a web fake per Roku base type. Group covers both headless SDK state and visual child composition (an unparented Group is near-free on Roku); Task covers threaded work. `@node` validates its base accordingly.

**Task lifecycle contract** (must match Roku semantics observable by consumers):

1. `control = Run` schedules `run()` on a macrotask — never synchronously — matching Roku's thread-start timing. `state` → `"run"`.
2. **Settlement is exit.** `run()` returns a value or an `HsPromise`. While pending, the wrapper drives a tick pump (`timerService._tick(16)` on an interval; fake-timer-compatible in tests) so `createPortPromise`/timeout paths progress. On settle: write `output`, `state = "done"`, stop the pump. On Roku the function returning is the thread ending — same contract, no new primitive.
3. `control = Stop` → stop the pump, `state = "stop"`, no output write. Neither platform can abort a busy task; long-running tasks cooperatively check `control` on both.
4. Run-forever tasks (observe-and-loop) are **out of MVP scope**; an explicit `exit()` (Roku no-op / web pump-stop) is the future escape hatch if needed.

**Test/sim DX**: harness helpers so running a node "as mounted" is one line:

```ts
const output = await runLibraryTask('VendorAnalyticsTask', { url: '/events', payload });
mountLibraryNode('VendorAnalytics', { writeKey: 'dev' });
```

`runLibraryTask` creates the node, sets `args`, sets `control = Run`, drives ticks until `state` is `done`/`stop` (throws on timeout), and returns `output`.

**Known drift to fix**: the transpiler's `NodeLibraryGenerator` requires `run()` and sets `m.top.functionName = "run"`, but the hosanna-tools mock generator still invokes `start(args)` synchronously and assigns the raw return (possibly an unsettled promise) to `output`, without ticking. The two emitters must share one contract: `run()`, scheduled, promise-aware, state machine as above.

### Prerequisite: hosanna-core profile

Replace hand-picked per-hsconfig file lists with an explicit, named `hosanna-core` profile in the transpiler/hsconfig (spec: the core-extraction notes). Publish mode unions it into every closure; the game runtime consumes the same profile. Includes the build-time completeness check for lowering-injected classes.

## Spike Checklist — DEVICE-VERIFIED 2026-06-10 (Roku Ultra, OS 15.3.4)

Recorded with a plain SceneGraph consumer channel. For a runnable consumer, see the [component-library starter](../../templates/component-library/README.md). All checks **PASS**, including the real transpiled `hosanna-vendor-lib.zip`:

- [x] Library loads via `ComponentLibrary`; host instantiates `libId:NodeName`; fields/functions/task output work across the boundary.
- [x] Bare-name cross-references inside the lib resolve (regular node creating a sibling lib node without the host's `id:` prefix).
- [x] `Library "Roku_Ads.brs"` inside lib component scope compiles AND `Roku_Ads()` returns a live object at runtime — **requires `bs_libs_required=roku_ads_lib` in the library manifest**.
- [x] Task-thread `GetGlobalAA()` is its own scope (per-scope model confirmed).
- [x] `pkg:` script URIs inside the lib resolve to the lib root, including nested folders (the shared hosanna-core layout works).
- [x] `m.global` IS shared with the host — the key-prefixing rule is mandatory, not theoretical.
- [x] Three libs loaded side by side (two hand-built + the transpiled Hosanna lib): no interference.
- [x] **Full pipeline on device**: `hosanna-vendor-lib.zip` (hsc standalone + hst complib:package) loads from a plain channel; `HosannaVendorLib:VendorAnalytics` instantiates, `callFunc("track", ...)` round-trips through transpiled code, fields read back correctly.

### Device-discovered requirements (all fixed in the toolchain)

1. **`sg_component_libs_provided=<LibraryName>`** is mandatory in the library manifest — without it the ComponentLibrary loader rejects the package *silently* (loadStatus=failed, nothing on the 8085 console). Emitted by the transpiler's standalone manifest.
2. **`bs_libs_required=roku_ads_lib`** in the library manifest is required for `Library "Roku_Ads.brs"` in lib scope (same rule as channels).
3. **Generated wrappers must call `instance.constructor()`** after the builder — the global builder passthrough skips field initializers, crashing with "Interface not a member" (&hf3) on first member access. Fixed in NodeLibraryGenerator (order: build → constructor → top → start, matching web mocks).
4. Roku caches failed ComponentLibrary fetches per URL — cache-bust (new port/path) when iterating on a dev server.

### Code-library consumer smoke + m.global audit — CLOSED

Device-verified 2026-06-11 (Roku Ultra, plain BrightScript channel): the spike consumer imports a generated code library (`npm run roku:codelib:build` → `platforms/roku-codelib/out`), calls `HosannaCodeLib_hs_lib_init()`, and constructs `GreetingService` via `hs_getClassByName` with a cross-module call — codeLibInit/codeLibResolve/codeLibClassUse all PASS. The smoke caught a real emitter bug (reflection modules-dict keys were unprefixed file basenames; fixed in hosanna-compiler#213 — needs a 1.30.1 release for stock toolchains).

m.global audit: no library-shipped code (hs core runtime, core profile, contract files, samples) reads or writes the SceneGraph `m.global` node; all hosanna state lives on the thread-local `GetGlobalAA()` under `__hs_*` keys, which is scope-private. Vendor-authored library code remains responsible for prefixing any m.global keys it chooses to write.

### Promise settlement on device — CLOSED (hosanna-compiler#211)

The Roku task wrapper now mirrors the web settlement-is-exit contract: a pending `HsPromise` holds the task thread open while the wrapper ticks systemService + timerService until it settles; fulfilled values unwrap to `output`, rejections log and skip the write. Wrappers also bootstrap their scope (hs core + reflection-created RokuSystemService/TimerService, container shared between render and task threads via component m) — fixing eager `@inject` resolution crashing at construction. Device-verified: `hosannaTaskSettled=PASS` with `@inject timerService` + a 50ms HsPromise through the published pipeline.

## Phased Plan

1. **Spike** — the checklist above. Highest-value next step; answers the unknowns empirically before any compiler work.
2. **Emulation contract alignment** — fix the `run()` vs `start()` drift between transpiler and tools emitters; implement the task state machine + tick pump in the web mock; add `runLibraryTask`/`mountLibraryNode` harness helpers; restrict bases to Group/Task in both emitters and lint. Independent of Roku packaging — can proceed in parallel with the spike.
3. **hosanna-core profile** — explicit file list in transpiler/hsconfig + completeness check. Shared win with the game pillar.
4. **Publish mode (component libraries)** — closure-scoped script imports, lib folder layout, manifest emission, module-name prefixing, `hs_lib_init` + `hs_registerReflectionData` + ABI key in core, `m.global` key prefixing.
5. **Code-library output** — same pipeline, alternate packaging: pruned namespaced modules, no XML/manifest, core-as-peer assertion, usage doc generation.
6. **`hst complib`** — zip packaging, local HTTP serving for the dev loop (consumer channel's `ComponentLibrary.uri` pointed at the dev machine), optional device signing for `.pkg` (document the vendor hosting/signing workflow rather than automating it, for MVP).
7. **Proof artifacts** — sample vendor SDK (VendorAnalytics pair) published as a zip and consumed by a plain BrightScript channel; sample code library (orchestrator class) consumed from a plain channel's main thread. Three-level test story (compiler tests / browser mock tests / packaged-consumer smoke test) wired into CI where possible.

## Open Questions

- RAF-in-lib-scope answer (spike) determines whether an ad-helper SDK is viable as a component library or must be a code library.
- Conflict policy when `hs_registerReflectionData` sees a duplicate key: warn-and-skip vs fail. Lean warn-and-skip with a debug-flag escalation.
- Whether app builds migrate to the push-registration API or keep the pull path indefinitely.
- How much of the signing/hosting workflow `hst` automates beyond the dev zip-over-HTTP loop.
