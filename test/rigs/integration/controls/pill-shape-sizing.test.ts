import { test, expect } from '../fixture';
import { semanticValue, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('reuses pill recipes across widths and retains focus through matching-height changes', async ({ hs }) => {
  const isRoku = hs.descriptor.platform === 'roku';
  if (isRoku) {
    await hs.app.deepLink({ defaultSpringboardRig: 'Pill Shape Sizing', noAutoOpenLastScreen: 'true' });
    await hs.wait.forData(() => hs.app.status(), status =>
      status.phase === 'ready' && status.testRunId === hs.descriptor.testRunId && status.appId === hs.descriptor.appId,
      { timeoutMs: 60_000, stableMs: 250 },
    );
    await hs.control.byId('pillResize').waitFor({ visible: true, stableMs: 250 });
  } else {
    await openRig(hs, 'Pill Shape Sizing', 'pillResize');
  }
  const resize = hs.control.byId('pillResize');
  const captureOptions = isRoku ? { waitForStable: false, settleMs: 500 } : {};
  const activate = hs.control.byId('pillActivate');
  await hs.wait.forFocus(resize);
  await waitForText(hs, hs.control.byId('pillSizingStatus'), 'Size: 240 x 80; Activated: 0');
  for (const [id, width] of [
    ['pillCircle80', 80], ['pillWide80', 240], ['pillTimeline80', 1640],
  ] as const) {
    const shape = hs.control.byId(id);
    await expect(shape).toBeVisible();
    const state = await shape.state();
    expect(state.width).toBe(width);
    expect(state.height).toBe(80);
  }
  await hs.screenshot.capture('pill-80-before-resize', captureOptions);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('pillSizingStatus'), 'Size: 620 x 100; Activated: 0');
  await expect(resize).toBeFocused();
  expect(semanticValue(await resize.state(), 'width')).toBe(620);
  expect(semanticValue(await resize.state(), 'height')).toBe(100);
  await hs.screenshot.capture('pill-100-after-resize', captureOptions);
  await hs.remote.press('Right');
  await hs.wait.forFocus(activate);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('pillSizingStatus'), 'Size: 620 x 100; Activated: 1');
  await hs.remote.press('Left');
  await hs.wait.forFocus(resize);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('pillSizingStatus'), 'Size: 240 x 80; Activated: 1');
  await expect(resize).toBeFocused();
  await hs.screenshot.capture('pill-restored-80', captureOptions);
});
