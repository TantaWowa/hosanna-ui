---
sidebar_position: 3
id: testing-regression-writing-and-running
title: Writing and Running Tests
description: Write stable Hosanna Vitest scenarios with semantic locators, waits, preconditions, and assertions.
---

# Writing and Running Tests

A Hosanna regression test is regular Vitest TypeScript with an `hs` fixture. The fixture talks to the running application's test command plane; it does not query implementation-specific browser DOM paths.

## Test anatomy

```typescript title="integration/smoke/launch.test.ts"
import { test, expect } from '../fixture';

test('starts an isolated sample app and exposes the command plane', async ({ hs }) => {
  const status = await hs.wait.forData(
    () => hs.app.status(),
    value => value?.phase === 'ready',
    { timeoutMs: 30_000, stableMs: 200, description: 'ready test status' },
  );
  expect(status).toMatchObject({
    phase: 'ready',
    testRunId: hs.descriptor.testRunId,
    appId: hs.descriptor.appId,
  });
  expect((await hs.views.hierarchy()).length).toBeGreaterThan(0);
  await expect(hs.logs).toHaveNoErrors();
});
```

The launch handshake protects against accidentally attaching to an old process: app ID, test-run ID, and `ready` phase must match before tests begin.

## Prefer semantic locators

Use stable application IDs or explicit test IDs:

```typescript
const menu = hs.control.byId('sideMenu');
const card = hs.control.byTestId('featured-card');
```

`state()` requires one match. If a repeated component intentionally shares an ID, scope it in application data or use `allById` and assert why a particular item is selected. Do not use a DOM selector or serialized hierarchy position.

Images have equivalent locators and CollectionView-aware lookup:

```typescript
const image = hs.image.inCollectionCell({
  collectionId: 'collectionView',
  rowId: 'featured',
  cellIndex: 0,
  imageId: 'poster',
});

await expect(image).toBeLoadedImage({ minWidth: 1, minHeight: 1 });
```

## Wait for outcomes

The client includes waits for screens, controls, focus, properties, logs, arbitrary data, images, and an idle hierarchy/focus frame.

```typescript
await hs.remote.press('Right');
await hs.wait.forFocus({ id: 'secondCard' }, {
  stableMs: 200,
  description: 'second card after remote navigation',
});
```

Use `hs.pause(milliseconds, reason)` only when the external system provides no observable readiness signal. The required reason makes exceptional timing waits visible in command diagnostics.

## Reset state with preconditions

The fixture applies `defaultPrecondition` before each test. A precondition can clear or seed the registry, relaunch the app, and wait for its known initial screen.

```typescript
const cleanLaunch = async ({ hs }) => {
  await hs.registry.clear();
  await hs.app.relaunch();
  await hs.wait.forScreen('springboard', {
    stableMs: 250,
    description: 'clean sample springboard',
  });
};
```

Register it in `hosanna-test.config.ts`, then apply another state explicitly when a test needs it:

```typescript
await hs.state.apply('restoredSelection');
```

Applications can use this pattern for signed-out, privacy-required,
incompatible-version, or subscriber states. Application state names and
registry keys do not belong in Hosanna Tools.

## Inputs and assertions

The public client includes:

- `hs.remote.press`, `pressSequence`, `keyDown`, and `keyUp`;
- `hs.touch.tap`, `tapAt`, and `swipe` when the owned browser context has touch enabled;
- `hs.text.enter` on browser emulator sessions;
- `hs.control`, `hs.focus`, `hs.screen`, `hs.collection`, `hs.image`, and `hs.logs` assertions;
- `hs.app.reload`, `relaunch`, and `deepLink` where the target supports them.

Check `hs.app.capabilities()` or select the target before calling target-specific APIs. A capability error is preferable to silently skipping an interaction.

The current sample suite uses its browser-only CDP helper for touch because a
browser reached through `connectOverCDP` can report touch capability while
Playwright's `touchscreen.tap` still rejects the reattached context when
`hasTouch` was not enabled at context creation. The helper dispatches real CDP
touch events at semantic control bounds; it is an explicit host workaround,
not a replacement locator API.

## Run the suite or one scenario

From a generated app starter, run the suite or pass a Vitest test filter:

```bash
npm run test:ui
npm run test:ui -- browse-playback.test.ts
npm run test:ui -- -t "browses, plays and replays"
HS_TEST_HEADED=1 npm run test:ui
```

For the integration layout in the [setup guide](./setup.md), use `npx vitest run --config vitest.integration.config.ts`. Set `HOSANNA_TEST_VERBOSE=1` for runtime diagnostics.

## Update expected images deliberately

After reviewing a visual change, re-run the individual test with `HS_UPDATE_SCREENSHOTS=1` to update its baseline. Inspect the changed image before committing. See [Images and visual regression](./images.md).

## Keep each test independent

- Begin from a named precondition.
- Assert the postcondition of each action before sending the next one.
- Do not rely on test ordering.
- Avoid mutable application data shared with another concurrent run.
- Keep `fileParallelism: false` while the suite owns a single runtime.
- Put repeated application navigation in `integration/support/`; keep generic lifecycle and artifact behavior in Hosanna Tools.

Next: [Reports and Failure Investigation](./reports-and-failures.md).

Examples in the monorepo include `test/rigs/integration/navigation/history.test.ts` and `test/rigs/integration/collection/selection.test.ts`.
