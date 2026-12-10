import { beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { test, expect } from '../fixture';
import config from '../hosanna-test.config';
import { openRig } from '../support/rig';
import { waitForText, semanticText } from '../support/assertions';

const output = resolve('asset-bundles/comp-lib-proof/generated');
const requests: Array<{ path: string; time: string; status: number; bytes: number }> = [];
let server: Server;
let testRunId = 'setup';

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    response.setHeader('Access-Control-Allow-Origin', '*');
    const allowed = /^\/v[12]\/comp-lib-proof\/(asset-bundle\.json|library\.zip)$/.test(path);
    const bytes = allowed ? await readFile(join(output, path)) : Buffer.from('Not found');
    const status = allowed ? 200 : 404;
    requests.push({ path, time: new Date().toISOString(), status, bytes: bytes.length });
    response.writeHead(status, { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'application/zip' });
    response.end(bytes);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(process.env.HS_TEST_ASSET_PORT ?? 6184), '0.0.0.0', resolve);
  });
}, 60_000);

afterAll(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  const directory = resolve(config.artifactDirectory ?? 'test-results', testRunId);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'component-library-requests.json'), JSON.stringify(requests, undefined, 2));
});

test('delivers library-only image and font, reuses warm cache, repairs missing/versioned files and reports failures', async ({ hs }) => {
  testRunId = hs.descriptor.testRunId;
  const attemptStart = requests.length;
  const downloads = () => requests.slice(attemptStart).filter(request => request.path.endsWith('/library.zip') && request.status === 200).length;
  await openRig(hs, 'Component Library Assets', 'compLibCold');
  await hs.wait.forFocus(hs.control.byId('compLibCold'));
  await hs.control.byId('compLibCold').activate();
  await waitForText(hs, hs.control.byId('compLibAssetStatus'), 'Ready');
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=5 downloaded=5 failed=0 workers=5 elapsed=\d+ms$/);
  expect(downloads()).toBe(1);

  const prove = async (name: string) => {
    await hs.image.byId('compLibAssetImage').waitForLoaded({ uri: /^cachefs:\//, requireBitmapSize: true });
    await waitForText(hs, hs.control.byId('compLibAssetFontPath'), 'cachefs:/hosanna-assets/comp-lib-proof/fraunces-italic.ttf');
    await hs.proof.capture(name, {
      controls: { status: hs.control.byId('compLibAssetStatus'), summary: hs.control.byId('compLibAssetSummary'), font: hs.control.byId('compLibAssetFont') },
      images: { image: hs.image.byId('compLibAssetImage') },
      includeLogs: true,
    });
  };
  await prove('complib-cold');

  await openRig(hs, 'Component Library Assets', 'compLibCold');
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('compLibWarm'));
  await hs.control.byId('compLibWarm').activate();
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=5 downloaded=0 failed=0 workers=0 elapsed=\d+ms$/);
  expect(downloads()).toBe(1);
  await prove('complib-warm');

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('compLibMissing'));
  await hs.control.byId('compLibMissing').activate();
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=5 downloaded=1 failed=0 workers=1 elapsed=\d+ms$/);
  expect(downloads()).toBe(2);
  await prove('complib-repaired');

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('compLibVersion'));
  await hs.control.byId('compLibVersion').activate();
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=5 downloaded=5 failed=0 workers=5 elapsed=\d+ms$/);
  expect(downloads()).toBe(3);
  await prove('complib-version-2');

  for (const action of ['compLibMissing', 'compLibWarm', 'compLibCold']) {
    await hs.remote.press('Left');
    await hs.wait.forFocus(hs.control.byId(action), { stableMs: 100 });
  }
  await hs.wait.forIdle();
  await hs.remote.press('Down');
  for (const action of ['compLibFailLoad', 'compLibFailExtract']) {
    if (action === 'compLibFailExtract') await hs.remote.press('Right');
    await hs.wait.forFocus(hs.control.byId(action));
    await hs.control.byId(action).activate();
    await hs.wait.forData(
      () => hs.control.byId('compLibAssetStatus').state(),
      value => semanticText(value) === 'Failed: Asset bundle has failed required assets',
      { timeoutMs: 65_000, description: 'component-library failure after the runtime load/extraction deadline' },
    );
    await hs.proof.capture(action, { controls: { status: hs.control.byId('compLibAssetStatus'), details: hs.control.byId('compLibAssetSummary') }, includeLogs: true });
  }

  const beforeEmbedded = requests.length;
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('compLibEmbedded'));
  await hs.control.byId('compLibEmbedded').activate();
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=2 downloaded=2 failed=0 workers=2 elapsed=\d+ms$/);
  await hs.image.byId('compLibAssetImage').waitForLoaded({ uri: 'cachefs:/hosanna-assets/comp-lib-default/default.png', requireBitmapSize: true });
  await waitForText(hs, hs.control.byId('compLibAssetFontPath'), 'cachefs:/hosanna-assets/comp-lib-default/default.ttf');
  await hs.proof.capture('complib-embedded', {
    controls: { status: hs.control.byId('compLibAssetStatus'), summary: hs.control.byId('compLibAssetSummary'), font: hs.control.byId('compLibAssetFont') },
    images: { image: hs.image.byId('compLibAssetImage') }, includeLogs: true,
  });
  expect(requests.length).toBe(beforeEmbedded);

  await hs.control.byId('compLibEmbedded').activate();
  await waitForText(hs, hs.control.byId('compLibAssetSummary'), /^ready=2 downloaded=0 failed=0 workers=0 elapsed=\d+ms$/);
  expect(requests.length).toBe(beforeEmbedded);
  await hs.proof.capture('complib-embedded-warm', { controls: { summary: hs.control.byId('compLibAssetSummary') }, includeLogs: true });

});
