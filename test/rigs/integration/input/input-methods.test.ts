import { test, expect } from '../fixture';
import {
  clickWithPointer,
  dragBetweenControlsWithPointer,
  dragBetweenControlsWithTouch,
  dragWithPointer,
  dragWithTouch,
  tapWithTouch,
  withBrowserPage,
} from '../support/browser';
import { openRig } from '../support/rig';
import { waitForText } from '../support/assertions';
import { isBrowserTarget, isDesktopWebTarget, isTouchBrowserTarget } from '../support/target';

test.runIf(isBrowserTarget)('records keyboard key-down and key-up input', async ({ hs }) => {
  const pop = await openRig(hs, 'NavigationRigView', 'Button2');
  const push = hs.control.byId('Button1');
  await hs.wait.forFocus(pop);

  await withBrowserPage(hs, async page => {
    await page.keyboard.down('ArrowDown');
    await hs.wait.forFocus(push);
    await page.keyboard.up('ArrowDown');
  });
  await expect(push).toBeFocused();
});

test.runIf(isBrowserTarget)('enters text through the browser-owned text transport', async ({ hs }) => {
  await openRig(hs, 'TextEditBoxRig', 'textEditBox');

  await withBrowserPage(hs, async page => {
    const input = page.locator('input:focus');
    await input.waitFor({ state: 'visible' });
    await input.fill('Hosanna regression');
    await input.press('Enter');
  });
  await hs.control.byId('textValue-updated').waitFor({ visible: true });
});

test.runIf(isTouchBrowserTarget)('activates a control using touch input', async ({ hs }) => {
  const button = await openRig(hs, 'ButtonRig', 'playButton');
  const status = hs.control.byId('buttonActivationStatus');
  await waitForText(hs, status, 'Activated: 0');

  await tapWithTouch(hs, button);

  await waitForText(hs, status, 'Activated: 1');
  await expect(button).toBeFocused();
});

test.runIf(isDesktopWebTarget)('activates a control using a real browser pointer click', async ({ hs }) => {
  const button = await openRig(hs, 'ButtonRig', 'playButton');
  const status = hs.control.byId('buttonActivationStatus');
  await waitForText(hs, status, 'Activated: 0');

  await clickWithPointer(hs, button);

  await waitForText(hs, status, 'Activated: 1');
  await expect(button).toBeFocused();
});

test.runIf(isDesktopWebTarget)('scrubs progress using a real browser mouse drag', async ({ hs }) => {
  const scrubber = await openRig(hs, 'SliderRig', 'interactionSlider');

  await dragWithPointer(hs, scrubber, 0.2, 0.75);

  await waitForText(hs, hs.control.byId('sliderProgress'), /75%/);
});

test.runIf(isTouchBrowserTarget)('scrubs progress using real browser touch drag', async ({ hs }) => {
  const scrubber = await openRig(hs, 'SliderRig', 'interactionSlider');

  await dragWithTouch(hs, scrubber, 0.2, 0.75);

  await waitForText(hs, hs.control.byId('sliderProgress'), /75%/);
});

test.runIf(isBrowserTarget)('adjusts the slider using real keyboard input', async ({ hs }) => {
  const slider = await openRig(hs, 'SliderRig', 'interactionSlider');
  await hs.wait.forFocus(slider);

  await withBrowserPage(hs, async page => {
    await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
  });

  await waitForText(hs, hs.control.byId('sliderProgress'), /40%/);
});

test.runIf(isDesktopWebTarget)('drops a tile using a real browser mouse drag', async ({ hs }) => {
  const tile = await openRig(hs, 'DragDropRig', 'dragDropTile');
  const east = hs.control.byId('dropZone-east');

  await dragBetweenControlsWithPointer(hs, tile, east);

  await waitForText(hs, hs.control.byId('dragDropStatus'), /Dropped in EAST/);
});

test.runIf(isTouchBrowserTarget)('drops a tile using a real browser touch drag', async ({ hs }) => {
  const tile = await openRig(hs, 'DragDropRig', 'dragDropTile');
  const east = hs.control.byId('dropZone-east');

  await dragBetweenControlsWithTouch(hs, tile, east);

  await waitForText(hs, hs.control.byId('dragDropStatus'), /Dropped in EAST/);
});

test('picks up, moves, and drops a tile using remote commands', async ({ hs }) => {
  const tile = await openRig(hs, 'DragDropRig', 'dragDropTile');
  await hs.wait.forFocus(tile);

  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('dragDropStatus'), /Carrying tile/);
  await hs.remote.press('Right');
  await waitForText(hs, hs.control.byId('dragDropStatus'), /EAST selected/);
  await hs.remote.press('Select');

  await waitForText(hs, hs.control.byId('dragDropStatus'), /Dropped in EAST/);
  await expect(tile).toBeFocused();
});
