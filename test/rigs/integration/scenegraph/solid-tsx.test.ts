import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';

// Native SG descendants are outside the Hosanna control tree. Check text
// directly in the emulator and capture those same visible states on Roku.
async function checkLabels(hs: HosannaTestClient, title: string | RegExp, count: number) {
  if (!hs.descriptor.browserCdpEndpoint) return;
  await withBrowserPage(hs, async page => {
    await page.getByText(title, { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('Signal value ' + count, { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('BaseApp timer fired', { exact: true }).waitFor({ state: 'visible' });
  });
}

test('BaseApp retains a Solid Task result under a cover and discards a late result after disposal', async ({ hs }) => {
  const screen = await openRig(hs, 'Solid TSX', 'solidScreen', { contentId: 'Lakeview' });
  await hs.wait.forFocus(screen);
  await checkLabels(hs, 'Lakeview', 0);
  await hs.screenshot.capture('solid-before');

  const firstRequest = Date.now();
  await hs.remote.press('Select');
  await hs.wait.forLog({ since: firstRequest, message: /SolidCounter.*update.*Updates 1/ });
  const taskTitle = /^Resource title 1 from Task default-\d+$/;
  await checkLabels(hs, taskTitle, 1);
  await hs.wait.forFocus(screen);
  await hs.screenshot.capture('solid-after');

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('solidReveal'));
  await hs.remote.press('Select');
  await hs.wait.forFocus(screen);
  await checkLabels(hs, taskTitle, 1);
  await hs.remote.press('Left');
  await hs.wait.forFocus(hs.control.byId('dialogButton0'));
  await hs.remote.press('Select');
  await hs.wait.forFocus(screen);

  // Play dispatches Wait3Seconds and immediately dismisses. Reopen before
  // that request settles, then verify its result neither renders nor refocuses.
  const secondRequest = Date.now();
  await hs.remote.press('Play');
  const reopen = hs.control.byId('solidReturn');
  const summary = hs.control.byId('solidSummary');
  await hs.wait.forFocus(reopen);
  await waitForText(hs, summary, /Mounts 1\s+Timers 1\s+Presses 2\s+Settled 1\s+Updates 1\s+Cleanups 1/);
  await hs.remote.press('Select');
  await hs.wait.forFocus(screen);
  await hs.wait.forLog({ since: secondRequest, message: /SolidCounter.*settled.*Mounts 2.*Settled 2/ });
  await checkLabels(hs, 'Lakeview', 0);
  await hs.wait.forFocus(screen);
  await hs.screenshot.capture('solid-fresh');
  await hs.remote.press('Back');
  await hs.wait.forFocus(reopen);
  await waitForText(hs, summary, /Mounts 2\s+Timers 2\s+Presses 2\s+Settled 2\s+Updates 1\s+Cleanups 2/);
});
