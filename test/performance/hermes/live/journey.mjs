import { setTimeout as pause } from 'node:timers/promises';

export async function runLive({ mode, ecp, waitFor, shot, startVideo, stopVideo }) {
  const media = mode === 'live-media';
  async function press(key, ms = 450) {
    await ecp('keypress/' + key);
    await pause(ms);
  }
  async function hold(key, ms) {
    await ecp('keydown/' + key);
    try { await pause(ms); } finally { await ecp('keyup/' + key); }
    await pause(600);
  }
  async function check(name) {
    await press('Info', 220);
    if (media) shot(name);
  }
  await waitFor('LIVE_READY', 24000);
  await pause(500);
  await check('start');
  if (mode === 'live-smoke') return;
  await pause(2500);
  await press('Info', 220);
  if (media) startVideo();
  await press('Right');
  await hold('Right', 1800);
  await check('recycled');
  await press('Down', 550);
  await press('Select');
  await check('selected');
  await press('Up', 550);
  await check('restored');
  await hold('Left', 2100);
  if (media) stopVideo();
  await check('returned');
  await pause(2200);
  await press('Info', 220);
  await press('Play', 650);
  await waitFor('LIVE_DISPOSED');
  await press('Info', 500);
  await waitFor('LIVE_RESULT ');
  await press('Back', 300);
  await waitFor('LIVE_SHUTDOWN');
}
