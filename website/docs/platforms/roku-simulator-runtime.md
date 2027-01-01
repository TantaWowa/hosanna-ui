---
id: platforms-roku-simulator-runtime
title: Roku and simulator runtime model
description: Understand native Roku execution and its browser development simulator.
---

# Roku and simulator runtime model

The **browser emulator** simulates a Roku app on your computer. Use it
to iterate on layout, navigation and focus before sideloading. Roku is
the deployment target. Check remote timing, memory and device features
on hardware.

For a standalone BrightScript ZIP, [check SceneGraph support](./scenegraph-coverage.md)
or [contribute a missing node or behavior](./contribute-scenegraph.md).

In a [starter app](../environment-setup-getting-started.md), run
`npm run setup` and `npm run dev`. Open the URL printed in the terminal.
To run on a device, [choose Hosanna on BrightScript or experimental
Hermes](../roku-runtimes.md#choose-a-runtime).

## Runtime identity

`PlatformType.Roku` identifies Roku and `PlatformType.Web` identifies
the browser emulator. Keep screen and service code shared. Put
platform-specific operations in the existing bridge modules.

`__ROKU__` and `__WEB__` are [compile-time flags](../javascript-runtime-conditional-compilation.md).
In the Hermes bundle, both are false for app code. To
[switch a hosted app’s runtime](../roku-runtimes.md#switch-runtimes),
choose the build you launch.

## Display and input

The simulator offers Roku display profiles, including SD, HD and FHD. Television layouts use the Roku design coordinate space and directional focus. Keyboard and pointer controls let you exercise the application from a development computer.

Read layout measurements through the framework device services. Validate the final interface and remote input on physical Roku hardware.

## Configuration

`AppConfig` owns presentation, fragments and translations. `BuildConfig` owns environment settings and development flags. Keep device credentials in ignored local configuration.

The browser and Roku builds select their implementation with TypeScript aliases and the project build configuration. See [Roku and simulator code](../the-basics-platformspecific-code.md).

![Runtime config resolution](/img/diagrams/runtime-config-resolution.svg "diagram:runtime-config-resolution")

## Config variants

Use the TV expression for Roku layouts. Keep simulator-specific debugging values in the web BuildConfig and device values in the Roku BuildConfig. AppConfig owns presentation values shared by the simulator and the Roku application.
