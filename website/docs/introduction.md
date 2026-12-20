---
sidebar_position: 1
id: introduction
title: Introduction
description: Make Roku development agent-friendly with TypeScript, native output and tools for developers and AI agents.
---

# Make Roku development agent-friendly

Build native Roku apps in TypeScript with a consistent architecture for developers and AI agents. Hosanna UI compiles your app to BrightScript and SceneGraph for native performance.

Develop in the browser emulator for fast feedback. Use the [MCP debugger](./tools-mcp-debugger-overview.md) to let your agent inspect state, drive input and diagnose issues.

A Hosanna view extends `BaseView`, declares reactive fields with `@state` and returns view structs from `getViews()`.

**[SolidJS on Roku](./solid.md)** introduces Roku’s RSG 2.0 SDK public beta.
Try Roku’s SolidJS APIs on BrightScript with TantaWowa’s experimental polyfill
or add a TSX screen to your Hosanna UI app. [Install Hosanna SolidJS](./solid-install.md)
for navigation, focus and background Tasks in hosted screens.

See [Roku runtimes and frame clocks](./roku-runtimes.md) to choose between
regular and input-driven frames or try the experimental Hermes renderer.

## Start here

1. [Get started](./environment-setup-getting-started.md) with the project's dependencies, SDK and compiler.
2. [Run the web simulator](./environment-setup-building-for-web.md) to develop screens, state, navigation and focus.
3. Learn [Hosanna fundamentals](./the-basics-hosanna-fundamentals.md).
4. [Build for Roku](./environment-setup-building-for-roku.md) and verify playback, performance and remote input on hardware.

## Core ideas

- **Declarative views:** describe the interface with generated view structs.
- **Reactive state:** `@state` changes schedule view reconciliation.
- **AppConfig:** keep themes, fragments, translations and presentation data in configuration.
- **Roku focus and input:** develop television navigation with the same application code in the simulator and on the device.
- **Native output:** production packages contain BrightScript and SceneGraph. Use Roku APIs and component libraries when you need a native extension.

Use the Node.js version and locked dependencies declared by the application repository. The app starters require Node.js 24.17.0. Install the framework, tools and compiler from npm using the application's manifest and lockfile. The compiler runs for Roku builds and requires no license key. Package version selection does not require `hosanna.json`.
