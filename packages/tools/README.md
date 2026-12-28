# hosanna-tools

This package lives in `packages/tools` in the Hosanna UI monorepo. It retains its
own package name, version, and lockfile. Run its development commands from this
directory; framework source remains at the repository root.

## Documentation

- **[MCP debugger](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/src/support-tools/mcp-server/README.md)** — `hst mcp:start`, debugger tools, commands by use case, examples, and RASP certification capture.
- **[Video capture](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/docs/video-capture.md)** — standalone, agent-driven, and test-run recording for Roku capture cards and browser emulator windows.
- **[Roku and browser emulation](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/docs/roku-browser-emulation.md)** — supported launch commands, device selection, and emulator configuration.
- **[docs/README.md](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/docs/README.md)** — index of docs in this repo (MCP + source-map note).
- **[Hosanna UI framework](https://github.com/TantaWowa/hosanna-ui/blob/main/docs/README.md)** for agentic debugging and framework documentation.

## To use the tool

Install Tools in each application and run its locked copy through `npx hst` or
npm scripts:

```bash
npm install --save-dev --save-exact @tantawowa/hosanna-tools@5.4.2
npx hst --help
```

A new application can be created with the bundled starter:

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.2 hst template:create my-app --template app
```

The starter installs the framework, tools and compiler dependencies and runs
its setup script. The app starter does not require `hosanna.json`; the game
starter retains an optional source-link override there. Package versions always
belong in the npm manifest and lockfile.

## Add a Solid screen

In the app starter, run `npm install -D --save-exact @tantawowa/hosanna-solid@0.1.1`. Follow
[Install Hosanna SolidJS](https://tantawowa.github.io/hosanna-ui/docs/solid-install)
to register a TSX screen in `hosanna.json`. Run `npm run setup` to generate
the host entry and `npm run build:roku` for BrightScript. The optional
`hst roku:hermes` command uses that build and the installed Roku SDK tooling
to stage a separate developer package.

## Install the framework

The framework is an npm dependency. Install it with the tools in each app:

```bash
npm install --save-dev --save-exact @tantawowa/hosanna-tools@5.4.2 @tantawowa/hosanna-ui@2.7.0 @tantawowa/hosanna-eslint-plugin@2.1.3 @tantawowa/hsc@2.4.0
npx hst sdk:install
```

Commit `package.json` and `package-lock.json`. A fresh checkout runs `npm ci`
followed by `npx hst sdk:install`. The command validates the installed package
and maintains these app paths:

```text
hosanna-ui -> node_modules/@tantawowa/hosanna-ui
src/hosanna-ui -> ../hosanna-ui/src/hosanna-ui
```

The other framework source folders use the same links. Existing `@hs-src`
imports, generated app files and compiler paths continue to work. Update the
framework with npm, then run `hst sdk:install` again. The command also reconciles
the framework's declared app dependencies. Use `--skip-consumer-dependencies`
when the app package manager has already installed them. Tools 5 requires
Vitest `>=3.2.0 <5`; update an older app test dependency during the npm upgrade.

For an app using the previous framework installer, install the npm packages
with `--ignore-scripts` first so old install hooks cannot run removed commands,
then run:

```bash
npm install --ignore-scripts --save-dev --save-exact @tantawowa/hosanna-tools@5.4.2 @tantawowa/hosanna-ui@2.7.0 @tantawowa/hosanna-eslint-plugin@2.1.3 @tantawowa/hsc@2.4.0
npx hst sdk:migrate --replace-existing
```

Migration removes the old framework version/source settings and private source
override, preserves compiler and app settings, and replaces the old SDK folder
with the npm compatibility link. The previous real SDK folder and its Git
history remain in `hosanna-ui.before-npm`. It requires explicit replacement
and refuses to discard changes in a Git checkout. Move or commit those changes first.
Migration also updates exact known install, update, generation and cleanup
scripts. Custom scripts that select a framework source or generate inside the
SDK must be updated manually before migration; the command names them before
changing files. A failed migration restores app configuration, dependency
manifests, links and the previous SDK folder. After migration, run `npm rebuild`
if dependencies need their install scripts.

For local framework development, use npm's normal local package support:

```bash
npm install --save-dev ../hosanna-ui
npx hst sdk:install
```

A declared dependency can also be redirected with `npm link`; the installer
resolves the linked package through the same npm path. To return to a release,
install the desired npm version and rerun `hst sdk:install`.

The application manifest and lockfile select the framework, tools and compiler.
`npm ci` installs `@tantawowa/hsc` and the matching native compiler; keep npm
optional dependencies enabled. Supported compiler hosts are macOS and
glibc-based Linux on x64 and arm64. Run `npx hsc --version` and `npx hst doctor`
to inspect the installation. No compiler license key is required. Check the terms
shipped with your installed compiler version.

### Licenses in Roku packages

For apps with an installed `@tantawowa/hosanna-ui` dependency, native Roku
builds, deployments from source, signing from source and component-library
packaging include the SDK's `LICENSE` and, when supplied, `NOTICE` at
`pkg:/assets/licenses/hosanna-ui/LICENSE.txt` and
`pkg:/assets/licenses/hosanna-ui/NOTICE.txt`. Provide recipients with readable
copies, for example through an app credits page or accompanying documentation.
Include any other notices required by your assets, dependencies and starter.
Check the final package if you use custom build scripts, run `hsc` directly,
or supply a prebuilt ZIP. HST leaves prebuilt ZIPs unchanged.

### Compiler installation

`hst doctor --fix` and `hst compiler:install` without a version repair the
project-selected compiler rather than upgrading it. An explicit
`hst compiler:install 2.4.0` saves the npm compiler dependency and updates the
lockfile. Review and commit manifest and lockfile changes together.

`hosanna.json` is optional project configuration for settings such as
`solid-entry`, `solid-extensions` and `symlink-extra-folders`. A legacy `transpiler-version` is a compatibility input
when no npm compiler dependency is declared. After moving the pin to npm,
remove that field.
Migrate old `bin/hsc` commands to `hsc` in npm scripts or `npx hsc` in a
terminal, then remove a version-only
legacy file; retain any overrides still used by the application. AppConfig,
build-config and HST/compiler project files remain separate. Developer compiler
wrappers and legacy binaries remain supported for existing contributor flows.

`config source`, `framework:update`, `framework:sync` and `framework:doctor`
were removed in tools 5. Framework delivery no longer uses Git clones, Keygen
source artifacts or private source overrides.

## Typed Solid screens

In an existing Hosanna app, add `"solid-entry": "solid/Counter.tsx"` to
`hosanna.json`. Keep the screen and its local modules under that folder.
Use the same dependency as the [SolidJS setup](#add-a-solid-screen).

```sh
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.1
npx hst sdk:install
```

Define the props that the screen needs in `solid/Counter.tsx`. The TSX
graph uses named imports from `@roku-sdk/solid` and extensionless relative
imports for local components. To enable other installed packages, follow
the [hosted extension example](https://tantawowa.github.io/hosanna-ui/docs/solid-extensions). Keep screen state inside
the component.

```tsx
import { createResource, createSignal, type Component } from '@roku-sdk/solid';

interface CounterProps {
  launchArgs: { contentId?: string };
  onKey: (handler: (key: string, pressed: boolean) => boolean) => void;
  dismiss: () => void;
  load: (count: number) => Promise<string>;
}

export const Counter: Component<CounterProps> = props => {
  const [count, setCount] = createSignal(0);
  const [title] = createResource(() => count() || false, value => props.load(value));
  props.onKey((key, pressed) => {
    if (!pressed) return false;
    if (key === 'ok') setCount(count() + 1);
    else if (key === 'back') props.dismiss();
    else return false;
    return true;
  });
  return <label text={title() ?? props.launchArgs.contentId ?? 'Ready'} />;
};
```

Run `npx hst generate:all --rootFolder ./src` or the starter's `npm run generate`.
Generation checks the TSX against the installed Roku JSX declarations and
emits a typed host import. In a Hosanna view, present the component through
the existing navigation controller. Here `loadTitle` is the app's request.

```ts
import { Counter } from '@hs-generated/solid/Counter';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import type { SolidScreenProps } from '@hs-src/hosanna-solid/host';

// Inside a view method
this.present(SolidScreen({
  component: (screen: SolidScreenProps) => Counter({ ...screen, load: loadTitle }),
}));
```

BaseApp supplies launch arguments, a single key handler and dismissal. Return
`true` to consume a key or `false` to pass it to Hosanna. Timers scheduled during
render or an effect use the app's TimerService and end with their owner.
Covering a screen preserves its state. Releasing it disposes the root and
disconnects pending resource results. Pass a request into `createResource`
from the app. A hosted screen does not install a fetch task. For screens
using `await`, `hst` enables HSC async support without deferring the app's
other promise callbacks.

For a page stack, install `@roku-sdk/navigation@2.20.0` as an exact dev
dependency. Use named imports for `ScreenControllerProvider` and
`ScreenControllerContext` inside a `RootFocusBoundary`. Each hosted provider
uses one Hosanna NavController. `pushScreen` keeps the previous page mounted
behind the next one. `popScreen` uncovers it, `setScreen` replaces the top
page and `resetScreen` clears the stack before showing the new page.
Use `FocusBoundary`, `useFocusable` and `useFocusActions` to move focus to
the new page and restore it on return. The focus boundary handles keys
first, then the screen's `onKey` and the surrounding Hosanna view.
`onPress` and `bubble` are also available.

### Hosted FlexGrid shelves

For standard shelves in a `SolidScreen`, install the matching grid types.
Use `@roku-sdk/flex-grid@3.5.0` in place of `2.20.0` for SDK examples that
resolve the grid to 3.x. Keep the other Roku packages at 2.20.0.

```sh
npm install --save-dev --save-exact @roku-sdk/flex-grid@2.20.0 @roku-sdk/rsg-ts@2.20.0 @roku-sdk/navigation@2.20.0
```

Keep the SDK's `createFlexGrid` or `defineFlexGrid` call. Supply a stable
`focusId` under `RootFocusBoundary`. A single Hosanna CollectionView handles
movement, scrolling and cell recycling. Fixed and floating axes, per-row
sizes, column counts and gaps, template selection, a single focus highlight,
loading rows, selection, extra keys and edge callbacks are supported.
Use `rows` or `updateRows` to deliver data and `jumpTo` to move the existing
handle. An undefined row displays loading cells. A loaded empty row is hidden.
A deferred jump waits for data unless `allowJumpOnEmpty` is set. Moving focus
with the remote cancels the pending jump. Use `setNumRows` to resize the grid.

Hosanna starts a held direction after **500 ms**. Requesting a different
`smoothScrollConfig.holdDelay` logs a warning in development. Production
builds strip console warnings and keep the same 500 ms threshold.
The grid maps `msPerStep` to the CollectionView fast scroll duration. Native easing and input timing
still apply. The Roku emulator supports fixed-size highlight tweens and
requires a physical Roku to check animated size changes.

Choose geometry and strategies at mount. Hosted grids reject nested grids
and key delegates, shared pools, buffer overrides, custom strategies, custom
plugins, multiple highlights, `captureKeyPress`, viewport debugging,
per-column widths, non-top alignment, `hideOnSmoothScroll`, custom easing and
imperative geometry changes. To use other SDK plugins or nested layouts, keep
the app on the standalone path.

For a custom SceneGraph host, `hsMount` from
`@hs-src/hosanna-solid/bindings` still returns a disposer. Standalone Roku
anchors use `generate:solid` or `generate:solid --project`.

After a clean `npm ci`, run the starter's `npm run setup` to restore SDK
links and regenerate the screen. The usual browser and Roku builds consume
the generated files. Remove `solid-entry` and the host import, then run
`npm run setup` again to remove the screen outputs and optional SDK link.

## Embedding as a library

Hosanna Tools can also be imported by app build chains. The CLI remains available as `hst`, but package imports are library-safe and do not parse CLI arguments or call `process.exit` during import. Public wrappers for process-oriented commands use no-exit mode where supported, so API callers receive structured results or thrown errors instead of forced process termination.

```ts
import { buildConfig, capture, compiler, env, generate, roku, secrets } from '@tantawowa/hosanna-tools';

await generate.all({
  rootFolder: './src',
  generatedFolder: './src-generated',
  mode: 'runtime',
});

await buildConfig.resolve({
  env: 'dev',
  platform: 'roku',
  out: 'assets/meta/build-config.json',
});

await compiler.install({ version: '2.4.0' });
await roku.package({ env: 'prod', prebuild: 'npm run roku:build:prod' });

const recording = await capture.start({ platform: 'roku', videoDevice: 'USB Video' });
// Drive the app manually, through MCP, or through another automation API.
await recording.stop();
```

Common build-script replacements:

| CLI command | Programmatic API |
| --- | --- |
| `npx hst generate:all --rootFolder ./src` | `await generate.all({ rootFolder: './src' })` |
| `npx hst generate:clean` | `await generate.clean()` |
| `npx hst build-config:resolve --env dev --platform roku --out assets/meta/build-config.json` | `await buildConfig.resolve({ env: 'dev', platform: 'roku', out: 'assets/meta/build-config.json' })` |
| `npx hst compiler:install 2.4.0` | `await compiler.install({ version: '2.4.0' })` |
| `npx hst roku:package --env prod --prebuild 'npm run roku:build:prod'` | `await roku.package({ env: 'prod', prebuild: 'npm run roku:build:prod' })` |
| `npx hst capture roku --video-device 'USB Video'` | `await capture.start({ platform: 'roku', videoDevice: 'USB Video' })` |
| `npx hst secrets:check` | `await secrets.check({ cwd: process.cwd() })` |
| `npx hst env check` | `await env.check({ cwd: process.cwd() })` |
| `npx hst doctor` | `await env.check({ cwd: process.cwd() })` |
| `npx hst doctor --fix` | `await env.check({ cwd: process.cwd(), fix: true })` |

Long-running APIs such as `dev.run`, `debugger.start`, `mcp.start`, and RASP-owned certification capture workflows keep the same operational behavior as the corresponding CLI commands: they start services, attach to debuggers, or wait for user/session activity. `mcp.start` and `dev.run` are wired for programmatic no-exit behavior through the top-level API.

### Temporary emulator files

The development `webFileSystemServerPlugin` mirrors temporary emulator files in
memory. Browser writes must come from the server's own origin. Each server keeps
separate storage, with a 16 MiB limit per write, 128 MiB total storage, and 4,096
file entries. Deleting temporary files releases that capacity. Cross-origin media
reads remain available for device playback. Bind development servers to loopback
unless devices on a trusted local network need access.

### Installable Roku browser emulator

`hosannaPwaPlugin` is a build-only Vite plugin for the browser emulator shell. The
host application supplies its identity, artwork, launch selection, offline page,
and network-only routes; Hosanna Tools emits the manifest, registration module,
versioned service worker, and validated icon copies.

```ts
import { hosannaPwaPlugin } from '@tantawowa/hosanna-tools/vite';

hosannaPwaPlugin({
  manifest: {
    id: '/',
    name: 'Example',
    shortName: 'Example',
    startUrl: '/?app=example&expression=tv',
    scope: '/',
    backgroundColor: '#ffffff',
    themeColor: '#123456',
    icons: [{
      src: '/pwa-icons/icon-512.png',
      source: 'platforms/web/icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    }],
  },
  serviceWorker: {
    offlineFallback: { url: '/offline.html', source: 'platforms/web/offline.html' },
    networkOnly: ['/api', '/assets/meta/'],
  },
});
```

Navigation remains network-first and falls back only to the supplied offline
page. Streaming media and configured API/runtime paths are never cached. Only
the exact content-hashed static outputs in the current Vite bundle use the
runtime cache.

## Precompiled AppConfig and static asset bundles

Projects enable the compiler in `.hosanna-tools/run.json`. Normal `hst run` and
`hst build` plans then compile before starting or packaging the target:

```json
{
  "defaults": {
    "appConfigCompiler": {
      "enabled": true,
      "shapeDelivery": "bundled",
      "fontDelivery": "bundled",
      "bundleOutputDir": "public/asset-bundles",
      "assetUrlRoot": "/asset-bundles",
      "staticBundleManifest": "asset-bundles/static-bundles.json"
    }
  }
}
```

`staticBundleManifest` is optional. It adds scoped image, mask, JSON, media, or
other project-owned assets to the same precompile step:

```json
{
  "schemaVersion": 1,
  "bundles": [
    {
      "bundleId": "sample-home",
      "cacheBundleId": "sample-shared",
      "sourceDir": "sample-assets",
      "assets": [
        "content/home.json",
        "images/hero.jpg",
        {
          "source": "images/mask.png",
          "fileName": "masks/home.png",
          "required": true
        }
      ]
    }
  ]
}
```

Paths are relative to the manifest. `assetsFile` may replace or supplement the
inline `assets` array; it accepts either an array or an object containing an
`assets` array. Existing descriptor-shaped source lists are accepted by using
each entry's `fileName` as its source.

Generated descriptors use `sha256:<digest>` versions derived from asset
contents, keys, required flags, bundle/cache ids, and optional revisions.
Descriptors that share a `cacheBundleId` also share one aggregate version, so
loading a second scoped descriptor cannot invalidate assets retained by the
first.
Compiler ledgers remove stale owned files. Missing required sources fail before
the application starts; optional missing sources are omitted. Re-running the
command preserves byte-identical output and does not rewrite unchanged files.

Useful commands:

```bash
npx hst app-config:compile --expression tv --platform web \
  --static-bundle-manifest asset-bundles/static-bundles.json
npx hst run browser dev emulator --rebuild-app-config
npx hst app-config:clean --expression tv --platform web \
  --static-bundle-manifest asset-bundles/static-bundles.json
```

## Develop Hosanna Tools

From the monorepo root, prepare the package and run its checks:

```sh
node scripts/monorepo.mjs prepare tools
node scripts/monorepo.mjs check tools
```

Run `node packages/tools/dist/cli.js --help` to inspect the local build.

## Releasing

See [RELEASE.md](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/RELEASE.md) for the full release process.

Quick reference:
```bash
npm run release -- patch --dry-run
npm run release -- minor --dry-run
npm run release -- major --dry-run
```

The wrapper delegates to the root monorepo release command. Publication uses the
central `monorepo-release.yml` workflow using this package's npm trusted publisher. See [RELEASE.md](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/RELEASE.md) for the configuration and validation
requirements.

# Hosanna Tools CLI

Hosanna Tools is a comprehensive CLI toolset for the Hosanna framework that provides commands for development, building, deployment, and CI/CD operations.

## CLI Command Groups

The CLI commands are organized into logical groups using colon-separated namespacing:

### Development Commands

Hosanna launches native Roku or Roku emulated in the browser. Other platform launchers have been removed. Physical Roku device sessions must be reserved through Device Deck before deployment.

- `run` — Start Roku or its browser emulator. Bare interactive runs show the supported destinations.
- `launch roku` — Restart an installed Roku channel through ECP without building or installing.
- `build` — Prepare Roku or browser output without starting it.
- `target:list` — List the Roku emulator and physical Roku devices.
- `dev:start` — Start the Roku browser emulator development server and generator.
- `debugger:start` — Start the shared command debugger.

```bash
hst run
hst run --last
hst run roku dev device --device 192.0.2.50
hst run roku dev emulator
hst run browser dev emulator
hst build roku dev device
hst target:list --json
hst launch roku --app-id dev --device 192.0.2.50
```

`web` aliases `browser`. Browser launches default to the `rokufhd` device preset. Existing development sessions are reused only when the requested app and port match. Configured run defaults live in `.hosanna-tools/run.json`.

### Roku Commands (`roku:*`) - Roku Deployment & Packaging
- `roku:run` - Deploy a Roku app to a device (supports .zip file or folder)
- `roku:command` - Send a Hosanna command to an installed channel through Roku ECP
- `roku:package` - Package and sign a Roku channel using roku-deploy. Source zips over 4 MiB warn by default; signed packages over 4 MiB fail.
- `roku:map-stack` - Resolve Roku `.brs` stack traces, compile errors, and crash snippets to original TypeScript locations using `.brs.map` files

The package-size limit defaults to Roku's 4 MiB certification limit. Set a different
limit with `--max-pkg-size-mb`, or explicitly allow an oversized signed package with
`--ignorePkgTooBig` (`--ignore-pkg-too-big` is equivalent). Oversized source zips
remain warnings because the signed `.pkg` is the release artifact Roku certifies.

```bash
hst roku:package --max-pkg-size-mb 4
hst roku:package --ignorePkgTooBig
```

Send a command to the sideloaded `dev` channel (the default app ID):

```bash
hst roku:command clearRegistry --device 192.0.2.50
hst roku:command clearRegistry --device "Living Room" --yes
```

The device can also come from `ROKU_IP` or the preferred/default Roku in `.hosanna-tools/devices.json`. Destructive commands such as `clearRegistry` prompt for confirmation unless `--yes` is passed. Use `--app-id` for another installed channel and `--dry-run` to print the encoded ECP request without sending it:

```bash
hst roku:command clearRegistry --app-id 8518 --dry-run
```

Resolve pasted Roku output:

```bash
pbpaste | hst roku:map-stack --source-map-root platforms/roku/src
```

Resolve a saved crash report or a single line:

```bash
hst roku:map-stack --file crash.txt --source-map-root platforms/roku/src
hst roku:map-stack --text "file/line: pkg:/components/source_0.brs(7475)"
```

Supported inputs include `file/line: pkg:/components/source_0.brs(7475)`, `at ... (pkg:/components/source_1.brs:6636)`, `in pkg:/components/source_3.brs(4710)`, and bare generated references such as `source_10.brs:8211`. See [docs/roku-map-stack.md](https://github.com/TantaWowa/hosanna-ui/blob/main/packages/tools/docs/roku-map-stack.md).

### Generate Commands (`generate:*`) - Code Generation
- `generate:all` - Generate structs and command handler maps
- `generate:structs` - Generate structs only for the specified files
- `generate:clean` - Clean generated files in the generated folder

### Setup Commands
- `sdk:install` - Integrate the installed npm SDK and repair framework source links

  Apps that manage their own dependency list can run
  `hst sdk:install --skip-consumer-dependencies`. This preserves the app's
  `package.json` and npm lockfile and skips app dependency reconciliation;
  install those dependencies separately with the app's package manager (for
  example, `npm ci`). Framework source links are still repaired.
- `compiler:install [version]` - Repair the project-selected compiler, or save an explicit npm compiler version and update the lockfile
- `compiler:status` - Print local compiler status for this project
- `compiler:list` - List published npm compiler versions and versions known from local config, install, and cache
- `template:create` - Create a new template app with the Hosanna SDK

### Build Config Commands (`build-config`) - Runtime Configuration
- `build-config:resolve` - Resolve `build-config/base.json`, env/platform overlays, secrets, and optional developer profiles into the canonical runtime `build-config.json`

Production JavaScript bundles strip `console.*` calls by default. Configure this through the normal overlay chain with `build.stripLogs`: set it to `false` in `build-config/prod.json` to retain production logs, or in `build-config/prod.web.json` for a platform-only exception. Non-production environments keep logs unless their overlay explicitly enables stripping.


Roku builds also populate `assetServer.baseUrl` when an overlay does not define it. `hst run` uses the resolved project Vite port and a reachable LAN IPv4 address. Override either the complete URL with `HS_ASSET_SERVER_BASE_URL`, or its parts with `HS_ASSET_SERVER_HOST` and `HS_ASSET_SERVER_PORT`; the equivalent `HOSANNA_ASSET_SERVER_*` names are also accepted. Explicit build-config overlays remain authoritative. The legacy `game.assetBaseUrl` setting is generated independently for backward compatibility.

Roku builds can resolve config immediately before the platform build:

```bash
npx hst build-config:resolve --env dev --platform roku --out assets/meta/build-config.json
npm run roku:build

```

### CI Commands (`ci:*`) - Continuous Integration
- `ci:project-actions --base <ref> [--head <ref>]` - Select `hst.json` `prScopeRules` actions for changed files; add `--run` to execute matched npm scripts
- `ci:extract-pkg-key` - Extract signing key from an existing signed Roku package as base64

Project-specific PR rules belong in `hst.json`. The framework dependency and
version belong in `package.json` and `package-lock.json`:

```json
{
  "prScopeRules": [
    {
      "name": "collection view performance check",
      "globs": ["src/hosanna-list/**", "src/hosanna-ui/views/lib/BaseView.ts"],
      "actions": [
        { "kind": "npm", "command": "regression:collectionView" }
      ]
    }
  ]
}
```

Rules and actions run in declaration order. Repeated identical actions are run
once. The command emits `matched`, `matched_rules`, and `actions` through
`GITHUB_OUTPUT` when that environment variable is present. This first version
supports npm actions; the action object is intentionally extensible for future
consumers.

### Build Config Commands (`build-config:*`) - Build/runtime config
- `build-config:resolve` - Merge build config overlays into `assets/meta/build-config.json`
- `build-config:restore-secrets` - Restore ignored `secrets/*.json` overlays from `BUILD_CONFIG_SECRETS_*_BASE64`

### Secrets Commands (`secrets:*`) - Portable `.secrets` files
- `secrets:list` - Print key names from `.secrets` (or `--template` for `.secrets.example`); `--format json`
- `secrets:check` - Compare `.secrets` to the template; report missing, empty, and extra keys; `--strict` fails on extras
- `secrets:exec` - Load `.secrets` into the environment and run a command after `--`
- `secrets:init` - Copy `.secrets.example` to `.secrets` when missing

Shared options: `--file` (secrets path), `--template` (template path for `check` / `init` / `list --template`), `--format text|json`.

### Environment Commands (`env ...`) - Environment Management
- `doctor` - Run the same read-only checks as `env check`, including required app packages
- `doctor --fix` - Run the same repair path as `env fix`
- `env check` - Print environment information and run checks
- `env fix` - Check and repair environment issues
- `env prepare-gitignore` - Ensure .gitignore contains required entries

#### Hosanna consumer dependencies

The installed SDK owns its app dependency contract in
`hosanna-ui/hosanna-consumer-dependencies.json`:

```json
{
  "schemaVersion": 1,
  "dependencies": { "lottie-web": "^5.13.0" },
  "devDependencies": { "@types/crypto-js": "^4.2.2" }
}
```

Both maps are required. `hst doctor` and `hst env check` validate the exact
manifest, the app's direct `package.json` declarations, and the versions
actually available through the app's Node resolution path (including a
workspace-hoisted install). The npm SDK must include this manifest; an
incomplete package fails the environment check.

`hst doctor --fix` and `hst env fix` add missing requirements and run one
app-root `npm install`. The repair is additive to the app's dependency set: it
does not remove unrelated packages. It may move a compatible required package
out of `devDependencies` or `optionalDependencies` so a runtime requirement is
installed reliably. Existing compatible app ranges are preserved. An existing
range that can select versions outside the SDK's required range is reported as
a conflict and is not overwritten.

Projects that select another package manager or ship its lockfile are left for
that package manager to repair. Workspace members are audited, but automatic
repair is blocked so an ancestor lockfile is never changed without a matching
rollback snapshot; run the workspace's package manager from its root instead.
If `npm install` fails, or the installed
versions still fail the audit afterward, `package.json` and npm lockfiles
(`package-lock.json` and `npm-shrinkwrap.json`) are restored to their original
contents. `sdk:install` and `sdk:migrate` run the same reconciliation after
resolving the npm package, so framework requirements remain declared in the app.

Library callers can inspect or run the same focused operation through
`env.dependencies.audit({ projectRoot })` and
`env.dependencies.reconcile({ projectRoot })`; both return structured audit and
repair results without exiting the process.

### Framework Source Symlinks (semver-keyed registry)

`hst` symlinks framework source folders through the `hosanna-ui/` npm compatibility link into the
project (`src/hosanna-ui -> ../hosanna-ui/src/hosanna-ui`, etc.). Which folders
get linked is decided by a **semver-keyed registry**: an entry applies when the
installed framework version is **>=** its key, and the highest applicable key
wins. The installed version is read from `hosanna-ui/package.json` (prerelease
suffixes are ignored, so `2.0.0-next` counts as `2.0.0`).

**Built-in defaults** (`src/updater/symlink-registry.ts`):

| Installed hosanna-ui version | Symlinks under `src/` |
|---|---|
| >= 1.0.0 | `hosanna-bridge-core`, `hosanna-bridge-http`, `hosanna-bridge-lib`, `hosanna-bridge-targets`, `hosanna-list`, `hosanna-ui` |

Folders absent from the installed package are skipped when syncing links.

`hst env check` always prints the active set, the matched registry version, and the
source (`built-in`, `hosanna.json override`, `+ N extra`). `hst env fix`
creates missing links, repairs wrong targets, and removes obsolete ones — with
no git/network access when only symlinks are wrong. Symlinks are also re-synced
as part of every SDK update.

**Adding folders (`symlink-extra-folders`)** — the common customization. Appends
to the resolved defaults; cannot break them. Folder names are forgiving
(`"hosanna-game/"`, `"hosanna-game"`, and `"src/hosanna-game"` are equivalent):

```json
{
  "symlink-extra-folders": ["hosanna-game/", "hosanna-game-examples/"]
}
```

Use this for game projects (`hosanna-game`, `hosanna-game-examples`) or when a
project wants the example rigs (`hosanna-ui-examples`). Removing an entry makes
its symlink obsolete; the next `env fix` cleans it up.

**Replacing the registry (`symlink-registry`)** — rare; total control. A valid
key fully replaces the built-in registry (extras still append on top). Folders
absent from the set become obsolete and are removed by `--fix`, so list
everything the project needs:

```json
{
  "symlink-registry": {
    "1.0.0":  ["hosanna-bridge-http/", "hosanna-bridge-lib/", "hosanna-bridge-targets/", "hosanna-list/", "hosanna-ui/"],
    "1.31.0": ["hosanna-bridge-http/", "hosanna-bridge-lib/", "hosanna-bridge-core/", "hosanna-bridge-targets/", "hosanna-list/", "hosanna-ui/"]
  }
}
```

An invalid `symlink-registry`/`symlink-extra-folders` value falls back to the
built-in registry and is reported as an issue by `hst env check` — a typo cannot
silently break an install.

**Safety rules:**
- A registry folder that does not exist in the checkout is skipped with a
  warning, never an error (older framework versions predate some folders).
- Obsolete cleanup only ever deletes **symlinks** at known framework paths
  (registry union, extras, retired folders such as `src/hosanna-game`).
  Real directories and files are never deleted; `env fix` reports them for
  manual handling instead.
- `.gitignore` (via `env prepare-gitignore` or any SDK update) covers the union
  of the built-in registry, any override, and any extras for the project.

### MCP Debugging Commands (`mcp:start`, `mcp:stop`) - AI Agent Debugging
- `mcp:start` - Start the Hosanna MCP server for AI agent debugging
- `mcp:stop` - Stop the Hosanna MCP server

**Cursor and MCP:** Cursor does not magically attach to a terminal `hst mcp:start`. Add Hosanna as a Command MCP server (project **`.cursor/mcp.json`** or **Cursor Settings → MCP → Add Custom MCP**) so Cursor spawns **`hosanna-mcp`** over stdio. Start the command debugger/app explicitly with `hst run browser dev emulator` or `hst run roku dev device`.

### Deterministic UI testing

Applications own regular Vitest suites. Global setup comes from `@tantawowa/hosanna-tools/testing/vitest`; worker fixtures and matchers come from `@tantawowa/hosanna-tools/testing/vitest/fixture`; shared lifecycle, types, and helpers come from `@tantawowa/hosanna-tools/testing`. There is no HST test CLI or recording/replay format.

`timeoutMs` sets the limit for each launch/readiness stage and browser navigation during initial launch, runtime relaunch, and `hs.app.deepLink(...)`. Navigation still waits for the page's `load` event. The default is 60 seconds; a positive, finite `HS_TEST_TIMEOUT_MS` overrides the config. This is a per-stage limit, not a deadline for the whole test. Vitest's `testTimeout` and `hookTimeout`, and timeouts passed to individual assertion waits, remain separate.

Add `createHosannaReporter(config)` from `@tantawowa/hosanna-tools/testing/vitest/reporter` to the application's Vitest reporters. Every run then writes a self-contained JSON and HTML report under `test-results/<testRunId>/`, updates `test-results/latest.json` and `test-results/latest.html`, and includes every Vitest result plus any named visual proofs captured by the tests.

Tests can record a complete browser emulator or Roku device run:

```ts
defineHosannaTestConfig({
  // ...
  video: true,
  // Browser: video: { size: { width: 1280, height: 720 } },
  // Roku device: video: { timeoutSeconds: 300, videoDevice: 'USB Video' },
});
```

The finalized recording is written below
`test-results/<testRunId>/<platform>-<target>/` and embedded in the HTML report.
Browser emulation uses Playwright WebM. Roku devices use their assigned capture card or a host window showing that feed. Roku capture defaults to 180 seconds; override it with
`timeoutSeconds`. This is a review artifact, not a replay format or executable
test source.

```ts
import { defineConfig } from 'vitest/config';
import { createHosannaReporter } from '@tantawowa/hosanna-tools/testing/vitest/reporter';
import hosannaTestConfig from './integration/hosanna-test.config';

export default defineConfig({
  reporters: ['default', createHosannaReporter(hosannaTestConfig)],
});
```

Use `hs.proof.capture(...)` at meaningful acceptance moments. A proof contains the target screenshot and the inspected screen/focus/control state used to understand it; hierarchy and scoped logs are optional. Proofs are evidence in the report, not an assertion by themselves:

```ts
const poster = hs.image.inCollectionCell({
  collectionId: 'collectionView',
  rowSettingsKey: 'rows.regular',
  cellIndex: 0,
  imageId: 'poster',
});
await poster.waitForLoaded({ requireBitmapSize: true });
await expect(poster).toBeLoadedImage({ requireBitmapSize: true });

await hs.proof.capture('programme-focused', {
  controls: {
    programmeCard: hs.control.byId('programmeCard'),
  },
  images: { poster },
  includeLogs: true,
});
```

Image readiness requires a non-empty URI, `loadStatus: "ready"`, positive rendered dimensions, and positive decoded bitmap dimensions by default. Explicit `loadWidth`/`loadHeight` assertions remain available for controls that request a fixed decode size; zero is valid when the runtime decodes at the source size. `hs.image.byId(...)`, `hs.image.within(...)`, and semantic `hs.image.inCollectionCell(...)` locators work across Roku and its browser emulator.

Screenshots and proofs wait for the command-plane hierarchy and focus to remain stable for 300ms by default, then allow a short platform render-settle window. Consecutive screenshots are also spaced automatically. Override this only for known platform behaviour through the test config's `screenshot` settings or per-capture options; failure diagnostics bypass the stable-frame wait so they can still capture broken states.

Custom test ports must be unique. Keep the Vite and browser CDP ports outside the debugger's dynamic app allocation range; the launcher validates this before starting any processes and reports the conflicting range.

Keep structural and state assertions as the default correctness checks. Use `hs.screenshot.match(...)` only for an explicit visual regression whose target-specific baseline and tolerance are intentionally maintained. Set `HS_UPDATE_SCREENSHOTS=1` only after reviewing a candidate: update mode creates missing baselines, replaces existing baselines even when the old comparison differs, and treats the captured frame as the new passing expectation. Failure diagnostics and proof artifacts are separated below `test-results/<testRunId>/<platform>-<target>/`.

`buildConfig` supplies a non-secret overlay that is merged last for the owned test launch. It may be a target-aware factory, so browser emulation can enable deterministic mocks while a physical Roku keeps its real platform services. The launcher and resolver both reject test overlays for `prod`:

```ts
defineHosannaTestConfig({
  // ...
  environment: 'test',
  buildConfig: ({ platform, target }) => ({
    remoteDebug: { isEnabled: true },
    ...(target === 'web'
      ? { channelStore: { testMode: { enabled: true } } }
      : {}),
  }),
});
```

Use `createHosannaTestTarget(config)` with Vitest's standard conditional APIs. Selectors distinguish Roku browser emulation and physical Roku targets:

```ts
const target = createHosannaTestTarget(config);

test.runIf(target.matches({ platform: 'roku', target: 'device' }))('Roku only', async ({ hs }) => {});
test.runIf(target.matches({ target: 'web' }))('Roku browser emulation', async ({ hs }) => {});
```

Browser Channel Store emulation supports per-test `success`, `cancelled`, and `failed` outcomes when `channelStore.testMode.enabled` is present in the test overlay. Set it from a named precondition with `hs.mocks.channelStore.setPurchaseOutcome(...)`. This API refuses physical-device targets. Roku purchase tests use Roku Pay [billing testing](https://developer.roku.com/dev/docs/billing-testing), a linked [Roku test user](https://developer.roku.com/dev/docs/test-users), and real Channel Store/OS purchase screens; keep them opt-in and serial.

For Roku device suites, the launcher builds and deploys before the test launch, then relaunches through ECP with the exact test run ID and a debugger address reachable from the device. Configure the device IP and developer password in the application test config/environment. `HS_TEST_DEBUG_HOST` overrides automatic LAN address selection when needed. Physical Roku input, held keys, deep links, screenshots, and logs use their device transports; the committed Vitest source remains the same API used by browser tests.

## Usage Examples

```bash
# Development workflow
hst run browser dev emulator      # Roku browser emulator, FHD by default
hst run roku dev emulator --device rokuhd
hst run roku dev device --device "Living Room"
hst run roku dev device --device "Living Room" --replace
hst target:list --platform roku --target device --json
hst target:list --target emulator --json
hst generate:all --watch          # Generate code with file watching
hst dev:start                    # Lower-level dev server task used by hst run

# Building and packaging
hst roku:package --ip 192.0.2.10  # Package and deploy; signed .pkg must be <= 4 MiB
hst generate:clean              # Clean generated files

# Setup and installation
hst sdk:install                 # Integrate the installed npm SDK
hst doctor --fix                # Repair the project-selected toolchain
hst template:create           # Create new template app

# CI/CD operations
hst ci:extract-pkg-key myapp.pkg  # Extract signing key for CI
hst build-config:restore-secrets
hst build-config:resolve --env prod --platform roku --out assets/meta/build-config.json

# Secrets (.secrets / .secrets.example)
hst secrets:list
hst secrets:list --template --format json
hst secrets:check --strict
hst secrets:exec -- npm run build
hst secrets:init

# Environment management
hst doctor                   # Read-only environment and package audit
hst doctor --fix             # Repair issues and install missing requirements
hst env fix                  # Check and fix environment issues
hst env prepare-gitignore      # Update .gitignore

# MCP debugging (AI agent integration)
hst debugger:start               # Start debug proxy (required)
hst mcp:start                    # Start MCP server for Cursor/Claude

# Application-owned UI tests
npm run test:ui
npm run test:ui -- auth/login.test.ts
HS_TEST_PLATFORM=roku HS_TEST_TARGET=device npm run test:ui
```

## MCP Debugging & Deterministic UI Tests

Hosanna Tools includes an MCP server for interactive AI-assisted debugging. Deterministic UI tests run in an application's Vitest process and use the separate `@tantawowa/hosanna-tools/testing` export; MCP is only an authoring aid.

### Cursor Settings → MCP (Hosanna debugger)

Use **Type: Command** (not URL). Cursor spawns one long-lived process and speaks MCP over stdin/stdout.

| Field | Suggested value |
|--------|------------------|
| **Name** | `hosanna-debugger` (or any stable label) |
| **Type** | **Command** |
| **Command** | `hosanna-mcp` if `@tantawowa/hosanna-tools` is on your `PATH` (e.g. `npm install -g` or project `node_modules/.bin`). Otherwise use **`npx`** and put the package + binary in **Arguments** (see JSON below). |
| **Arguments** | Usually empty when **Command** is `hosanna-mcp`. With `npx`: `-y --package=@tantawowa/hosanna-tools hosanna-mcp` (one token per argv if the UI supports a list; otherwise a single line matching the JSON `args` array). |
| **Environment** | Optional; defaults match `hst debugger:start`. Use only if you use non-default ports. |

Equivalent **`~/.cursor/mcp.json`** or **`.cursor/mcp.json`** (project) entry:

```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "hosanna-mcp",
      "args": []
    }
  }
}
```

**`npx` without a global install** (same as one row in the UI: command `npx`, args as listed):

```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "npx",
      "args": ["-y", "--package=@tantawowa/hosanna-tools", "hosanna-mcp"]
    }
  }
}
```

**Environment variables** (add under `"env"` in JSON, or Key / Value in the UI) when ports differ from the debugger:

| Key | Typical value |
|-----|----------------|
| `HOSANNA_MANAGEMENT_PORT` | `59150` |
| `HOSANNA_MANAGEMENT_HOST` | `localhost` |
| `HOSANNA_EXTENSION_PORT` | `59153` (must match `hst debugger:start`) |

After saving, enable the server in the MCP list. **`hst mcp:start`** is still useful in a terminal for manual runs; Cursor agents use the configured MCP spawn instead.

### Quick Start

```bash
# 1. Start the debug proxy for an interactive MCP debugging session
hst debugger:start

# 2. Start your Hosanna app with remote debugging enabled

# 3. For AI debugging (Cursor, Claude Code):
#    Add MCP server (see "Cursor Settings → MCP" above) or hst mcp:start in a terminal

# 4. Run committed deterministic tests from the application repository:
npm run test:ui
```

### See also

[Documentation](#documentation) at the top of this README (MCP README, `docs/README.md`, hosanna-ui `docs/README.md`).

# To debug

- Run the hosanna server in a terminal, with Javscript debugging (i.e. Javascript Debug Terminal)
- Run the hosanna tool in a terminal: breakpoint debugging will be available
