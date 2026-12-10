---
id: platforms-roku
title: Roku
description: Build, sideload, debug, and package Hosanna apps for Roku.
---

# Roku

Hosanna ships Roku apps by transpiling TypeScript into BrightScript and SceneGraph components. The Roku target is the most mature device path and is the best reference target for packaging, source maps, device logs, and release automation.

## Development Flow

1. Develop shared UI in Browser for fast iteration.
2. List Roku targets with `npx hst target:list --platform roku`.
3. Build with `npx hst build roku dev device`.
4. Deploy and stream logs with `npx hst run roku dev device --device "<roku name or ip>"`.
5. Validate focus, remote input, media playback, deep links, and app startup on device.

## Runtime Notes

- Input flows through Roku key events into `HsInputEvent`, `FocusManager.handleInputEvent(event)`, and focused view `onInputEvent(event)` handlers.
- Roku render-loop mode is selected at compile time with `buildFlags.ROKU_RENDER_LOOP_EVENT`. `false` uses the Timer-driven frame loop; `true` uses the event-driven main loop.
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
