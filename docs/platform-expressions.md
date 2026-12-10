# Roku device and browser-emulator runtime identity

Hosanna UI targets Roku only. The browser runtime emulates Roku for development
and testing. Use `PlatformCapabilities`
from `src/hosanna-bridge-core/platform-capabilities.ts` to inspect the active
runtime and available features.

| Field | Roku | Browser emulator |
| --- | --- | --- |
| `platformId` | `roku` | `web` |
| `runtime` | `roku-scenegraph` | `web-dom` |
| `os` | `roku` | `web`, or `roku` for a Roku preview preset |

`expression` and `formFactor` are `tv` on both runtimes. The browser preview
provides Roku SD, HD, and FHD presets, not additional deployment targets.
Use capability fields before requesting a host service.

## Display metrics

Read screen and viewport information through the device layer.
`IHosannaDevice.screenInfo` exposes viewport dimensions, screen dimensions,
device pixel ratio, and safe-area insets.

`roDeviceInfoEvent` reports device status changes.
`HosannaDeviceUpdateManager` applies these to the injected `networkInfo` and
`deviceCapabilities` objects.

Layout metrics use `Scene.currentDesignResolution`. Roku supplies the Scene
field; the web emulator updates it from browser viewport and preview changes.
Use the injected `deviceLayout` service for view-facing layout decisions.

## Implementation owners

- `src/hosanna-bridge-targets/roku/` owns Roku behavior.
- `src/hosanna-bridge-targets/web/` owns browser emulation.
- `src/hosanna-bridge-targets/common/` owns shared SceneGraph definitions and
  emulation helpers.

Roku playback uses SceneGraph media APIs. Browser playback and casting stay in
the web bridge.
