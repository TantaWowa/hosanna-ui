# Agent Notes

## Git Branch Naming

Agents may create sensible, semantic feature branch names when a task needs a
branch or worktree. Do not include `codex`, `codex/`, `codex-`, or any other
automatic agent prefix in branch names.

## Repository Role

Hosanna UI targets Roku only. Its browser runtime emulates Roku for development and testing; it is not a separate application platform. This boundary applies to runtime source, bridge implementations, dependencies, packaging, device presets, launch paths, tests and documentation. Do not restore Apple, Android, Tizen, webOS, car or watch implementations. Physical Roku sessions use Device Deck reservations.

Root `src/` is the Hosanna UI framework source, including its Roku and browser
bridges. Add or change framework behavior in those owners, never in a rig.

`rigs/` is one private, independently runnable test application. Its screens
are small, concentrated tests that reproduce or prove app-visible Hosanna
functionality through the same public framework API used by a real app. It
contains only those proof screens and the minimum app configuration, reachable
assets, and app-owned hosts needed to launch them on Roku or the browser emulator.
`rigs/` is not framework source and is excluded from the published npm SDK.

When a rig exposes a framework defect, keep the reproduction in `rigs/`, make
the fix in root `src/`, the owning toolchain package, or the separate compiler
repository, then use the rig and its regression journey as proof. A rig must not implement
reusable framework logic, patch the framework locally, add a compiler or host
workaround, or provide an alternate platform implementation. Public examples,
product-like demonstrations, games, Luna/Wow showcases, and client application
samples remain outside this repository.

`templates/` is the explicit starter-project exception: a complete media app, game,
source library and component library projects maintained here and bundled into
Hosanna Tools. They consume the public npm SDK. Keep reusable runtime behavior in
the framework or its owning package, and validate instantiated starters rather
than adding generated output or dependencies to the template sources.
The app starter may include the small, attributed media and artwork needed for
its menu, browsing, details and playback flow. Keep sample-launcher dependencies
and unrelated showcase bundles outside the templates.

`test/rigs/` owns automation and semantic journeys against the
top-level `rigs/` app. It must not contain another runnable app or depend on an
external samples checkout. Other deterministic test-only hosts under
`test/**/app` remain valid when their focused contract cannot use the shared
rig app.

## Commands

Framework validation commands:

```bash
npm run generate
npm run lint
npm test
npm run test:sanity
```

There should be no general-purpose root `npm run dev`, `npm run build`,
or `npm run roku:*`
commands. Run the app-owned commands from `rigs/`, for example with
`npm --prefix rigs run ...`. Narrow root test commands may invoke the rigs or a
focused app under `test/**/app`. Build/run orchestration belongs to `packages/tools`; root monorepo commands
coordinate package installation, validation and releases.

## Runtime source boundary

Keep the Roku implementation and the shared SceneGraph/BrightScript emulation
code required by the browser. Browser emulator implementations live under
`src/hosanna-bridge-targets/web`; shared API definitions live under
`src/hosanna-bridge-targets/common`. Trace consumers before removing a file.

Independent Apple and Android applications belong in their application
repositories. Their hosts, runtime implementations, JavaScript engines and native
build tooling do not belong in Hosanna UI.

## Assets

Framework-owned assets under `src` are limited to canonical runtime/control
assets: fonts, generic control/focus/icons/video images, and small fallback
images. `rigs/` may contain only assets reachable from its registered proofs or
required by its Roku/browser hosts. Minimal deterministic assets and app
config for focused hosts may live under `test/**/app`. Client sample assets,
game bundles, Luna/Wow artwork, unused menu art, and public launch assets do not
belong in this repository.

The sole framework-owned `public/` exception is `public/device-chrome/v1/**`: original, development-only Roku preview overlays served from the installed SDK. They must not be imported into an application, copied to an application's root `public/`, or included in production output.

## Monorepo ownership

| Concern | Owner |
|---------|-------|
| `hst`, code generation, Roku/browser run orchestration, debugger, MCP | `packages/tools` |
| TypeScript to BrightScript compiler / `hsc` | Separate compiler distributed as `@tantawowa/hsc` on npm |
| ESLint rules / `@tantawowa/hosanna-eslint-plugin` | `packages/eslint-plugin` |
| Shared diagnostic/API metadata | `packages/supported-apis` |
| VS Code extension | `extensions/vscode` |
| Browser developer tools | `extensions/browser` |
| Public documentation site | `website` |

Keep these implementation owners separate inside the repository. Keep compiler
source in its own repository. Preserve Apache-2.0 for the framework and tools,
MIT for starter and example code, and separate asset notices. Each imported
package retains its own lockfile, dependencies and release version. Use
`npm run monorepo:install` and `npm run monorepo:check` for package validation.
After root `npm ci`, `npm run monorepo:bootstrap` builds the core packages,
installs the built tools tarball into root dependencies, and links the candidate
linter and API metadata. Root `npm ci` restores published versions.
See `docs/monorepo.md` for releases and imports.

`website/` is the independently installed Docusaurus site. Its documentation
assets and generated API reference are website-owned and excluded from the npm
SDK. Keep root `docs/` for repository guidance. Use the website's own lint,
typecheck, documentation validation and build commands; see `docs/website.md`.

## PR Readiness

For framework-only changes, run:

1. `npm run lint`
2. `npm test`

For imported package changes, run its lint, build, tests and package command via
`node scripts/monorepo.mjs check <id>` and `node scripts/monorepo.mjs pack <id>`.
For package changes that affect framework consumers, bootstrap the local
toolchain and run framework lint and tests. Use
`node scripts/monorepo.mjs plan --root --base=<sha> --head=<sha>` to inspect
framework, regression and performance selection. Isolated extension,
documentation and package-test changes use their owning package checks.
Root monorepo CI/release changes also require
`npm run test:monorepo` and the affected package checks.

For changes that affect generated metadata, run `npm run generate` first. For runtime changes, also validate the affected Roku or web consumer path in `rigs/` with the relevant `hst run` command.

## CI regression scope

Keep pull-request regression work change-scoped. Use `npm run regressions:plan -- --base=<ref> --head=<ref>` to inspect the repository-owned dry plan, and `npm run regressions:run -- --base=<ref> --head=<ref>` to execute it. Reserve the unconditional `test:framework-regressions:ci` bundle for scheduled or manually dispatched full validation.

Routine PRs use the fast browser plan, including PRs labeled `ci:fast` after
opening. Preview it with `npm run regressions:plan -- --fast --base=<ref> --head=<ref>`.
Runtime changes run the launch smoke and changed browser journeys. Changed journey
files measured above five minutes run nightly and appear in the PR plan summary. The full
journey and Web benchmark suites run nightly or by manual Nightly Build dispatch.
PR browser shards run on separate machines. The build, scoped contracts and Web
benchmark start after the proof and scope check. The `ci:fast` budget is 12
minutes per active framework job. Performance-sensitive changes still require
review of the PR benchmark.

Parallel self-hosted jobs must allocate exclusive ports and similar machine-local resources per concurrent job. Browser shards cannot collide with each other or another runner. Add or update a CI wiring contract that proves unrelated changes skip an expensive suite, relevant changes select it, and concurrent allocations cannot collide before widening a pull-request workflow.

## Coding Notes

- See [Roku input clock](docs/roku-input-clock.md) when changing a Scene host, timer or tickable.
  Keep the clock opt-in. Screens using ordinary Hosanna APIs need no manual frame requests.
- Use `undefined` for absent optional values; avoid `null` unless an existing API requires it.
- Use `-1` for invalid indexes where BrightScript parity matters.
- Keep shared framework code behind the Roku/browser bridge APIs. Runtime-specific fixes belong in the matching implementation.
- Keep linter policy checks in `packages/eslint-plugin` and compiler checks in the separate compiler repository. Do not add one-off guard scripts at the framework root.
- `src-generated/` is generated and gitignored.

## Compiler-defined flags

Use Hosanna build flags such as `__DEV__`, `__PROD__`, and `__ROKU__` only
in flag-only `if` conditions that the compiler can prune. For example,
`if (__ROKU__) { runRokuCode(); }` is valid; `return __ROKU__`,
`const isRoku = __ROKU__`, and `if (__ROKU__ && runtimeValue)` are invalid.
Nest runtime conditions inside the flag branch, and use a separate
`if (!__ROKU__)` for the opposite branch instead of `else`. Do not probe flags
with `typeof`, add `globalThis` existence/default fallbacks, or catch a missing
flag in production code. Configure the owning build or test runtime when a
flag is missing. The linter enforces this through
`@hosanna-eslint/no-runtime-conditional-compilation`.

Vitest supplies its flags in `setupTests.ts`. Reproduce import feedback through
that configured runtime before changing initialization.
