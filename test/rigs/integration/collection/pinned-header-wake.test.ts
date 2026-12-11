import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { expect, test } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

async function expectPinnedHeader(hs: HosannaTestClient, name: string): Promise<void> {
  const proof = await hs.proof.capture(name, { includeLogs: true });
  const screenshot = resolve(hs.config.cwd, hs.config.artifactDirectory ?? 'test-results', proof.testRunId, proof.screenshotPath);
  // Sample inside the pinned header, clear of the label and focus border (1920 × 1080 scene).
  const pixel = await sharp(screenshot).resize(1920, 1080)
    .extract({ left: 176, top: 232, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  const headerColor = [0x23, 0x7c, 0x71];
  for (const [channel, value] of headerColor.entries()) {
    expect(Math.abs(pixel[channel] - value), `Pinned header in ${screenshot}`).toBeLessThanOrEqual(4);
  }
}

test('restores the pinned station header before any directional input after wake', async ({ hs }) => {
  const collection = hs.collection.byId('pinnedHeaderWakeCollection');
  await openRig(hs, 'Pinned Header Wake', 'pinnedHeaderWakeCollection');
  await hs.remote.pressSequence(['Down', 'Right', 'Down'], 220);
  const before = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex === 1 && state.focusedItemIndex > 1,
    { description: 'focus in the second line of stations' },
  );
  await expectPinnedHeader(hs, 'station-header-before-wake');

  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('pinnedHeaderWakeCount'), 'Wake cycles: 1');
  await expectPinnedHeader(hs, 'station-header-after-wake');
  const after = await collection.state();
  expect([after.focusedRowIndex, after.focusedItemIndex]).toEqual([before.focusedRowIndex, before.focusedItemIndex]);
});
