import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { clickWithPointer } from '../support/browser';
import { openRig } from '../support/rig';

test('nested pop returns focus to the root screen', async ({ hs }) => {
  const tab = await openRig(hs, 'AggregateTransition', 'nestedPop');
  await expect(tab).toBeVisible();
  await clickWithPointer(hs, tab);

  const push = hs.control.byId('Button1');
  const pop = hs.control.byId('Button2');
  const depth = hs.control.byId('navigationDepth');
  await waitForText(hs, depth, 'Navigation Child View Index 0');
  await clickWithPointer(hs, push);
  await waitForText(hs, depth, 'Navigation Child View Index 1');
  await clickWithPointer(hs, push);
  await waitForText(hs, depth, 'Navigation Child View Index 2');
  await hs.wait.forFocus(pop);
  await hs.screenshot.capture('nested-pop-before');

  await hs.remote.press('Select');
  await waitForText(hs, depth, 'Navigation Child View Index 0');
  await hs.wait.forFocus(push);
  await hs.screenshot.capture('nested-pop-after');

  await clickWithPointer(hs, push);
  await waitForText(hs, depth, 'Navigation Child View Index 1');
});
