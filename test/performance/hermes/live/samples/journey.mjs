import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { makeSampler } from '../channel-perf.mjs';
import { setTimeout as pause } from 'node:timers/promises';

// These are real ECP keypresses. Leave time for the authored animations to
// settle, including the slower continuous focus transition in the sticky rig.
export const journeys = {
  mixed: { taps: 'RRRRLLLLRRLL', delay: 500 },
  sticky: { taps: 'DDUURDDUUL', delay: 950 },
  handover: { taps: 'DDRRRRRRLLLLLLUU', delay: 540 },
};
const keys = { R: 'Right', L: 'Left', D: 'Down', U: 'Up' };

export async function runLive({mode, packageRoot, out, ecp, waitFor, shot, startVideo, stopVideo}) {
  const screen = await readFile(path.join(packageRoot, 'live-title.txt'), 'utf8');
  const journey = journeys[screen];
  if (!journey) throw new Error('Unknown sample');
  const media = mode === 'live-samples-media';
  const smoke = mode === 'live-samples-smoke';
  const sample = media ? async () => {} : makeSampler(screen, ecp, out);
  async function press(key, ms = 260) {
    await ecp('keypress/' + key);
    await pause(ms);
  }
  async function check(name) {
    await press('Info');
    if (name && media) {
      await pause(1200);
      shot(name);
    }
  }
  await waitFor('LIVE_READY', 24000);
  await pause(1100);
  await check('start');
  await sample('idleStart');
  if (smoke) return;
  if (!media) {
    await pause(3100);
    await sample('idleEnd');
    await check();
  }
  if (media) {
    startVideo();
    await pause(1400);
  }
  await sample('navigationStart');
  for (const key of journey.taps) await press(keys[key], journey.delay);
  await sample('navigationEnd');
  if (media) {
    await pause(1500);
    stopVideo();
  }
  await check('returned');
  await sample('restStart');
  if (!media) {
    await pause(3100);
    await sample('restEnd');
    await check();
  }
  // Additional native readbacks outside every timing window.
  for (const key of screen === 'mixed' ? 'RRR' : screen === 'sticky' ? 'DD' : 'DDRR') {
    await press(keys[key], journey.delay);
  }
  await check('focused');
  await press('Play', 750);
  await waitFor('LIVE_DISPOSED');
  await check();
  await waitFor('LIVE_RESULT ');
  await press('Back');
  await waitFor('LIVE_SHUTDOWN');
}
