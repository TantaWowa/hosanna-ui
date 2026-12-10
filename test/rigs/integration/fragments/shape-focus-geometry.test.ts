import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

for (const images of [false, true]) {
  test(`preserves a bound badge through style swaps and geometry rebinding (${images ? 'images' : 'automatic'})`, async ({ hs }) => {
    await openRig(hs, 'Fragment Shape Focus', 'fragmentShapeFocusToggle', images ? { fragmentBadgeImages: 'true' } : {});
    if (images) await waitForText(hs, hs.control.byId('fragmentBadgeRenderingMode'), 'Badge rendering: generated-image fallback');
    const report = hs.control.byId('fragmentShapeFocusReport');
    const toggle = hs.control.byId('fragmentShapeFocusToggle');
    const rebind = hs.control.byId('fragmentShapeFocusRebind');
    await waitForText(hs, report, 'PASS | normal | 48 x 48 @ 32,32');
    await toggle.activate();
    await waitForText(hs, report, 'PASS | focused | 48 x 48 @ 32,32');
    await hs.proof.capture('focused-bound-badge', { controls: { report }, includeLogs: true });
    await hs.remote.press('Right');
    await hs.wait.forFocus(rebind);
    await rebind.activate();
    await waitForText(hs, report, 'PASS | focused | 72 x 64 @ 120,64');
    await hs.remote.press('Left');
    await hs.wait.forFocus(toggle);
    await toggle.activate();
    await waitForText(hs, report, 'PASS | normal | 72 x 64 @ 120,64');
    await toggle.activate();
    await waitForText(hs, report, 'PASS | focused | 72 x 64 @ 120,64');
    await hs.remote.press('Right');
    await hs.wait.forFocus(rebind);
    await rebind.activate();
    await waitForText(hs, report, 'PASS | focused | 48 x 48 @ 32,32');
    await hs.remote.press('Left');
    await hs.wait.forFocus(toggle);
    await toggle.activate();
    await waitForText(hs, report, 'PASS | normal | 48 x 48 @ 32,32');
    await hs.proof.capture('rebound-badge-normal', { controls: { report }, includeLogs: true });
  });
}
