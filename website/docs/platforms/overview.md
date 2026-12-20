---
id: platforms-overview
title: Roku and the web simulator
description: Develop in the web simulator and ship native Roku applications.
---

# Roku and the web simulator

Roku is Hosanna's deployment platform. The web simulator is the development environment for that Roku application.

| Environment | Purpose | Runtime |
| --- | --- | --- |
| Web simulator | Fast iteration, layout, state, focus and automated checks | Browser simulation of Roku behavior |
| Roku device | Native validation and production deployment | BrightScript and SceneGraph with the regular or input-driven clock |
| Roku device with an experimental developer package | Browsing and focus tests | Hermes UI, SceneGraph and a BrightScript Task |

[Compare Roku runtimes and frame clocks](../roku-runtimes.md) before changing
the default. [SolidJS screens](../solid.md) compile to BrightScript on the
regular Roku path.

## Development workflow

```bash
npx hst run browser dev emulator
npx hst build roku dev device
npx hst run roku dev device --device "<roku name or ip>"
```

Use Roku display profiles in the simulator and exercise remote navigation with the keyboard. Validate device-dependent behavior, protected playback, startup, memory and performance on Roku hardware before release.

The browser and Roku implementations share the application's TypeScript, configuration and generated contracts. See the [runtime model](./roku-simulator-runtime.md), [Roku guide](./roku.md), and [web simulator guide](./web.md).

![Platform support matrix](/img/diagrams/platform-support-matrix.svg "diagram:platform-support-matrix")
