import { beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { test, expect } from '../fixture';
import { openRig } from '../support/rig';
import { waitForText } from '../support/assertions';

const requestedFiles: string[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    const match = /^\/assets\/video\/thumbnail-proof\/((?:master|media|images)\.m3u8|segment\d{2}\.ts|thumbnail-sprite\d{3}\.jpg)$/.exec(pathname);
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (!match) {
      response.writeHead(404);
      response.end();
    } else {
      try {
        const filename = match[1];
        const bytes = await readFile(resolve('assets/video/thumbnail-proof', filename));
        requestedFiles.push(filename);
        response.writeHead(200, {
          'Content-Type': filename.endsWith('.m3u8')
            ? 'application/vnd.apple.mpegurl'
            : filename.endsWith('.jpg') ? 'image/jpeg' : 'video/mp2t',
        });
        response.end(bytes);
      } catch {
        response.writeHead(404);
        response.end();
      }
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(process.env.HS_TEST_ASSET_PORT ?? 6184), '0.0.0.0', resolve);
  });
});

afterAll(async () => {
  if (server) await new Promise<void>(resolve => {
    server.close(() => resolve());
    // The paused browser player can retain media connections after the proof.
    server.closeAllConnections();
  });
});

test('plays local HLS and displays distinct thumbnail crops at 650 and 660 seconds', async ({ hs }) => {
  const play = await openRig(hs, 'Video with thumbnails', 'togglePlayPauseButton');
  await hs.wait.forFocus(play);
  await waitForText(hs, hs.control.byId('thumbnailRigStatus'), /tiles=[1-9]\d* state=playing/);

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('stopButton'));
  await hs.remote.press('Right');
  const preview650 = hs.control.byId('preview650Button');
  await hs.wait.forFocus(preview650);
  await preview650.activate();

  const posterIds = ['poster1', 'poster2'];
  const posters = await hs.wait.forData(
    () => Promise.all(posterIds.map(id => hs.image.byId(id).state())),
    states => states.some(state => state.visible && state.loadStatus === 'ready'
      && state.uri?.endsWith('/thumbnail-sprite003.jpg')),
    { description: 'local thumbnail sheet for the 650-second preview to load' },
  );
  const index = posters.findIndex(state => state.visible && state.loadStatus === 'ready'
    && state.uri?.endsWith('/thumbnail-sprite003.jpg'));
  const poster = hs.image.byId(posterIds[index]);
  const before = await poster.waitForLoaded({
    uri: /\/thumbnail-sprite003\.jpg$/,
    requireBitmapSize: true,
  });

  const beforeBounds = await hs.control.byId(posterIds[index]).state();
  await hs.remote.press('Right');
  const preview660 = hs.control.byId('preview660Button');
  await hs.wait.forFocus(preview660);
  await preview660.activate();
  await hs.wait.forData(
    () => hs.control.byId(posterIds[index]).state(),
    state => state.visible === true && state.x === Number(beforeBounds.x) - 320
      && state.y === beforeBounds.y,
    { description: '660-second preview to move one tile across the same loaded sheet' },
  );
  const after = await poster.waitForLoaded({ uri: before.uri, requireBitmapSize: true });
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
  expect(requestedFiles).toEqual(expect.arrayContaining([
    'master.m3u8', 'media.m3u8', 'images.m3u8', 'segment00.ts', 'thumbnail-sprite003.jpg',
  ]));
  for (const id of ['preview650Button', 'stopButton', 'togglePlayPauseButton']) {
    await hs.remote.press('Left');
    await hs.wait.forFocus(hs.control.byId(id));
  }
  await play.activate();
  await waitForText(hs, hs.control.byId('thumbnailRigStatus'), /tiles=[1-9]\d* state=paused/);
  await poster.waitForLoaded({ uri: before.uri, requireBitmapSize: true });
  await hs.proof.capture('local-hls-thumbnail-660', {
    description: 'Paused local HLS retains the visible 660-second thumbnail crop.',
    controls: { status: hs.control.byId('thumbnailRigStatus') },
    images: { thumbnail: poster },
    includeLogs: true,
  });
  const screenshot = await hs.screenshot.capture('local-hls-thumbnail-660-pixels');
  const { data, info } = await sharp(screenshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const x = Math.round(250 * info.width / 1920);
  const y = Math.round(130 * info.height / 1080);
  const offset = (y * info.width + x) * info.channels;
  const expected = await sharp(resolve('assets/video/thumbnail-proof/thumbnail-sprite003.jpg'))
    .extract({ left: 570, top: 310, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  for (let channel = 0; channel < 3; channel++) {
    expect(Math.abs(data[offset + channel] - expected[channel]), 'the crop must be visible through its packaged mask')
      .toBeLessThan(15);
  }
});
