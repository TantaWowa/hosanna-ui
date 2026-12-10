# Plan: Web roAppManager Completion

## Gap

`WebRoAppManager` still contains default return values and TODO-only methods for screensaver timing, app installation checks, now-playing metadata, sign-in state, voice action strings, channel-store springboard, and voice action selection. These defaults make shared Roku-style code appear to succeed while the web runtime has not actually modeled the behavior.

## Target Files

- `src/hosanna-bridge-targets/web/brs/WebRoAppManager.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoAppManager.test.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts` where app/device state overlaps.
- `src/hosanna-ui/targets/web/app/*` launch/config code for app metadata and user/session state.
- `src/hosanna-bridge-targets/web/sg/WebSGChannelStore.ts` and `src/hosanna-bridge-targets/web/brs/WebRoChannelStore.ts` for store springboard integration.

## Principles

1. Do not fake success for app-manager features that the browser cannot provide.
2. Prefer deterministic config-backed web simulation over hard-coded constants.
3. Preserve the Roku-style synchronous method surface while using stored snapshots for browser state.
4. Keep unsupported behavior explicit and test-covered.

## Implementation Plan

1. Inventory every `ISGROAppManager` method used by apps and tests, then classify each method as browser-backed, Hosanna-config-backed, simulated, or unsupported.
2. Screensaver:
   - Track user activity from keyboard, mouse, pointer, gamepad, and remote-input adapters.
   - Implement `GetTimeSinceLastKeypress()` / screensaver-related timing from shared input activity state where possible.
   - Define how browser visibility/idle APIs affect screensaver state.
3. App installation:
   - Replace `IsAppInstalled()` default false with a registry/config-backed answer for known app IDs.
   - Return false only for genuinely unknown IDs.
4. Now-playing metadata:
   - Store the latest metadata in a web app manager state object.
   - If Media Session API is available, map supported fields into `navigator.mediaSession.metadata`.
   - Test both browser-supported and unsupported paths.
5. User sign-in state:
   - Persist web simulation state in app config or localStorage.
   - Expose a deterministic default and a way for tests/rigs to force signed-in/signed-out.
6. Voice actions:
   - Store voice action strings and expose them to any web voice/input simulation layer.
   - Mark real system voice action selection unsupported unless a browser implementation exists.
7. Channel store springboard:
   - Route app-manager springboard calls into the existing web channel-store simulation.
   - Return explicit status when no store simulation is configured.
8. Rewrite tests so they verify state transitions, metadata persistence, Media Session integration, unsupported returns, and forced config behavior.

## Acceptance Checks

- No method returns a placeholder just because implementation is missing.
- Screensaver/user-activity timing is based on real web input state or documented simulated state.
- Now-playing metadata is observable in web state and uses Media Session when available.
- App install and channel store behavior are config-backed and deterministic.
- Unsupported browser-only gaps return explicit false/status values with tests.
