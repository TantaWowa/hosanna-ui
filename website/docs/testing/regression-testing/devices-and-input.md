---
sidebar_position: 8
id: testing-regression-devices-and-input
title: Devices, Browsers, and Input Methods
description: Select Hosanna test targets and use their supported remote, touch, text, screenshot, and deep-link capabilities.
---

# Devices, Browsers, and Input Methods

Test the Roku application in the owned browser simulator and on physical Roku hardware. Both use semantic Hosanna locators and assertions; their input and capture transports differ.

## Select a target

`HosannaTestConfig` accepts `platform`, `target`, `appConfig`, and `device`. Environment variables override the first two when config does not set them:

```bash
HS_TEST_PLATFORM=browser HS_TEST_TARGET=web npm run test:ui
HS_TEST_PLATFORM=roku HS_TEST_TARGET=device npm run test:ui
```

Use `browser` with target `web` for the simulator and `roku` with target `device` for hardware. The checked-in Samples scripts select these combinations.

Select target-specific tests in TypeScript:

```typescript
import { createHosannaTestTarget } from '@tantawowa/hosanna-tools/testing';
import config from '../hosanna-test.config';

const target = createHosannaTestTarget(config);

test.runIf(target.matches({ platform: 'roku', target: 'device' }))(
  'captures a Roku screenshot',
  async ({ hs }) => {
    await hs.screenshot.capture('roku-home');
  },
);
```

## Current capability matrix

The runtime descriptor reports these capabilities for the two supported test paths. Full-run video is configured separately; see [Video Recording](./video.md).

| Capability | Browser simulator | Physical Roku |
| --- | --- | --- |
| Remote-style keys | Debugger input commands | ECP |
| Touch | Browser transport; see the fixture limitation below | No |
| Text entry | Focused HTML input | No shared text-entry transport |
| Deep link | App relaunch | ECP relaunch arguments |
| Screenshot | Playwright | Roku developer interface |
| Registry | Shared command plane | Shared command plane |
| Logs | App/debugger logs | App/debugger and Roku logs |

Call `hs.app.capabilities()` when a shared test can adapt safely; otherwise make the target requirement explicit with `test.runIf`.

## Input APIs

Remote and keyboard-style input use the same semantic keys:

```typescript
await hs.remote.press('Right');
await hs.remote.pressSequence(['Down', 'Down', 'Select']);
await hs.remote.keyDown('Right');
await hs.remote.keyUp('Right');
```

The browser simulator sends these through the Hosanna debugger input
path. A Roku device uses ECP. This tests application navigation semantics
without pretending the transports are identical, and it does not replace a
real-remote timing test on TV hardware.

The public client exposes these calls for browser contexts created with touch
enabled:

```typescript
await hs.touch.tap(hs.control.byTestId('touch-card'));
await hs.touch.swipe({
  from: { x: 900, y: 700 },
  to: { x: 900, y: 300 },
  durationMs: 250,
});
```

`tap(locator)` uses serialized control bounds. Prefer it over coordinates. The current public client has no separate pointer/mouse API; do not claim mouse coverage from a touch or remote test.

In the current launcher, a browser reattached through `connectOverCDP` can
advertise touch while Playwright rejects `touchscreen.tap` because `hasTouch`
was not enabled when that persistent context was created.
The framework journeys use the
`test/rigs/integration/support/browser.ts` helper to dispatch CDP touch events at the
center of semantic control bounds. Treat that helper as a documented browser
transport workaround until the owned context enables Playwright touch directly.

The same helper covers pointer activation with a real mouse click. It connects
to the fixture's `browserCdpEndpoint`, finds the owned test page, and clicks the
center of semantic control bounds. The pointer test is restricted to
`{ platform: 'browser', target: 'web' }`. Keep host-specific extensions like these
in simulator-specific helpers.

Text entry is browser-only and fills the focused native HTML input after activating the Hosanna control. Pass an `envSecret` result for credentials so serialized diagnostics contain only the secret label.

## Run browser tests

Run `npm run test:ui` from an app starter. In the framework checkout, use `npm --prefix test/rigs run test:journeys:web` for the semantic journeys. Pass a journey file after `--` to run one.

Keep browser and hardware results labeled separately. Use physical Roku for
remote timing, native rendering, decoder, accessibility, device services, and
performance. See [Device and Resolution](../../javascript-runtime-device-and-resolution.mdx)
for design coordinates and screen metrics.

## Physical Roku setup

Reserve a Roku through Device Deck. Use the address and developer credentials for that device in the app's test configuration. Hardware tests also need ECP, installer and screenshot access, a reachable debug log port, and any asset servers required by the app. See [Serve assets for physical Roku](./setup.md#serve-assets-for-physical-roku).

Set `HS_TEST_DEBUG_HOST` only when automatic LAN selection chooses an address the Roku cannot reach. Keep device credentials out of source and uploaded artifacts.
