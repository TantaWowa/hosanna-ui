---
id: platforms-roku
title: Roku
description: Build, sideload, debug, and package Hosanna apps for Roku.
---

# Roku

A standard Hosanna app runs as BrightScript and SceneGraph components
on Roku. Use a physical device to check actual remote behavior, startup,
memory and playback. For a quick layout check on your computer, use the
[browser emulator](./web.md).

## Development Flow

1. In the [app starter](../environment-setup-getting-started.md), run
   `npm run setup` and `npm run build:roku`.
2. [Prepare a developer-enabled Roku](../environment-setup-building-for-roku.md#prepare-a-device).
   Reserve shared hardware first, use the address from the lease and
   release it when finished, including on failure.
3. [Sideload the app](../environment-setup-building-for-roku.md#build-and-deploy).
   Test focus, remote keys, media playback, deep links and startup.
4. To compare the JavaScript UI on the same device,
   [switch between BrightScript and Hermes](../roku-runtimes.md#switch-runtimes).
   Keep the regular build for release.

## Runtime Notes

- Input flows through Roku key events into `HsInputEvent`, `FocusManager.handleInputEvent(event)`, and focused view `onInputEvent(event)` handlers.
- The starter uses a repeating timer. [Roku runtimes and frame clocks](../roku-runtimes.md) covers the input-driven option, custom host flags and [Hermes developer packages](../roku-hermes.md).
- Native Roku services can be wrapped with typed SceneGraph interfaces or isolated in `hs_native_roku` snippets.
- Source maps allow breakpoint debugging from TypeScript into generated BrightScript.
- The MCP debugger and Hosanna DevTools can inspect app state, focus, logs, screenshots, and runtime trees.
- VS Code and BrighterScript debugging remain optional for breakpoint sessions, but the documented launcher path is terminal-first through `hst`.

## Channel and Splash Artwork

The [HST artwork manifest](/hosanna-ui/docs/tools-app-artwork) selects
separate HD/FHD channel images and optional SD/HD/FHD package splash images.
`hst run roku ... --app <name>` stages an isolated package with the selected
manifest references without swapping authored source assets. It does not
change an application's later SceneGraph loading screen. Rebuild from source
when changing artwork; `--app-package` cannot rebrand a prebuilt archive.

## Release Checklist

- Configure `assets/meta/app.config.json`.
- Confirm package metadata and signing keys.
- Run production compiler and package scripts.
- Test on representative low-end and current Roku hardware.
- Verify channel size, app launch, networking, video, focus, and store deep-link requirements.

See [Building For Roku](/hosanna-ui/docs/environment-setup-building-for-roku) and [Native Development Roku](/hosanna-ui/docs/native-development-roku) for the detailed device workflow.
