---
sidebar_position: 1
id: the-basics-comparison-to-roku-sdk
title: Roku SDK and Hosanna UI
description: Decide which parts of a Roku app to keep in SceneGraph and where to use Hosanna views or Solid TSX.
---

# Roku SDK and Hosanna UI

Start with the code you already have. A Roku app can keep its native Scene
and components, or use Hosanna's BaseApp to manage launch, services, focus
and navigation. Both approaches target Roku.

## Language and UI model

| Approach | Describe the UI | Manage changes |
| --- | --- | --- |
| Native SceneGraph | XML components and BrightScript | Fields, observers and component callbacks |
| [Hosanna views](./the-basics-hosanna-fundamentals.md) | TypeScript `@view` classes returning typed view descriptions from `getViews()` | `@state` fields and view lifecycle hooks |
| [Roku Solid with Hosanna](./solid.md) | TSX functions returning Roku nodes such as `<group>` and `<label>` | Signals, effects and cleanup within a reactive root |

## Choose an integration point

- **Existing XML or BrightScript components.** Keep them in the Roku package.
  [Native development](./native-development-roku.md) covers the host, compiler
  inputs and typed SceneGraph interfaces.
- **Existing Roku SDK Solid app.** Use [standalone generation](./solid-standalone.md)
  to compile the reachable modules and anchors for SceneGraph 1.3. Inspect
  the adapter report for unsupported services.
- **A new Hosanna app.** Use [the starter](./environment-setup-getting-started.md)
  for app launch, navigation and tooling. You can add a
  [hosted TSX screen](./solid.md#add-a-counter-to-baseapp) alongside
  class-based screens.

## Development and deployment

Use the [browser emulator](./environment-setup-building-for-web.md) to
iterate on Hosanna UI layouts and remote navigation. Test native components,
input timing, memory and playback on a Roku.

HSC compiles Hosanna TypeScript and generated Solid modules to BrightScript.
For clock selection and the experimental Hermes developer build, see
[Roku runtimes and frame clocks](./roku-runtimes.md).
