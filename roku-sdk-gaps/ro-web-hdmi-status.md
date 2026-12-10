# Plan: Web roHdmiStatus Completion

## Gap

`WebRoHdmiStatus` currently defaults to HDMI connected and HDCP active. Browsers cannot directly expose HDMI cable or HDCP status through normal web APIs, so the current defaults are misleading and can hide platform-specific behavior differences.

## Target Files

- `src/hosanna-bridge-targets/web/brs/WebRoHdmiStatus.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoHdmiStatus.test.ts`
- `src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts` if display/DRM state is shared.
- Web build/device config files for a forced HDMI/HDCP simulation profile.

## Principles

1. Do not claim real HDMI/HDCP state on web when the browser cannot know it.
2. Support deterministic simulation through config and tests.
3. Keep return values compatible with Roku callers while making unsupported behavior explicit.

## Implementation Plan

1. Inventory the `roHdmiStatus` method surface and compare current web behavior with Roku expectations.
2. Add a `device.forcedHdmiStatus` or equivalent web profile config covering:
   - HDMI connected/disconnected
   - HDCP active by version
   - Current HDCP version
   - Unsupported/unknown state
3. Replace default connected/active constants with a documented web default:
   - Prefer unknown/unsupported if the caller can handle it.
   - Otherwise use conservative simulated values from config.
4. Consider integration with browser DRM probing:
   - Use EME support from the `WebRoDeviceInfo` DRM plan as an input to HDCP-like simulation only when meaningful.
   - Do not equate Widevine support with physical HDMI/HDCP status.
5. Wire tests for forced connected, forced disconnected, forced HDCP inactive, unknown default, and version-specific checks.
6. Document the browser limitation in the class and plan acceptance notes.

## Acceptance Checks

- No default method silently reports HDMI connected and HDCP active without a configured simulation.
- Forced web config can deterministically simulate common HDMI/HDCP states.
- Tests cover unknown/default behavior and all forced states.
- DRM/EME probing is not misrepresented as physical HDMI status.
