# Hosanna DevTools Extension

## Development in the monorepo

This project lives in `extensions/browser` in `TantaWowa/hosanna-ui`. Run
its npm commands from this directory, or use `npm --prefix extensions/browser`
from the repository root. Shared agent guidance lives in the repository root
[AGENTS.md](../../AGENTS.md).



Use this Chrome DevTools panel to inspect Hosanna applications and games on Roku or in the web simulator.

## Start Using The Extension

1. Install the extension from the Chrome Web Store: [Hosanna DevTools](https://chromewebstore.google.com/detail/hosanna-devtools/epghgnobcajmnhkcablhcghiljopploj)
2. Open Chrome DevTools on an `http://`, `https://`, or localhost page.
3. Start the Hosanna debugger proxy from an app workspace:

   ```bash
   hst debugger:start
   ```

4. Start or run the Hosanna app:

   ```bash
   hst run
   ```

5. Select the connected app from the DevTools app selector.

The debugger proxy uses management port `59150` for app discovery and extension WebSocket port `59153` for routed debugger traffic. The selected `appId` is sent with commands so multiple apps can be connected at once.

## Current Panels

- Hosanna Views, Scene Graph, CollectionView, Fragment, IoC, Instance Pool, Registry, Styles, Device, File System, Events, Text-to-Speech, Logs, Screen Recorder, and Diagnostics.
- Diagnostics covers app structure, focus graph/tracing, lifecycle/render/perf tracing, data binding validation, native hierarchy, screenshots/reload, CollectionView row lifecycle tracing, HS2D/game runtime state, and platform-only API warnings.
- Logs containing `[hsPlatforms]` warnings are grouped in Diagnostics for platform-only API review.

## Hosanna Tooling

Useful `hst` commands while debugging:

```bash
hst debugger:start
hst run
hst mcp:start
hst build-config:resolve --env dev --platform web --format json
hst app-config:resolve --env dev --platform web --format json
```

The extension itself does not build Roku BrightScript output. If extension work is paired with `hosanna-ui` runtime changes that affect generated Roku output, validate that repo separately.

## Developer Setup

Prerequisites:

- Node.js 24.17.0
- npm

Install dependencies:

```bash
npm install
```

Start the panel UI dev server:

```bash
npm run dev
```

The Vite dev server runs at `http://localhost:3000`.

## Validation

```bash
npm run lint
npm run build
npx vitest run
```

Run `npm run protocol:check` to compare the extension command enum with the framework and tools in this monorepo.

## Building

```bash
npm run build
```

The compiled extension is emitted to `dist`.

## Releasing

See [RELEASE.md](RELEASE.md) for the full release process, store credential setup, and troubleshooting.

Quick reference:

```bash
npm run release -- patch
npm run release -- minor
npm run release -- major
```
