import type { HosannaCollectionState } from '@tantawowa/hosanna-tools/testing';
import sharp from 'sharp';
import { expect, test } from '../fixture';
import { openRig } from '../support/rig';

function focusedCard(state: HosannaCollectionState, id: string) {
  const row = state.rows[state.focusedRowIndex];
  const card = row.cells.find(cell => cell.item?.id === id);
  expect(card?.viewStatus).toBe('focused');
  const x = (card?.translation as number[])[0];
  // This fixture's cell pitch is 372 + 36, with no leading inset.
  return { id: card?.item?.id, row: row.index, col: state.focusedItemIndex, x, offset: state.focusedItemIndex * 408 - x };
}

async function checkPhoto(path: string, x: number) {
  const frame = sharp(path).resize(1920, 1080).removeAlpha();
  const border = await frame.clone().extract({ left: 162 + x + 320, top: 524, width: 1, height: 1 }).raw().toBuffer();
  for (const [index, value] of [0x8a, 0xf5, 0xce].entries()) {
    expect(Math.abs(border[index] - value), 'mint focus border').toBeLessThan(32);
  }
  const image = await artwork(path, x, 0);
  const stats = await sharp(image, { raw: { width: 340, height: 164, channels: 3 } }).stats();
  expect(stats.channels.some(channel => channel.stdev > 12), 'visible artwork').toBe(true);
  return image;
}

function artwork(path: string, x: number, row: number) {
  return sharp(path).resize(1920, 1080).removeAlpha()
    .extract({ left: 178 + x, top: 284 + row * 328, width: 340, height: 164 }).raw().toBuffer();
}

function difference(a: Buffer, b: Buffer) {
  return a.reduce((total, byte, index) => total + Math.abs(byte - b[index]), 0) / a.length;
}

test('Solid Home keeps the scrolled card across tabs, delayed data, refresh and Back', async ({ hs }) => {
  const screen = await openRig(hs, 'Solid Journey', 'solidJourney');
  const home = hs.collection.byId('journeyHome');
  const search = hs.collection.byId('journeySearch');
  const press = async (key: 'Up' | 'Down' | 'Right' | 'Left' | 'Select' | 'Back' | 'Play', ...messages: RegExp[]) => {
    const since = Date.now();
    await hs.remote.press(key);
    for (const message of messages) {
      expect(await hs.wait.forLog({ since, message })).toHaveLength(1);
    }
  };
  const atHome = async (row: number, col: number) => {
    await hs.wait.forFocus(hs.control.byId('journeyHome'));
    const state = await hs.wait.forData(() => home.state(),
      value => value.focusedRowIndex === row && value.focusedItemIndex === col,
      { stableMs: 200, timeoutMs: 5000, description: 'Home ' + row + '/' + col });
    return focusedCard(state, (row === 0 ? 'A' : 'B') + col);
  };

  await hs.wait.forFocus(screen);
  await hs.remote.press('Down');
  await atHome(0, 0);
  for (let col = 1; col <= 15; col++) {
    await hs.remote.press('Right');
    await atHome(0, col);
  }
  const before = await atHome(0, 15);
  expect(before).toEqual({ id: 'A15', row: 0, col: 15, x: 408, offset: 5712 });
  await hs.remote.press('Down');
  await atHome(1, 0);
  await hs.remote.press('Up');
  expect(await atHome(0, 15)).toEqual(before);
  const original = await hs.screenshot.capture('home-before');
  const selected = await checkPhoto(original, before.x);
  const initialB0 = await artwork(original, 0, 1);
  const replacement = await artwork(original, 408, 1);
  expect(difference(initialB0, replacement)).toBeGreaterThan(12);

  for (const phase of ['baseline', 'delayed', 'refreshed']) {
    if (phase === 'refreshed') {
      await press('Play', /Journey.*refresh B0/);
      await hs.wait.forData(() => home.state(), value => value.rows[1].cells.some(cell => cell.item?.title === 'B0 updated'));
      expect(await atHome(0, 15)).toEqual(before);
    }
    await press('Select', /Journey.*ItemSelected A15 row 0 col 15 offset 5712 x 408/, /Journey.*details A15/);
    await press('Up', /Journey.*tab Home/);
    await press('Right', /Journey.*tab Search/);
    await hs.remote.press('Down');
    await hs.wait.forFocus(hs.control.byId('journeySearch'));
    const initial = phase === 'baseline' ? 0 : 1;
    expect((await search.state()).focusedItemIndex).toBe(initial);
    if (phase === 'baseline') await press('Right', /Journey.*result 1/);
    else await press('Select', /Journey.*loaded Result\s+S1/);
    const result = focusedCard(await search.state(), '0-1');
    await checkPhoto(await hs.screenshot.capture(phase + '-search'), result.x);
    await press('Up', /Journey.*tab Search/);
    await press('Left', /Journey.*tab Home/);
    await press('Down', /Journey.*details A15/);
    await press('Back', /Journey.*released Details/, /Journey.*ItemFocused A15 row 0 col 15 offset 5712 x 408/);
    expect(await atHome(0, 15)).toEqual(before);
    const returned = await hs.screenshot.capture(phase + '-restored');
    expect(difference(await checkPhoto(returned, before.x), selected)).toBeLessThan(5);
    const b0 = await artwork(returned, 0, 1);
    expect(difference(b0, phase === 'refreshed' ? replacement : initialB0)).toBeLessThan(5);
  }

  // The app owns the pending request even if Search never supplies a value.
  await press('Select', /Journey.*details A15/);
  await press('Back', /Journey.*cancelled Details/, /Journey.*released Details/);
  expect(await atHome(0, 15)).toEqual(before);
  await press('Back', /Journey.*released Home/, /Journey.*released Search/);
});
