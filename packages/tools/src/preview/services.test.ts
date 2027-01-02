import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  createPreviewServiceRouter,
  createSessionServiceState,
  loadPreviewFixtures,
  loadRedactedRecording,
  REDACTED_VALUE,
  redactRecording,
  resetSessionServiceState,
  validateDevEndpoint,
} from './services';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hst-preview-services-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

it('serves explicit fixtures with status, body, json, bodyFile, delay, sequences, mismatches, cancellation, and errors', async () => {
  const payloadFile = join(dir, 'catalog.xml');
  writeFileSync(payloadFile, '<catalog><item id="1"/></catalog>');
  const fixturePath = join(dir, 'fixtures.json');
  writeFileSync(
    fixturePath,
    JSON.stringify({
      fixtures: [
        {
          id: 'catalog',
          method: 'GET',
          url: 'https://service.invalid/catalog',
          response: { status: 201, headers: { 'x-fixture': 'local' }, bodyFile: 'catalog.xml' },
        },
        {
          id: 'retry-flow',
          method: 'POST',
          url: 'https://service.invalid/entitlement',
          bodyContains: 'sku-plus',
          responses: [
            { status: 503, json: { state: 'retry' } },
            { status: 200, json: { state: 'active' } },
          ],
        },
        {
          id: 'slow',
          url: 'https://service.invalid/slow',
          response: { status: 200, body: 'done', delayMs: 250 },
        },
        {
          id: 'timeout-error',
          url: 'https://service.invalid/timeout',
          response: { error: { kind: 'timeout', message: 'Synthetic timeout' } },
        },
        {
          id: 'network-error',
          url: 'https://service.invalid/network',
          response: { error: 'network' },
        },
      ],
    })
  );
  const originalHash = sha256(fixturePath);

  const router = createPreviewServiceRouter({ fixtures: fixturePath });
  const state = createSessionServiceState();

  const cat = await router.dispatch({ method: 'GET', url: 'https://service.invalid/catalog' }, state);
  expect(cat).toMatchObject({
    ok: true,
    kind: 'response',
    source: 'fixture',
    status: 201,
    body: '<catalog><item id="1"/></catalog>',
    matchedId: 'catalog',
  });
  expect(cat.headers['x-fixture']).toBe('local');

  const firstTry = await router.dispatch(
    { method: 'POST', url: 'https://service.invalid/entitlement', body: '{"sku":"sku-plus"}' },
    state
  );
  const secondTry = await router.dispatch(
    { method: 'POST', url: 'https://service.invalid/entitlement', body: '{"sku":"sku-plus"}' },
    state
  );
  expect(firstTry).toMatchObject({ ok: true, status: 503, body: '{"state":"retry"}' });
  expect(secondTry).toMatchObject({ ok: true, status: 200, body: '{"state":"active"}' });

  // Reset restores sequence back to first response.
  resetSessionServiceState(state);
  const afterReset = await router.dispatch(
    { method: 'POST', url: 'https://service.invalid/entitlement', body: '{"sku":"sku-plus"}' },
    state
  );
  expect(afterReset.status).toBe(503);

  // Cancellation aborts delay immediately.
  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(), 30);
  const aborted = await router.dispatch({ url: 'https://service.invalid/slow' }, state, undefined, controller.signal);
  expect(aborted).toMatchObject({ ok: false, kind: 'aborted', status: 0 });
  expect(Date.now() - started).toBeLessThan(200);

  // Delay completes normally when not cancelled.
  const slowOk = await router.dispatch({ url: 'https://service.invalid/slow' }, state);
  expect(slowOk).toMatchObject({ ok: true, status: 200, body: 'done' });

  // Simulated errors.
  const timedOut = await router.dispatch({ url: 'https://service.invalid/timeout' }, state);
  expect(timedOut).toMatchObject({ ok: false, kind: 'error', errorKind: 'timeout', status: -28, failureReason: 'Synthetic timeout' });
  const netErr = await router.dispatch({ url: 'https://service.invalid/network' }, state);
  expect(netErr).toMatchObject({ ok: false, kind: 'error', errorKind: 'network', status: -6 });

  // Mismatch never falls back to external network.
  const miss = await router.dispatch({ method: 'GET', url: 'https://service.invalid/unknown' }, state);
  expect(miss).toMatchObject({ ok: false, kind: 'mismatch', source: 'mismatch', status: 404 });
  expect(miss.failureReason).toContain('No matching local fixture');

  // Original fixture file was never mutated.
  expect(sha256(fixturePath)).toBe(originalHash);
});

it('rejects credentials in fixtures and path escapes/symlinks in bodyFile', () => {
  const outside = join(dir, '..', 'outside.txt');
  const fixturePath = join(dir, 'bad-fixtures.json');

  writeFileSync(
    fixturePath,
    JSON.stringify([{ url: 'https://service.invalid/a', response: { headers: { Authorization: 'Bearer secret' } } }])
  );
  expect(() => loadPreviewFixtures(fixturePath)).toThrow(/Refused sensitive header/i);

  writeFileSync(
    fixturePath,
    JSON.stringify([{ url: 'https://service.invalid/a?api_key=real-key', response: { status: 200 } }])
  );
  expect(() => loadPreviewFixtures(fixturePath)).toThrow(/Refused sensitive query parameter/i);

  writeFileSync(
    fixturePath,
    JSON.stringify([{ url: 'https://service.invalid/a', response: { bodyFile: '../escape.json' } }])
  );
  expect(() => loadPreviewFixtures(fixturePath)).toThrow(/Path outside/i);

  const linkTarget = join(dir, 'real.txt');
  writeFileSync(linkTarget, 'ok');
  const linkPath = join(dir, 'link.txt');
  symlinkSync(linkTarget, linkPath);
  writeFileSync(
    fixturePath,
    JSON.stringify([{ url: 'https://service.invalid/a', response: { bodyFile: 'link.txt' } }])
  );
  expect(() => loadPreviewFixtures(fixturePath)).toThrow(/Unsafe project link/i);
  void outside;
});

it('redacts recordings cleanly without mutating inputs, replays them, and refuses unredacted recordings', async () => {
  const raw = {
    entries: [
      {
        request: {
          method: 'GET',
          url: 'https://api.service.invalid/profile?region=us&access_token=secret-123',
          headers: { Authorization: 'Bearer top-secret', 'X-Client': 'roku-sim', Cookie: 'sid=abc' },
        },
        response: {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=xyz; HttpOnly' },
          body: JSON.stringify({ user: 'guest', access_token: 'leaked', nested: { api_key: 'k1', note: 'Bearer abc' } }),
        },
      },
    ],
  };
  const rawCopy = JSON.stringify(raw);
  const redacted = redactRecording(raw);
  expect(JSON.stringify(raw)).toBe(rawCopy);
  expect(redacted.redacted).toBe(true);
  expect(redacted.entries[0].request.url).toContain('access_token=%5BREDACTED%5D');
  expect(redacted.entries[0].request.headers).toEqual({ 'x-client': 'roku-sim' });
  expect(redacted.entries[0].response.headers).toEqual({ 'content-type': 'application/json' });
  expect(JSON.parse(redacted.entries[0].response.body!)).toEqual({
    user: 'guest',
    access_token: REDACTED_VALUE,
    nested: { api_key: REDACTED_VALUE, note: REDACTED_VALUE },
  });

  // Unredacted file is rejected.
  const unredactedPath = join(dir, 'raw.recording.json');
  writeFileSync(unredactedPath, JSON.stringify(raw));
  expect(() => loadRedactedRecording(unredactedPath)).toThrow(/explicitly redacted/i);

  // Marked redacted:true but still containing raw secret is rejected.
  const dishonestPath = join(dir, 'dishonest.recording.json');
  writeFileSync(dishonestPath, JSON.stringify({ ...raw, redacted: true }));
  expect(() => loadRedactedRecording(dishonestPath)).toThrow(/Refused sensitive/i);

  // Clean redacted recording loads and replays offline (ignoring sensitive query differences).
  const safePath = join(dir, 'safe.recording.json');
  writeFileSync(safePath, JSON.stringify(redacted));
  const router = createPreviewServiceRouter({ recordings: [safePath] });
  const state = createSessionServiceState();
  const hit = await router.dispatch(
    { method: 'GET', url: 'https://api.service.invalid/profile?region=us&access_token=synthetic-local' },
    state
  );
  expect(hit).toMatchObject({ ok: true, kind: 'response', source: 'recording', status: 200 });
  expect(JSON.parse(hit.body).user).toBe('guest');
  expect(state.history[0].url).toContain('access_token=%5BREDACTED%5D');
});

it('forwards only opted-in loopback dev endpoints, strips credentials, blocks escape redirects, and avoids unintended traffic', async () => {
  expect(() => validateDevEndpoint('https://api.production.example.com')).toThrow(/loopback host/i);
  expect(() => validateDevEndpoint('http://user:pass@127.0.0.1:4000')).toThrow(/credentials/i);
  expect(() => validateDevEndpoint('http://127.0.0.1:4000/*')).toThrow(/Invalid opt-in/i);

  let sentinelHits = 0;
  const sentinel = createServer((_req, res) => {
    sentinelHits++;
    res.writeHead(200).end('sentinel');
  });
  sentinel.listen(0, '127.0.0.1');
  await once(sentinel, 'listening');
  const sentinelPort = (sentinel.address() as { port: number }).port;

  const receivedHeaders: Array<Record<string, string | string[] | undefined>> = [];
  const devServer = createServer((req, res) => {
    receivedHeaders.push({ ...req.headers });
    if (req.url === '/dev-api/items') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'dev=secret' });
      res.end(JSON.stringify({ items: ['a', 'b'] }));
      return;
    }
    if (req.url === '/dev-api/escape') {
      res.writeHead(302, { Location: `http://127.0.0.1:${sentinelPort}/steal` }).end();
      return;
    }
    if (req.url === '/dev-api/slow') {
      const timer = setTimeout(() => {
        if (!res.writableEnded) res.writeHead(200).end('late');
      }, 300);
      res.once('close', () => clearTimeout(timer));
      return;
    }
    res.writeHead(404).end('not found');
  });
  devServer.listen(0, '127.0.0.1');
  await once(devServer, 'listening');
  const devPort = (devServer.address() as { port: number }).port;

  try {
    const router = createPreviewServiceRouter({
      devEndpoints: [`http://127.0.0.1:${devPort}/dev-api`],
    });
    const state = createSessionServiceState();

    // Opted-in endpoint succeeds with credentials stripped both ways.
    const ok = await router.dispatch(
      {
        method: 'GET',
        url: `http://127.0.0.1:${devPort}/dev-api/items`,
        headers: {
          Authorization: 'Bearer do-not-forward',
          Cookie: 'session=secret',
          'X-API-Key': 'secret-key',
          'X-Safe-Header': 'keep-me',
        },
      },
      state
    );
    expect(ok).toMatchObject({ ok: true, source: 'dev-endpoint', status: 200 });
    expect(JSON.parse(ok.body)).toEqual({ items: ['a', 'b'] });
    expect(ok.headers['set-cookie']).toBeUndefined();
    expect(receivedHeaders[0].authorization).toBeUndefined();
    expect(receivedHeaders[0].cookie).toBeUndefined();
    expect(receivedHeaders[0]['x-api-key']).toBeUndefined();
    expect(receivedHeaders[0]['x-safe-header']).toBe('keep-me');

    // Non-opted-in path on same loopback host does NOT forward.
    const otherPath = await router.dispatch({ url: `http://127.0.0.1:${devPort}/admin/secret` }, state);
    expect(otherPath).toMatchObject({ ok: false, kind: 'mismatch', status: 404 });

    // Non-opted-in loopback sentinel gets ZERO traffic.
    const blockedSentinel = await router.dispatch({ url: `http://127.0.0.1:${sentinelPort}/never` }, state);
    expect(blockedSentinel).toMatchObject({ ok: false, kind: 'mismatch', status: 404 });

    // Redirect from opted-in dev endpoint to non-opted-in sentinel is blocked.
    const blockedRedirect = await router.dispatch({ url: `http://127.0.0.1:${devPort}/dev-api/escape` }, state);
    expect(blockedRedirect).toMatchObject({ ok: false, kind: 'error', source: 'dev-endpoint' });
    expect(blockedRedirect.failureReason).toContain('Blocked redirect');

    // Cancellation aborts upstream loopback dev request.
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 30);
    const cancelled = await router.dispatch(
      { url: `http://127.0.0.1:${devPort}/dev-api/slow` },
      state,
      undefined,
      controller.signal
    );
    expect(cancelled).toMatchObject({ ok: false, kind: 'aborted', source: 'dev-endpoint', status: 0 });

    expect(sentinelHits).toBe(0);
  } finally {
    devServer.close();
    devServer.closeAllConnections();
    sentinel.close();
    sentinel.closeAllConnections();
  }
});
