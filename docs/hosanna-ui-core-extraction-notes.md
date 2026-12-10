# Hosanna UI Core Extraction Notes

## Context

Hosanna UI, Hosanna Game, and standalone platform entries share a real core runtime that is not currently packaged as a single explicit unit. This surfaced while making the Roku game runtime work with remote debug and runtime stats.

`HsDate` is part of that core. It backs JavaScript `Date` behavior in Roku-transpiled code, including generated calls such as `hs_getStaticMemberByClassName("HsDate", "now")()`. Standalone builds must include and register it; treating it as an optional app/UI dependency causes runtime crashes when generated code resolves the static member but the class was not included.

## Pain Points

- Core runtime dependencies are manually listed per hsconfig. `platforms/hsconfig-roku-game.json` had `AppUtils`, `TimerService`, `Promises`, and `decorators`, but initially missed `hs-date.ts`.
- Transpiler-lowered JavaScript APIs create hidden source requirements. `Date.now()` can become `HsDate.now()` even when the TypeScript file does not import `HsDate`.
- Generated class/static-member lookup fails late. Missing core classes can pass TypeScript and build, then crash on Roku as a non-function from `hs_getStaticMemberByClassName`.
- Core native components are mixed with app debug tooling. The `WebSocketClient` BRS/XML component is required by the remote debug protocol and must be copied as a static runtime asset for standalone game mode.
- Remote debug protocol, websocket transport, MCP payloads, and UI hierarchy/debugger features are coupled in the current Hosanna UI debugger area. Standalone game mode needs the transport/protocol without the full Hosanna UI app, view tree, or SceneGraph app shell.
- Asset bundle support is partly core and partly UI. The game runtime currently needs asset bundle task/path/types, but not the full UI asset manager or app lifecycle.
- Runtime services are split by target but not described as a core package: timers, promises, system service ticking, date/time, CreateObject-backed primitives, and core SG/BRS type surfaces all need a declared minimum set.
- Some Roku-safe node operations are compiler-sensitive. For example, direct `observeFieldScoped(..., port)` in the game main path caused a generator parse failure, so standalone core APIs need tested patterns for BRS/XML node use.

## Desired Core Boundary

Create an explicit `hosanna-ui-core` or equivalent internal package/profile that includes:

- `AppUtils`
- `TimerService`
- `HsPromise` / promise-port support
- decorators required by generated/runtime code
- `HsDate` and date/time helpers required by JS `Date` lowering
- core `sg-api` types and CreateObject-compatible primitives
- core system services such as `RokuSystemService`
- remote debug transport primitives, including the `WebSocketClient` static component files
- small protocol-only debug types that do not depend on Hosanna UI views or SceneGraph app shell

Standalone targets such as `hosanna-game` should consume that core profile rather than hand-picking files.

## Validation Requirements

- Add a build-time check that every target using generated static class lookup includes required core classes such as `HsDate`.
- Add a Roku game smoke test that exercises `Date.now()` or `HsDate.now()` in generated BrightScript.
- Confirm static core components are copied in every target that enables remote debug.
- Keep MCP/debug payload tests separate from UI hierarchy tests so standalone runtimes can validate protocol support without importing Hosanna UI.
