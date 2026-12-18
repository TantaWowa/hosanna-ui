import { test } from '../fixture';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';

test('a Hosanna button updates a typed Solid child on the same scene', async ({ hs }) => {
  const button = await openRig(hs, 'Solid TSX', 'solidIncrement');
  await hs.wait.forFocus(button);
  await withBrowserPage(hs, async page => {
    const label = (count: number) => page.getByText('Signal value ' + count, { exact: true });
    await label(0).waitFor({ state: 'visible' });
    await hs.screenshot.capture('solid-before');
    await hs.remote.press('Select');
    await label(1).waitFor({ state: 'visible' });
    await label(0).waitFor({ state: 'hidden' });
    await hs.wait.forFocus(button);
    await hs.screenshot.capture('solid-after');
  });
});
