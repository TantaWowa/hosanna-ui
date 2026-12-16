import { setTimeout as pause } from 'node:timers/promises';

export async function runLive({ mode, out, ecp, waitFor, shot, startVideo, stopVideo }) {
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
    if (media) {
      await pause(1250); // Wait for the capture card to show this checkpoint.
      shot(name);
    }
  }
  await waitFor('LIVE_READY', 24000);
  if (mode === 'live-taps' || mode === 'live-relaunch') {
    const sample = mode === 'live-relaunch'
      ? (await import('./channel-perf.mjs')).makeSampler('sky', ecp, out)
      : undefined;
    async function quiet(label) {
      if (!sample) return press('Info', 2500);
      await press('Info', 250);
      await sample(label + 'Start');
      await pause(3100);
      await sample(label + 'End');
    }
    await pause(550);
    await quiet('idle');
    await press('Info', 250);
    if (sample) await sample('navigationStart');
    for (let pair = 0; pair < 5; pair++) {
      await press('Right', 550);
      await press('Left', 550);
    }
    if (sample) await sample('navigationEnd');
    await quiet('rest');
    await press('Info', 250);
    await press('Right', 550);
    await press('Info', 250);
    await press('Left', 550);
    await press('Info', 250);
    await close();
    return;
  }
  await pause(500);
  await check('start');
  if (mode === 'live-smoke') return;
  await pause(2500);
  await press('Info', 220);
  if (media) {
    startVideo();
    await pause(1400);
  }
  await press('Right');
  await hold('Right', 1800);
  await check('recycled');
  await press('Down', 550);
  await press('Select');
  await check('selected');
  await press('Up', 550);
  await check('restored');
  await hold('Left', 2100);
  if (media) {
    await pause(1500);
    stopVideo();
  }
  await check('returned');
  await pause(2200);
  await press('Info', 220);
  await close();

  async function close() {
    await press('Play', 650);
    await waitFor('LIVE_DISPOSED');
    await press('Info', 500);
    await waitFor('LIVE_RESULT ');
    await press('Back', 300);
    await waitFor('LIVE_SHUTDOWN');
  }
}
