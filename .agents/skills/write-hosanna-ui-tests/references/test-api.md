# Hosanna Vitest regression test API

## Lifecycle and state

```ts
await hs.state.apply('guest');
await hs.app.reload();
await hs.app.relaunch();
await hs.app.deepLink(await discoverRealProgramme(hs));
const status = await hs.app.status();
```

## Build config and target selection

Test config accepts a non-secret launch overlay. Select the normal
non-production environment for live integration coverage, then add the smallest
target-specific override required by the scenario:

```ts
environment: 'dev',
buildConfig: ({ platform, target }) => ({
  remoteDebug: { isEnabled: true },
  ...(target === 'web'
    ? { channelStore: { testMode: { enabled: true } } }
    : {}),
}),
```

At collection time, select tests with ordinary Vitest conditionals:

```ts
const target = createHosannaTestTarget(config);

test.runIf(target.matches({ platform: 'roku', target: 'device' }))('Roku device', async ({ hs }) => {});
test.runIf(target.matches({ platform: ['roku', 'web'] }))('runtime', async ({ hs }) => {});
test.runIf(target.matches({ target: 'web' }))('browser flavours', async ({ hs }) => {});
```

Use the real non-production service by default for content compatibility. Put
credentials in `envSecret` declarations and ignored app secrets, not the launch
descriptor. Do not commit a replacement content catalogue merely to stabilize
titles or artwork.

## Stable locators and inspection

```ts
const play = hs.control.byId('playButton');
const alternate = hs.control.byTestId('product-play');
const intentionallyRepeated = await hs.control.allById('railCard');
await play.state();
await hs.views.hierarchy();
await hs.focus.current();
await hs.screen.current();
await hs.collection.byId('homeRail').rows();
await hs.collection.byId('homeRail').state();
await hs.registry.get();
await hs.registry.get('app.currentLanguageCode');
```

Collection rows expose stable semantic metadata (`dataSourceRowId`,
`dataSourceRowType`, `dataSourceSettingsKey`, and `dataSourceItemCount`) plus
rendered cell item data. Locate rows by those fields; never persist row indexes
when the application is free to reorder its home feed. Indexes may be used only
at runtime to drive focus to a row found by a semantic predicate.

A locator must resolve exactly once. Use `allById`/`allByTestId` only when the test intentionally needs multiple results. Use neither `_hid` nor host selectors in test source.

For service-driven feeds, create application-owned helpers that:

- wait for a minimum semantic shape;
- find exactly one row by ID/type/settings key;
- navigate using the runtime row index;
- return runtime content IDs for deep-link or playback tests;
- include observed semantic metadata in failure messages.

## Image readiness

Image locators read image state from Hosanna inspection:

```ts
const hero = hs.image.byId('heroImage');
const buttonBackground = hs.image.within(
  hs.control.byId('playButton'),
  { id: 'backgroundImage' },
);
const cellPoster = hs.image.inCollectionCell({
  collectionId: 'collectionView',
  rowSettingsKey: 'rows.regular',
  cellIndex: 0,
  imageId: 'poster',
});

await cellPoster.waitForLoaded({
  uri: /^https?:\/\//,
  requireBitmapSize: true,
});
await expect(cellPoster).toBeLoadedImage({
  minWidth: 1,
  minHeight: 1,
});
```

The default assertion requires a non-empty URI, `loadStatus: "ready"`,
positive rendered width/height, and positive decoded bitmap dimensions. Use
exact `width` and `height` for fixed-layout controls. Assert `loadWidth` and
`loadHeight` only where the control requests a fixed decode size; zero is valid
when the runtime decodes at the source size. Set `requireBitmapSize: false`
only for a target that cannot expose decoded dimensions.

## Input

```ts
await hs.remote.press('Left');
await hs.remote.pressSequence(['Down', 'Down', 'Select']);
await hs.remote.keyDown('Select');
await hs.remote.keyUp('Select');
await hs.touch.tap(play);
await hs.touch.tapAt({ x: 400, y: 300 });
await hs.touch.swipe({ from: { x: 900, y: 700 }, to: { x: 300, y: 700 } });
await hs.text.enter(hs.control.byId('email'), hs.secrets.subscriberEmail);
await play.activate();
```

Browser-only Channel Store outcomes are selected through the registry-backed test helper:

```ts
await hs.mocks.channelStore.setPurchaseOutcome('success');
await hs.mocks.channelStore.setPurchaseOutcome('cancelled');
await hs.mocks.channelStore.setPurchaseOutcome('failed');
```

The helper rejects physical Roku. Roku Pay tests must use billing testing and a Roku test user, then verify the app's post-OS-dialog state and entitlement.

## Waits

```ts
await hs.wait.forScreen('home');
await hs.wait.forControl({ id: 'playButton', visible: true, enabled: true });
await hs.wait.forFocus(play);
await hs.wait.forProperty(play, 'state.loading', false);
await hs.wait.forLog({ level: 'info', message: /playback started/ });
await hs.wait.forData(readData, data => data.length > 0);
await hs.wait.forIdle();
await hs.wait.forImage(hs.image.byId('heroImage'));
```

Every wait accepts `timeoutMs`, `intervalMs`, `stableMs`, and `description`.

## Assertions and diagnostics

```ts
await expect(play).toExist();
await expect(play).toBeVisible();
await expect(play).toBeFocused();
await expect(play).toHaveState({ canReceiveFocus: true });
await expect(hs.image.byId('heroImage')).toBeLoadedImage();
await expect(hs.logs).toHaveNoErrors();
await hs.screenshot.capture('product-loaded');
```

## Visual proofs and reports

Capture evidence at meaningful acceptance states:

```ts
await hs.proof.capture('product-play-focused', {
  controls: {
    productCard: hs.control.byId('productCard'),
    playButton: hs.control.byId('playButton'),
  },
  images: {
    hero: hs.image.byId('heroImage'),
  },
  includeHierarchy: false,
  includeLogs: true,
});
```

The proof directory contains the screenshot plus `proof.json`, which records
the current screen, focus, requested control states, and loaded image state. A proof makes the run
reviewable; it does not pass the test. Pair it with structural/state assertions.
Use `hs.screenshot.match(...)` only when the exact rendered appearance is a
requirement and the application deliberately maintains a baseline for that
platform and target.

Screenshot and proof capture wait for 300ms of stable hierarchy/focus by
default, then apply a short platform render-settle delay and minimum spacing
between captures. Configure defaults with `screenshot` in
`integration/hosanna-test.config.ts`, or pass `waitForStable`, `timeoutMs`,
`stableMs`, `settleMs`, and `minIntervalMs` to a specific capture.

The stable-frame check does not require the normal framework phase to be
`ready` when a visible screen or focused modal is already inspectable. This is
important for intentional boot-blocking privacy and incompatible-version
dialogs. Always wait for and assert the modal control before capturing it.

Applications enable the reusable report with:

```ts
import { createHosannaReporter } from '@tantawowa/hosanna-tools/testing/vitest/reporter';
import hosannaTestConfig from './integration/hosanna-test.config';

// integration/hosanna-test.config.ts
export default defineHosannaTestConfig({
  // ...
  video: true,
});

// vitest.integration.config.ts
export default defineConfig({
  reporters: ['default', createHosannaReporter(hosannaTestConfig)],
});
```

`video: true` records the complete owned browser run as WebM at the browser
viewport size. Use `video: { size: { width, height } }` for a smaller artifact.
The setting is ignored for device and simulator targets. Browser recording has
no audio and is evidence only, not a replay format.

Each run produces:

```text
test-results/
  latest.html
  latest.json
  <testRunId>/
    report.html
    report.json
    run.json
    <platform>-<target>/
      run.webm
      proofs/<test>/<proof>/
        screenshot.png
        proof.json
      failures/<test>/
        screenshot.png
        hierarchy.json
        focus.json
        debug-context.json
        logs.txt
        commands.jsonl
```

The report includes every Vitest result, embeds the named proofs, and embeds
the full-run WebM when enabled. Capture only the states a reviewer needs to
understand the requirement.

Use raw typed commands only when a first-class helper does not cover the requirement:

```ts
await hs.debug.command(RemoteDebugCommand.UpdateRegistry, {
  key: 'locale',
  value: 'es',
});
```

## MCP authoring mapping

| Interactive authoring action | Deterministic test source |
|---|---|
| MCP `send_key Left` | `await hs.remote.press('Left')` |
| MCP hierarchy lookup | `hs.control.byId(...)` |
| MCP focus lookup | `await hs.wait.forFocus(...)` |
| MCP registry clear | `await hs.registry.clear()` |
| MCP screenshot used as evidence | `await hs.proof.capture(...)` |
| Explicit screenshot-only capture | `await hs.screenshot.capture(...)` |
| MCP log search | `await hs.logs.find(...)` |
| MCP raw remote command | `await hs.debug.command(...)` |
