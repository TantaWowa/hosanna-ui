# Plan: Web roDeviceInfo Completion

## Gap

`WebRoDeviceInfo` is still mostly a simulator scaffold. Many methods return fixed placeholder values for device identity, display, network, DRM, locale, codec support, memory, HDMI, app-focus events, and input timing. This can leak fake Roku-like values into shared code, as seen with `GetIPAddrs()` advertising `192.0.2.100` instead of the web emulator host.

## Target Files

- `src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.test.ts`
- `src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts`
- `src/hosanna-ui/targets/web/app/*device*` and web launch/profile code, if device-profile data already exists there.
- Vite/dev-server support only if a value cannot be discovered from browser APIs, for example a LAN host when the page is opened through `localhost`.

## Principles

1. Keep shared code using `roDeviceInfo`; do not add web-only branches in callers to compensate for missing bridge behavior.
2. Prefer real browser APIs or existing Hosanna web device/profile config over hard-coded simulator constants.
3. When browsers cannot expose a Roku API equivalent, return an explicit simulated or unsupported value and document it in tests.
4. Keep `device.forcedDeviceInfo` overrides working for deterministic tests and rigs.
5. Do not use asynchronous browser APIs in synchronous `roDeviceInfo` methods unless values are snapshotted during startup.

## Implementation Plan

1. Inventory every `ISGRODeviceInfo` method currently implemented by `WebRoDeviceInfo` and mark it as real, config-backed, simulated, or unsupported.
2. Add a small internal snapshot object for web runtime device info so methods share one source of truth instead of scattered constants.
3. Network:
   - Use `globalThis.location.hostname` for `GetIPAddrs()` and `GetConnectionInfo()` when the emulator is loaded by LAN IP or hostname.
   - Use `navigator.onLine` for `GetInternetStatus()`, `ForceInternetStatusCheck()`, and link status.
   - Use `navigator.connection?.effectiveType/type` only as an optional hint for `GetConnectionType()`.
   - Add a dev-server-provided LAN host override if `localhost` must advertise a reachable phone/controller URL.
4. Display and resolution:
   - Derive `GetDisplaySize()`, `GetDisplayProperties()`, `GetUIResolution()`, `GetDisplayMode()`, and aspect ratio from the active Hosanna web device profile, launch args, or `window.screen`.
   - Keep supported graphics resolutions tied to Hosanna-supported design resolutions, not a fixed FHD list.
5. Codec and DRM:
   - Implement `CanDecodeAudio()` and `CanDecodeVideo()` with `HTMLMediaElement.canPlayType()`.
   - Use MediaCapabilities when available for richer decode info.
   - Replace fake Widevine data with EME probing via `navigator.requestMediaKeySystemAccess()` or return unsupported/unknown.
6. Locale and time:
   - Use `Intl.DateTimeFormat().resolvedOptions()` and `navigator.language/languages` for locale, time zone, caption language, and clock-format defaults.
   - Keep country code config-backed because browsers do not reliably expose it.
7. Identity and privacy:
   - Replace fixed IDs (`ad-id-12345`, `client-id-98765`, `device-unique-id-123`, `rida-id`) with either stable localStorage IDs or documented empty/unsupported values, depending on Roku compatibility needs.
   - Respect browser privacy constraints; never infer ad IDs.
8. Events and message port:
   - Wire app focus events to `visibilitychange`, `focus`, and `blur`.
   - Wire internet/link events to `online` and `offline`.
   - Keep unsupported event types explicit instead of logging success.
   - Finish `SetMessagePort()` / `dispose()` ownership behavior or document why web message ports do not need reference management.
9. Miscellaneous:
   - Replace `GetGeneralMemoryLevel()` with `performance.memory` or `navigator.deviceMemory` where available, otherwise unknown.
   - Replace audio/HDMI/store-demo placeholders with config-backed or unsupported values.
   - Revisit `HasFeature()` and align feature names with Roku expectations and Hosanna web capabilities.
10. Rewrite tests so they assert real browser/config mapping and explicit unsupported behavior, not placeholder constants.

## Acceptance Checks

- No default method returns fake fixture values such as `192.0.2.100`, `ad-id-12345`, `device-unique-id-123`, `Roku Ultra`, or fake Widevine support.
- Loading the web emulator by LAN IP makes `GetIPAddrs()` advertise that host to shared code.
- Loading by `localhost` either reports `localhost` or a documented dev-server LAN override.
- `device.forcedDeviceInfo` still overrides every supported method for deterministic tests.
- Tests cover at least network, display, codec, locale/time, identity, event enablement, and unsupported behavior.
- Shared game code continues to call `roDeviceInfo`; no web-only caller workaround is required.
