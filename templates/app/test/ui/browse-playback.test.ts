import type { HosannaControlLocator, HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from './fixture';

async function textOf(control: HosannaControlLocator): Promise<string> {
  const state = await control.state();
  const text = state.state?.text ?? state.text;
  if (typeof text !== 'string') throw new Error(`Expected text on ${JSON.stringify(control.query)}.`);
  return text;
}

async function waitForText(hs: HosannaTestClient, control: HosannaControlLocator, expected: string | RegExp, timeoutMs = 30_000): Promise<string> {
  return hs.wait.forData(
    () => textOf(control),
    text => typeof expected === 'string' ? text === expected : expected.test(text),
    { timeoutMs, description: `${JSON.stringify(control.query)} text matching ${expected}` },
  );
}

async function waitForPlayback(hs: HosannaTestClient): Promise<void> {
  await waitForText(hs, hs.control.byId('playerStatus'), /^Playing\b/);
  await hs.wait.forData(
    () => playbackPosition(hs),
    position => position > 0,
    { timeoutMs: 30_000, description: 'video playback position to advance beyond zero' },
  );
}

async function playbackPosition(hs: HosannaTestClient): Promise<number> {
  return (await playbackTimeline(hs)).position;
}

async function playbackTimeline(hs: HosannaTestClient): Promise<{ position: number; duration: number }> {
  const text = await textOf(hs.control.byId('playbackTime'));
  const time = /^(\d+):(\d+)\s*\/\s*(\d+):(\d+)$/.exec(text);
  if (!time) throw new Error(`Expected elapsed and total playback time, received ${text}.`);
  return {
    position: Number(time[1]) * 60 + Number(time[2]),
    duration: Number(time[3]) * 60 + Number(time[4]),
  };
}

test('browses, plays and replays a preview, and restores the selected card after returning', async ({ hs }) => {
  const home = hs.control.byId('homeCollection');
  await expect(home).toBeVisible();
  const homePosition = await hs.collection.byId('homeCollection').state();
  await home.activate();
  const play = hs.control.byId('playPreview');
  await hs.wait.forFocus(play);
  await hs.remote.press('Back');
  await hs.wait.forFocus(home);
  const restoredHome = await hs.collection.byId('homeCollection').state();
  expect(restoredHome.focusedRowIndex).toBe(homePosition.focusedRowIndex);
  expect(restoredHome.focusedItemIndex).toBe(homePosition.focusedItemIndex);

  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('menuHome'));
  await hs.remote.press('Right');
  const browseMenu = hs.control.byId('menuBrowse');
  await hs.wait.forFocus(browseMenu);
  await browseMenu.activate();
  const browse = hs.control.byId('browseCollection');
  await browse.waitFor({ visible: true });
  await hs.remote.press('Down');
  await hs.wait.forFocus(browse);

  const collection = hs.collection.byId('browseCollection');
  const initial = await collection.state();
  expect(initial.rows.some(row => row.dataSourceItemCount >= 2)).toBe(true);
  await hs.remote.press('Right');
  const selected = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedItemIndex !== initial.focusedItemIndex,
    { description: 'Browse to focus the next card' },
  );
  const selectedRow = selected.rows.find(row => row.index === selected.focusedRowIndex);
  const selectedCell = selectedRow?.cells.find(cell => cell.index === selected.focusedItemIndex);
  const selectedTitle = selectedCell?.cellTitle ?? selectedCell?.item?.title;
  if (typeof selectedTitle !== 'string' || !selectedTitle) {
    throw new Error('The selected Browse card must expose its title.');
  }
  await browse.activate();
  await hs.wait.forFocus(play);
  await expect(hs.control.byId('detailsScreen')).toBeVisible();
  await waitForText(hs, hs.control.byId('detailsTitle'), selectedTitle);
  const hero = hs.image.byId('detailsHero');
  await hero.waitForLoaded();
  await hs.proof.capture('selected-details', {
    controls: { title: hs.control.byId('detailsTitle'), play },
    images: { hero },
  });

  await play.activate();
  const toggle = hs.control.byId('playPause');
  await hs.wait.forFocus(toggle);
  await waitForPlayback(hs);
  await toggle.activate();
  await waitForText(hs, hs.control.byId('playerStatus'), /^Paused\b/);
  await toggle.activate();
  await waitForText(hs, hs.control.byId('playerStatus'), /^Playing\b/);

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('seekBack'));
  await hs.remote.press('Right');
  const forward = hs.control.byId('seekForward');
  await hs.wait.forFocus(forward);
  const beforeForward = await playbackPosition(hs);
  await forward.activate();
  await hs.wait.forData(
    () => playbackPosition(hs),
    position => position >= beforeForward + 9,
    { timeoutMs: 5_000, description: 'the ten-second forward seek to advance playback' },
  );
  await hs.remote.press('Left');
  const backward = hs.control.byId('seekBack');
  await hs.wait.forFocus(backward);
  const beforeBackward = await playbackPosition(hs);
  await backward.activate();
  await hs.wait.forData(
    () => playbackPosition(hs),
    position => position <= beforeBackward - 9,
    { timeoutMs: 5_000, description: 'the ten-second backward seek to rewind playback' },
  );

  // Seek near the end through the remote, then let the video finish naturally.
  let timeline = await playbackTimeline(hs);
  expect(timeline.duration).toBeGreaterThan(0);
  while (timeline.duration - timeline.position > 12) {
    const beforeSeek = timeline.position;
    await hs.remote.press('Fwd');
    timeline = await hs.wait.forData(
      () => playbackTimeline(hs),
      state => state.position >= beforeSeek + 9,
      { timeoutMs: 5_000, description: 'the remote seek to approach the end of the preview' },
    );
  }
  await waitForText(hs, hs.control.byId('playerStatus'), 'Preview finished');
  await waitForText(hs, toggle, 'Replay');
  await hs.remote.press('Left');
  await hs.wait.forFocus(toggle);
  await toggle.activate();
  await waitForText(hs, hs.control.byId('playerStatus'), 'Playing');
  await hs.wait.forData(
    () => playbackPosition(hs),
    position => position > 0 && position < 10,
    { timeoutMs: 30_000, description: 'Replay to restart the finished preview and advance from the beginning' },
  );

  // A second complete playback catches repeated commands being ignored.
  // Do not seek between replays: that would change the previous seek command.
  await waitForText(hs, hs.control.byId('playerStatus'), 'Preview finished', 60_000);
  await waitForText(hs, toggle, 'Replay');
  await toggle.activate();
  await waitForText(hs, hs.control.byId('playerStatus'), 'Playing');
  await hs.wait.forData(
    () => playbackPosition(hs),
    position => position > 0 && position < 10,
    { timeoutMs: 30_000, description: 'a second Replay to restart and advance from the beginning' },
  );

  await hs.remote.press('Back');
  await hs.wait.forFocus(play);
  await hs.wait.forData(
    () => hs.control.byId('mediaPlayer').exists(),
    exists => !exists,
    { description: 'the dismissed player to leave the view hierarchy' },
  );
  await hs.remote.press('Back');
  await hs.wait.forFocus(browse);
  const restored = await collection.state();
  expect(restored.focusedRowIndex).toBe(selected.focusedRowIndex);
  expect(restored.focusedItemIndex).toBe(selected.focusedItemIndex);

  // Reopen the same item to catch stale playback state when views are reused.
  await browse.activate();
  await hs.wait.forFocus(play);
  await play.activate();
  await hs.wait.forFocus(toggle);
  await waitForPlayback(hs);
  await hs.remote.press('Back');
  await hs.wait.forFocus(play);
  // Chromium cancels an in-flight range request when the video source is
  // replaced or removed. Playback progress above still has to succeed.
  const previewUrl = new URL('/assets/videos/starter-preview.mp4', hs.descriptor.url).href;
  const cancelledPreview = `GET ${previewUrl} net::ERR_ABORTED`;
  const errors = await hs.logs.errors();
  expect(errors.filter(log => !(log.data?.source === 'browser' && log.message === cancelledPreview))).toEqual([]);
});
