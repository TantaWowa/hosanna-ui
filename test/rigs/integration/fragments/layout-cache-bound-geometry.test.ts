import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

for (const images of [false, true]) {
  test(`preserves measured duration widths across cached instances and repeated rebinding (${images ? 'images' : 'automatic'})`, async ({ hs }) => {
    await openRig(hs, 'Fragment Layout Cache', 'layoutCacheRebind', images ? { fragmentBadgeImages: 'true' } : {});
    if (images) await waitForText(hs, hs.control.byId('fragmentBadgeRenderingMode'), 'Badge rendering: generated-image fallback');
    const report = hs.control.byId('layoutCacheReport');
    const measurements = hs.control.byId('layoutCacheMeasurements');
    const rebind = hs.control.byId('layoutCacheRebind');
    await waitForText(hs, report, 'PASS | original | cache enabled | 28:31 + 01:19:03');
    await hs.proof.capture('cached-short-and-long-duration', { controls: { report, measurements }, includeLogs: true });
    await rebind.activate();
    await waitForText(hs, report, 'PASS | swapped | cache enabled | 28:31 + 01:19:03');
    await hs.proof.capture('rebound-duration-widths', { controls: { report, measurements }, includeLogs: true });
    await rebind.activate();
    await waitForText(hs, report, 'PASS | original | cache enabled | 28:31 + 01:19:03');
    await rebind.activate();
    await waitForText(hs, report, 'PASS | swapped | cache enabled | 28:31 + 01:19:03');
    await rebind.activate();
    await waitForText(hs, report, 'PASS | original | cache enabled | 28:31 + 01:19:03');
    await hs.proof.capture('restored-cached-duration-widths', { controls: { report, measurements }, includeLogs: true });
  });
}
