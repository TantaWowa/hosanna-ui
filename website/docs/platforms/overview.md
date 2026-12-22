---
id: platforms-overview
title: Roku and the web simulator
description: Develop in the web simulator and ship native Roku applications.
---

# Roku and the web simulator

Use the **browser emulator** to work on a Roku app on your computer.
Move to a **Roku device** to check the remote, media playback and
performance. Both use the same screens and app configuration.

| Environment | Purpose | Runtime |
| --- | --- | --- |
| Web simulator | Fast iteration, layout, state, focus and automated checks | Browser simulation of Roku behavior |
| Roku device | Native validation and production deployment | BrightScript and SceneGraph with the regular or input-driven clock |
| Roku device with an experimental developer package | Browsing and focus tests | Hermes UI, SceneGraph and a BrightScript Task |

[Hosted SolidJS screens](../solid-first-screen.md) can use both Roku
runtimes. Start with Hosanna on BrightScript. To try JavaScript on the
same device, [switch to a Hermes developer build](../roku-runtimes.md#switch-runtimes).

## Development workflow

1. [Create an app](../environment-setup-getting-started.md). In the
   starter folder, run `npm run setup` and `npm run dev`.
2. Open the URL from the terminal. In the [emulator](./web.md), use the
   arrow keys to move focus, **Enter** to select and **Backspace** to
   return. Stop the server with **Ctrl+C**.
3. Run `npm run build:roku` and [sideload the app](./roku.md#development-flow).
   Check startup, remote input, protected playback, memory and performance
   on the target hardware.

See the [runtime model](./roku-simulator-runtime.md) for how the browser
emulates the device.

![Platform support matrix](/img/diagrams/platform-support-matrix.svg "diagram:platform-support-matrix")
