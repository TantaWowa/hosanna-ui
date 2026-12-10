# Hosanna UI Browser Extension Debugger Overview

## Architecture Overview

The Hosanna UI Browser Extension is a Chrome DevTools extension for inspecting Hosanna UI applications and game runtimes. It connects to the Hosanna debugger proxy, discovers connected apps through the management API, and sends debugger commands over the extension WebSocket with the selected `appId`.

## Core Components

- **Manifest v3 DevTools extension**: hosts the panel UI inside Chrome DevTools.
- **React 19 + TypeScript**: renders the panel application.
- **Zustand stores**: keep per-panel state for trees, selected nodes, logs, device info, filesystem data, diagnostics, and settings.
- **Tailwind CSS + Vite**: build and style the browser-extension panel.
- **Debugger proxy**: management port `59150`, extension WebSocket port `59153`, per-app routing by `appId`.

## Communication Flow

```text
DevTools Panel -> ws://<host>:59153 -> debugger proxy -> connected Hosanna app
DevTools Panel -> http://<host>:59150/connected-apps -> app discovery
```

Outbound messages use the extension command enum and carry `type` plus optional `appId`:

```json
{
  "command": "GetAppStructure",
  "message": "",
  "type": "web",
  "appId": "my-app"
}
```

## Panels

- **HS / SG / CV / Fragment**: inspect runtime view trees, fragments, CollectionView rows/cells, and mapped properties.
- **Device / File System / Styles / Registry / IoC / Instance Pool**: inspect runtime configuration, files, style keys, persisted data, services, and pooled views.
- **Logs / Screen Recorder / Events / TTS**: monitor logs, trace screen interaction, send custom events, and inspect text-to-speech.
- **Diagnostics**: inspect framework-level app structure, focus graph/tracing, lifecycle, render/perf traces, data bindings, native hierarchy, screenshots/reload, CollectionView row lifecycle, HS2D/game runtime state, and `[hsPlatforms]` warnings.

## Tooling Workflow

Start the debugger proxy and app from the app workspace:

```bash
hst debugger:start
hst run
```

Related commands:

```bash
hst mcp:start
hst build-config:resolve --env dev --platform web --format json
hst app-config:resolve --env dev --platform web --format json
```

The extension tracks debugger protocol drift with:

```bash
npm run protocol:check
```

The check compares local extension commands against `../../src/hosanna-ui/lib/debugger/remote-debug-types.ts` and `../../packages/tools/src/support-tools/mcp-server/types.ts`.

## Validation

Local PR readiness for this repo:

```bash
npm run lint
npm run build
npx vitest run
npm run protocol:check
```

This repo does not compile application TypeScript to BrightScript.
