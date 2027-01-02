---
sidebar_position: 2
id: tools-hst-command-reference
title: HST Command Reference
description: Current Hosanna Tools commands, selectors, and high-value options.
---

# HST Command Reference

Run HST through the application lockfile:

```bash
npx hst version
npx hst --help
npx hst <command> --help
```

## Global Options

| Option | Purpose |
| --- | --- |
| `--help` | Print command-specific help |
| `--version` | Print version information |
| `--verbose` | Enable verbose HST logging |

## Environment and Project Configuration

| Command | Purpose |
| --- | --- |
| `version` | Print the HST version |
| `doctor [--fix]` | Check the project and toolchain; optionally repair supported installation problems |
| `env check` | Compatibility alias for environment checks |
| `env fix` | Apply supported environment repairs |
| `env prepare-gitignore` | Add supported generated/secret paths to `.gitignore` |
| `config show` | Show the npm compiler declaration and resolved version, or legacy configuration when no npm compiler is declared |
| `config set` | Update legacy configuration; npm compiler versions use `compiler:install <version>` or npm |
| `config wizard` | Configure a legacy compiler installation interactively |
| `secrets:init` | Create `.secrets` from `.secrets.example` when absent |
| `secrets:list` | List secret keys without values |
| `secrets:check` | Compare `.secrets` with its template |
| `secrets:exec` | Run a command with `.secrets` loaded into its environment |

Examples:

```bash
npx hst doctor
npx hst config show
npx hst secrets:check
npx hst secrets:exec -- npm run build
```

## Target Discovery

| Command | Purpose |
| --- | --- |
| `target:list [platform]` | Discover Roku devices and simulator presets |
| `device:list [--type <type>] [--json]` | Combine Roku discovery with `.hosanna-tools/devices.json` preferences |

```bash
npx hst target:list
npx hst device:list
```

## Run

```text
hst run [platform] [env] [target] [deviceSelector]
```

![HST run-plan resolution from configuration layers and CLI selectors through config generation, build, and target execution](/img/diagrams/hst-run-plan.svg "diagram:hst-run-plan")

Important options:

| Option | Purpose |
| --- | --- |
| `--device <selector>` | Select a Roku IP, saved device name, or simulator preset |
| `--app <key>` | Select an app/flavour from run configuration |
| `--profile <name>` | Add a build-config developer profile |
| `--app-config <selector>` | Select runtime AppConfig |
| `--reuse` | Reuse a matching HST session |
| `--replace` | Replace a conflicting session or occupied device resource |
| `--last` | Reuse the last interactive destination |
| `--no-open` | Do not open the browser |
| `--no-build` | Skip the platform build for device runs |
| `--no-logs` | Do not stream device logs |
| `--dry-run` | Print the resolved run plan without executing it |
| `--explain` | Include configuration-source details in text plan output |
| `--format text\|json` | Select plan/result format |
| `--non-interactive` | Fail instead of prompting |
| `--hsconfig <path>` | Select an explicit Roku hsconfig |
| `--hsc-project <path>` | Select an explicit Roku compiler project |
| `--build-cmd <command>` | Override the package-bundle or emulator dev command; HST parses executable and arguments once and does not invoke a shell |

Port overrides are `--vitePort`, `--managementPort`, `--webAppPort`, `--deviceAppPort`, and `--extensionPort`.

Without an override, desktop preview resolves the host application's own Vite
executable and passes the selected `--config` plus `--port` as structured
arguments. An emulator `--build-cmd` override owns those config and port
arguments itself; HST executes the parsed vector exactly and never interpolates
it through a shell.

Examples:

```bash
npx hst run browser dev emulator
npx hst run roku dev device --device "living room"
npx hst run roku prod device --app client4 --dry-run --explain
```

## Build

```text
hst build [platform] [env] [target] [deviceSelector]
```

`build` shares platform, environment, target, device, app, profile, AppConfig,
config-selection, dry-run, and output-format options with `run`.
It does not launch, deploy, open a browser, or stream logs. The Browser
emulator build-only plan resolves build inputs; use the host application's
Vite build script to emit a simulator preview.

```bash
npm run build:browser
npx hst build roku prod device --hsc-project platforms/hsconfig-roku.prod.json
```

Use the application debugger and Roku logs for device validation. Capture hardware footage through a configured capture card or display source.

## Preview

```text
hst preview [input]
```

Serve a staged Roku channel, BrighterScript project, generated Hosanna channel (`hsconfig-roku.json`), ZIP, standalone `.brs`, or JavaScript module on loopback (`127.0.0.1`) with offline local service fixtures and isolated session presets.

| Option | Purpose |
| --- | --- |
| `--fixtures <path>` | Local service fixtures JSON file (explicit fixtures, redacted recordings, opt-in loopback dev endpoints) |
| `--recordings <path...>` | Redacted HTTP recording JSON file(s) (`redacted: true`) to replay offline |
| `--dev-endpoint <url...>` | Opt-in loopback development endpoint prefix (`127.0.0.1`, `localhost`, or `::1` only; credentials stripped) |
| `--preset <name-or-path>` | Built-in device preset (`ultra`, `streaming-stick`, `express-hd`, `sd-tv`) or JSON preset file (`path` or `path#name`) |
| `--session <id>` | Explicit preview session ID for concurrent isolation or opt-in reuse |
| `--reuse-session` | Reuse persisted registry and device state for `--session` inside `--state-dir` |
| `--state-dir <path>` | Isolated directory outside project/channel inputs for explicit `--reuse-session` storage |
| `--reset-session` | Reset persisted state for `--session` back to its initial preset before launching |
| `--resources <path>` | Legacy offline response ZIP with `http/host/path` or `https/host/path` entries (BrightScript input) |
| `--debug` | Expose original BrightScript scopes and source maps |
| `--timing fast\|native` | Use `native` to honor manifest splash minimum timing |
| `--port <number>` | Loopback port (`0` selects a free port) |

Examples:

```bash
# Run two isolated concurrent sessions with different presets and shared local fixtures
npx hst preview ./platforms/roku/src --preset ./preview/presets.json#living-room --session room-a
npx hst preview ./platforms/roku/src --preset ./preview/presets.json#bedroom --session room-b

# Run a JavaScript module with local fixtures, redacted recordings, and explicit session reuse
npx hst preview ./preview/entry.js \
  --fixtures ./preview/fixtures.json \
  --recordings ./preview/recorded.redacted.json \
  --preset express-hd \
  --session demo-1 \
  --reuse-session \
  --state-dir /tmp/hst-preview-state

# Opt in to a local loopback development service (never production; credentials are stripped)
npx hst preview ./platforms/roku/src --dev-endpoint http://127.0.0.1:4010/dev-api
```

Example fixture file (`fixtures.json`):

```json
{
  "fixtures": [
    {
      "id": "catalog",
      "method": "GET",
      "url": "https://service.invalid/catalog",
      "response": { "status": 200, "json": { "items": [{ "id": "demo-1", "title": "Sample" }] } }
    },
    {
      "id": "retry-entitlement",
      "method": "POST",
      "url": "https://service.invalid/entitlement",
      "responses": [
        { "status": 503, "json": { "state": "retry" } },
        { "status": 200, "json": { "state": "active" } }
      ]
    },
    {
      "id": "timeout-case",
      "url": "https://service.invalid/timeout",
      "response": { "delayMs": 200, "error": { "kind": "timeout", "message": "Synthetic timeout" } }
    }
  ],
  "recordings": ["recorded.redacted.json"]
}
```

Example preset catalog (`presets.json`):

```json
{
  "presets": {
    "living-room": {
      "name": "living-room",
      "device": { "id": "ultra", "model": "4850X", "locale": "en_US" },
      "registry": { "app": { "profile": "guest" } },
      "fixtures": "fixtures.json"
    },
    "bedroom": {
      "name": "bedroom",
      "device": { "id": "express-hd", "model": "3960X", "locale": "es_MX" },
      "registry": { "app": { "profile": "kids" } },
      "fixtures": "fixtures.json"
    }
  }
}
```

### Safe fixture rules

- Keep preview fixtures and recordings synthetic and offline. Unmatched requests fail locally with `404` and never fall back to external hosts.
- Recordings must set `"redacted": true` and strip or replace sensitive headers, query parameters, and body fields with `[REDACTED]`. HST refuses recordings or fixtures containing raw `Authorization`, `Cookie`, `Set-Cookie`, API keys, or bearer tokens.
- Opt-in `--dev-endpoint` URLs must target loopback (`127.0.0.1`, `localhost`, or `::1`). HST strips credential headers in both directions and blocks redirects outside opted-in loopback prefixes.
- Keep raw media, third-party channel packages, credentials, and private recordings outside Git. Original fixture, recording, and preset inputs are read-only and never modified by preview sessions.

## Build Config

| Command | Purpose |
| --- | --- |
| `build-config:resolve` | Resolve tracked, secret, platform, environment, and profile overlays |
| `build-config:restore-secrets` | Restore ignored overlays from `BUILD_CONFIG_SECRETS_*_BASE64` variables |

`build-config:resolve` options:

| Option | Purpose |
| --- | --- |
| `--env <name>` | Environment; falls back to `HS_ENV` or `HOSANNA_BUILD_ENV` |
| `--platform <name>` | Platform; falls back to `HS_PLATFORM` or `HOSANNA_BUILD_PLATFORM` |
| `--profile <name>` | Optional developer profile; falls back to `HS_BUILD_PROFILE` |
| `--allow-profile-in-prod` | Explicitly permit a developer profile in production |
| `--out <path>` | Write resolved JSON |
| `--manifest-out <path>` | Write a sanitized source manifest |
| `--format json` | Print JSON to stdout |
| `--explain` | Print sources without secret values |

## AppConfig

| Command | Purpose |
| --- | --- |
| `app-config:resolve` | Resolve an AppConfig file and root-level `$extendFile` inheritance |

Options are `--input`, `--cwd`, `--expression`, `--platform`, and `--out`.

```bash
npx hst app-config:resolve --expression tv --platform roku
npx hst app-config:resolve --input app.config.roku.json --out /tmp/app-config.json
```


## Code and Asset Generation

[Hosanna Tools 5.4.4](./references-npm.md) includes Solid generation and
`roku:hermes`. Run `npx hst --help` from the app directory to check the
installed commands.

| Command | Purpose |
| --- | --- |
| `generate:all` | Generate structs and command-handler maps. With [`solid-entry`](./solid.md#register-the-entry), also generate typed hosted screens. Enable [installed packages](./solid-first-screen.md#enable-hosanna-solidjs) with `solid-extensions`. |
| `generate:solid <entry> [--project] [--outDir <path>]` | Generate one standalone anchor or follow project imports with `--project`. The default output is `src-generated/solid`. [Package the result separately](./solid-standalone.md). |
| `generate:structs [files...]` | Generate structs for selected files or the project |
| `generate:clean` | Remove generated output managed by HST |
| `generate:9patch` | Generate 9-patch assets |
| `game:prep-level <input>` | Normalize Tiled JSON to the canonical Hs2d runtime subset |

## Compiler, SDK, and Framework

| Command | Purpose |
| --- | --- |
| `compiler:install [version]` | With a version, save the npm compiler dependency and lockfile; without one, repair the project-selected compiler |
| `compiler:status [--format text\|json]` | Report selected and installed compiler state and the resolved executable |
| `compiler:list [--format text\|json]` | List public npm versions, the project dependency, installed versions and legacy pins/cache |
| `sdk:install` | Integrate the declared npm framework package and repair its source links |
| `sdk:migrate --replace-existing` | Migrate old framework settings, scripts and SDK directories to the installed npm package |
| `template:create [directory] --template <kind>` | Create `app`, `app-mvvm`, `game`, `library` or `component-library`, install dependencies and run the template's `setup` script. The default kind is `app`. |

Hosanna Tools 5.4.4 includes all five project starters. The `app` and `app-mvvm` starters include navigation, content rails, details and local video playback. To select the SDK and compiler releases after creating an app, follow [Getting started](./environment-setup-getting-started.md).

Create a new app without installing a global HST:

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.4 hst template:create my-app --template app
```

For the same app with observable view models bound to its views:

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.4 hst template:create my-mvvm-app --template app-mvvm
```

All five starters are included in the npm package. Choose a new destination; the
command does not overwrite an existing application. Pass `--no-install` to
write the starter without installing dependencies or running its setup script. Pass `--no-git` to skip Git initialization. The app, game and component-library starters install the platform compiler with their dependencies; browser development does not execute it. The source-library starter accepts a compiler path for its optional Roku check. No compiler license key is required.

After `--no-install`, finish setup inside the new app:

```bash
npm install
npm run setup
```

The `app` and `app-mvvm` starters include the same local catalogue, artwork and one credited Sintel demo trailer shared by all catalogue entries. They have identical screens, controls, setup and development commands. In `app-mvvm`, `HsViewModel` classes own screen state and commands, and views bind to them through the public framework API. Each README covers its architecture, replacing the demo content and running the same optional `test:ui` browser journey. Browser testing requires a separately installed Chromium binary; it does not require the Hosanna compiler.

See [Getting started](./environment-setup-getting-started.md) for the complete
browser, IDE and Roku workflow.

Tools 5 removes framework source-mode selection, Git and Keygen framework installers, fork synchronization, and `framework:update`. Use npm to change framework versions, then run `sdk:install`. See [Framework installation with npm](./workflow-sdk-source-distribution.md).

## Legacy licensing

| Command | Purpose |
| --- | --- |
| `license:activate <key>` | Validate and store a compiler license key |
| `license:status` | Validate the stored key and print entitlements |

These commands remain for older Keygen installations. Public npm compiler releases do not require a license key, machine activation or either command. Follow [Compiler and tool setup](./environment-setup-transpiler-license-and-tool-setup.md) to migrate.

## Roku

| Command | Purpose |
| --- | --- |
| `roku:run` | Deploy an app zip or folder |
| `roku:hermes --input <dir> --output <new-dir> [--sdk <dir>] --entry <module.ts#Export>` | Stage an experimental [Hermes developer package](./roku-hermes.md) from a native build. The SDK defaults to the current project. Options include `--factory`, `--diagnostics` and `--optimize-on-device`. |
| `roku:command <command>` | Send an app command through ECP |
| `roku:package` | Package and sign a channel with `roku-deploy` |
| `roku:map-stack` | Map BrightScript stack/compile locations through `.brs.map` files |
| `ci:extract-pkg-key <pkg>` | Extract a Roku signing key as base64 for CI storage |
| `complib:package` | Package built standalone component-library output |
| `complib:serve` | Serve component-library archives for an on-device development loop |

Use `hst run roku ...` for normal development. Use the lower-level commands for explicit pipeline steps.

## Debugger and MCP

| Command | Purpose |
| --- | --- |
| `debugger:start` | Start the command-debugger WebSocket proxy |
| `mcp:start` | Start the Hosanna MCP server |
| `mcp:stop` | Stop the server represented by the MCP lock/PID file |
| `dev:start` | Run configured local Vite, generator-watch, and optional debugger processes |

## Capture and RASP

| Command | Purpose |
| --- | --- |
| `rasp:capture <name>` | Record input and export a RASP script |
| `rasp:export <captureId> <name>` | Export a saved input capture as RASP YAML |
| `rasp:validate <file>` | Validate RASP grammar without a device |
| `rasp:run <file>` | Execute a RASP script against a connected app |

Hosanna UI regression tests run through application-owned Vitest scripts. There is no `hst test:ui` command and no generic debugger `test` command.
