# Hosanna UI

Hosanna UI is an Apache-2.0 TypeScript framework for Roku. Its browser emulator runs the same app during development and testing. This repository contains the framework, Hosanna Tools (`hst`), ESLint rules, shared API metadata and developer extensions.

Start with the [app starters](templates/README.md) for a new project. To contribute to the framework or tools, see [Contributing](CONTRIBUTING.md) and the [monorepo guide](docs/monorepo.md).

## Licensing

Use Hosanna UI in commercial and closed-source Roku apps under
[Apache 2.0](LICENSE). Give recipients the license and applicable
[attribution notices](NOTICE). If you change framework files, mark your
changes. The [starter code](templates/LICENSE) and
[standalone examples](docs/examples/LICENSE) use MIT. Assets and dependencies
retain their own terms.

See the [licensing FAQ](https://tantawowa.github.io/hosanna-ui/docs/the-basics-pricing-and-licensing)
for packaging guidance and the [brand guidelines](TRADEMARKS.md) for naming forks.

## Install in an application

Read the [documentation website](https://tantawowa.github.io/hosanna-ui/).
Its source lives in [`website/`](website/); see [website development](docs/website.md).

The framework is distributed through npm under Apache-2.0. Run these commands
in your application to install the toolchain and prepare the SDK source links.

```sh
npm install --save-dev --save-exact --include=optional @tantawowa/hosanna-ui@2.8.1 @tantawowa/hosanna-tools@5.4.4 @tantawowa/hosanna-eslint-plugin@2.2.0 @tantawowa/hsc@2.4.2
npx hst sdk:install
npx hsc --version
```

In the app starter, [add Hosanna SolidJS](https://tantawowa.github.io/hosanna-ui/docs/solid-install)
with `npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.1`.
One install supports the BrightScript host and experimental Roku Hermes.

Commit `package.json` and `package-lock.json`. On a fresh checkout, run `npm ci`
followed by `npx hst sdk:install`. These npm files own the framework, tools and
compiler versions. `npm ci` installs the matching compiler binary for macOS or
glibc Linux on x64 or ARM64. `hst` connects the installed SDK to the existing
`hosanna-ui/` and `src/hosanna-*` paths.

Run `npx hst doctor` to check the installed toolchain. `npx hst doctor --fix`
repairs a missing or mismatched compiler using the project's declared and locked
version. Package version selection does not require `hosanna.json`; application and build
configuration remain in their own files.

No compiler license key is required. The compiler has its own release cycle
and license. Check the terms shipped with your installed version of `@tantawowa/hsc`.

Existing applications use the [npm migration guide](docs/npm-migration.md).
Rebuild the Roku host and its code libraries together. HSC 2.4.2 keeps
core ABI 2 and adds string conversion helpers to `hs_bridge_core.brs`.

## Requirements

- Node.js 24.17.0, matching `.nvmrc`
- npm
- Python and standard Unix tooling for support scripts

## Framework Commands

```bash
npm ci
npm run monorepo:bootstrap
npm run generate
npm run lint
npm test
npm run test:sanity
```

`npm test` is the interactive and regular-CI framework path. It validates
consumer dependency metadata, then runs `npm run generate` before Vitest. Direct
`npx vitest run ...` commands should be preceded by `npm run generate` when
generated metadata may be stale.

`hosanna-consumer-dependencies.json` is the versioned contract for packages
that host applications must provide when compiling or running this SDK. Keep
its versions aligned with `package.json`; use `dependencies` for shipped
runtime or host-integration requirements and `devDependencies` only for
consumer compile-time types. `npm run validate:consumer-dependencies` parses
shipped source imports and declaration-file type references, recognizes Node
builtins and Hosanna aliases, checks the narrow documented
optional/integration exceptions, and evaluates the real inherited selection
rules for the npm SDK. Contract package names must be
valid npm registry names and versions must be satisfiable registry semver
versions or ranges; local paths, URLs, Git dependencies, workspace specs, npm
aliases, and tags are intentionally rejected. Add a new framework dependency
to the contract in the same change that first imports or integrates it.

The import audit scans tracked framework source under `src`. It deliberately
does not scan gitignored `src-generated`: those files are regenerated from
tracked Hosanna source and contain only generated Hosanna aliases and relative
imports. Any generator change that introduces an external package must declare
that package through its tracked source or integration contract.

General application development, build and packaging commands belong to host
projects and are orchestrated by `hst`.

## What Lives Here

- `src/hosanna-ui`: framework views, controls, layout, state, animation, debugging utilities
- `src/hosanna-list`: list and collection view framework code
- `src/hosanna-bridge-*`: shared, Roku and browser emulator bridge implementations
- `src/hosanna-game`: reusable 2D/game runtime pieces
- `assets`: canonical framework assets only, such as fonts and generic control/runtime images
- `templates`: app, MVVM app, game, source-library and component-library starters; see [starter maintenance](templates/README.md)

The [rigs app](rigs/) exercises framework behavior through its public API. Run app commands from a generated starter or from `rigs/`.

Control and localization notes: [VerticalText](docs/vertical-text.md), [locales and reading direction](docs/locales-and-reading-direction.md).

Playback authentication: [Roku device attestation and DRM credentials](docs/roku-device-attestation.md).

## Toolchain Ownership

- `packages/tools`: `hst`, project generation, Roku/browser run orchestration, debugger, MCP
- `@tantawowa/hsc`: separately distributed TypeScript to BrightScript compiler for Roku
- `packages/eslint-plugin`: Hosanna ESLint rules
- `packages/supported-apis`: shared diagnostic/API metadata, also published for the compiler
- `extensions/vscode`: VS Code extension
- `extensions/browser`: browser developer tools

Do not add project-local wrapper scripts for toolchain policy. Put compiler, linter, project generation, and launch behavior in the owning package or compiler repository, then validate this framework through tests here and an appropriate host project.

## Deterministic UI test runtime

Application-owned Vitest integration suites are launched through `@tantawowa/hosanna-tools/testing`. This framework supplies only the test-mode command-plane contract: an exact `testRunId` in debugger registration, `GetTestStatus` readiness, stable hierarchy fields for visibility, focusability, focus, bounds, and safe primitive state, and per-launch debugger host/port overrides so an owned browser or physical Roku connects to the exact reserved test runtime. Those overrides require `hsTestMode` and are ignored by production builds. Test mode does not bypass normal application behavior.

The canonical AI authoring workflow is [.agents/skills/write-hosanna-ui-tests/SKILL.md](.agents/skills/write-hosanna-ui-tests/SKILL.md). It uses MCP only while discovering and driving a live app, then commits normal deterministic TypeScript tests—never replay recordings or an AI-dependent test runtime. The reusable Hosanna Tools reporter can combine ordinary Vitest results with named proof captures containing screenshots and inspected UI state, plus an optional evidence-only WebM of the complete owned browser run, giving host applications a consistent HTML/JSON acceptance report without placing a runner in this framework.

## Roku and browser runtime validation

Validate runtime changes with focused framework tests and the `rigs/`
application or a real host app using `hst run`. Physical Roku sessions require a
Device Deck reservation. Browser validation uses the Roku emulator.

For on-device browsing experiments, [stage a separate Hermes developer build](docs/roku-hermes.md)
with `hst roku:hermes`. It runs the UI in JavaScript and keeps the existing
BrightScript Tasks. Regular Roku builds continue to use HSC.

## Roku Render Loop Selection

Roku host apps choose the framework main loop at compile time with the boolean Hosanna Compiler build flag `ROKU_RENDER_LOOP_EVENT`.

```json
{
  "buildFlags": {
    "ROKU_RENDER_LOOP_EVENT": false,
    "ROKU_RENDER_LOOP_MAIN_THREAD": false
  }
}
```

`false` preserves the Timer-driven render-frame loop. `true` compiles the event-driven loop. Host Roku projects should copy `src/hosanna-bridge-targets/roku/main.brs` from their installed Hosanna UI framework to `source/main.brs` and include `src/hosanna-bridge-targets/roku/**/*.ts` in their Roku `hsconfig` so the framework entrypoint and runner emit into the Roku app.

The experimental `ROKU_RENDER_LOOP_MAIN_THREAD: true` flag takes precedence over
`ROKU_RENDER_LOOP_EVENT`. It constructs and initializes the app on Main and calls
`hs_app_tick()` directly. `HosannaMainThreadScene` owns the visual tree and only
relays native key events through a field; it imports no Hosanna scripts. Main
dispatches key events, system events, and observed node fields through its message
port. Background Tasks retain their worker context.

This experiment requires Hosanna compiler 1.50.0 or newer. Callable node
observers use Main's port when `__hs_main_thread_port` is set. The host
must package `hs_bridge_core.brs`, `hs_bridge_reflection.brs`, and
`hs_bridge_data.brs` in `source/`, skip its Scene tick Timer in this mode, and
calculate elapsed time in `hs_app_tick()` rather than assuming a fixed frame rate.
Keep the flag disabled for the existing event and timer modes. Performance gains
have not been established. Intermediate rendering flashes remain a known
limitation of this experimental mode.

Apps that need custom native Roku event management can extend `RokuMainLoopRunner` in a module file and expose an app-namespaced no-module entrypoint that constructs the subclass:

```typescript
// hs:no-module
import { CustomMainLoopRunner } from './CustomMainLoopRunner';

function custom_runMainLoop(launchArgs: object): void {
  hs_native_roku('hs_core_init()');

  const runner = new CustomMainLoopRunner(launchArgs);
  runner.start();
}
```

That app-owned entrypoint can then be called from `main.brs`:

```brightscript
sub Main(launchArgs as object)
    custom_runMainLoop(launchArgs)
end sub
```

Custom entrypoints should call `hs_core_init()` before constructing the subclass, because generated runner classes use Hosanna core helpers in the main scope. The custom runner should override `configureLoop(context)` to create and subscribe extra native objects once, and `onUnknownEvent(msg, context, msgType)` to consume only messages Hosanna does not handle. The framework still handles screen close, `mainCommand`, input, text-to-speech, and device-info events first.
