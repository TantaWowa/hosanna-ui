import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function writeFile(root, name, text) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

async function startPreviewCli(cwd, cliArgs) {
  const cli = [resolve('packages/tools/dist/cli.js'), 'preview', ...cliArgs];
  const child = spawn(process.execPath, cli, { cwd, timeout: 30000 });
  const ended = once(child, 'exit');
  let errors = '';
  child.stderr.on('data', buf => (errors += buf));
  let origin;
  let sessionLine = '';
  for await (const line of createInterface({ input: child.stdout })) {
    if (line.startsWith('Preview session: ')) sessionLine = line;
    origin = line.match(/^Hosanna preview (http:\/\/127\.0\.0\.1:\d+)\//)?.[1];
    if (origin) break;
  }
  assert.ok(origin, `Expected preview server URL. stderr:\n${errors}`);
  return {
    origin,
    sessionLine,
    async close() {
      child.kill();
      await ended;
    },
  };
}

export async function checkFixturesAndPresets(browser, dir) {
  const root = join(realpathSync(dir), 'fixtures-presets');
  mkdirSync(root, { recursive: true });

  // Local loopback sentinel (NEVER opted in -> must see 0 requests).
  let sentinelHits = 0;
  const sentinel = createServer((_req, res) => {
    sentinelHits++;
    res.writeHead(200).end('unexpected-traffic');
  });
  sentinel.listen(0, '127.0.0.1');
  await once(sentinel, 'listening');
  const sentinelPort = sentinel.address().port;

  // Local loopback opt-in development endpoint (credentials must be stripped).
  const devReceivedHeaders = [];
  const devServer = createServer((req, res) => {
    devReceivedHeaders.push({ url: req.url, headers: { ...req.headers } });
    if (req.url === '/dev-api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'dev=drop-me' });
      res.end(JSON.stringify({ env: 'local-dev', ok: true }));
      return;
    }
    res.writeHead(404).end('missing');
  });
  devServer.listen(0, '127.0.0.1');
  await once(devServer, 'listening');
  const devPort = devServer.address().port;

  try {
    // Prepare local synthetic fixtures, redacted recording, and two isolated presets.
    const recordingPath = writeFile(
      root,
      'data/recorded.json',
      JSON.stringify(
        {
          version: 1,
          redacted: true,
          entries: [
            {
              request: {
                method: 'GET',
                url: 'https://service.invalid/recorded?region=us&token=%5BREDACTED%5D',
                headers: { 'x-client': 'sim' },
              },
              response: {
                status: 200,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ source: 'recording', items: [1, 2] }),
              },
            },
          ],
        },
        null,
        2
      )
    );

    const fixturesPath = writeFile(
      root,
      'data/fixtures.json',
      JSON.stringify(
        {
          fixtures: [
            {
              id: 'retry-seq',
              url: 'https://service.invalid/retry',
              responses: [
                { status: 503, json: { attempt: 1 } },
                { status: 200, json: { attempt: 2 } },
              ],
            },
            {
              id: 'slow-cancel',
              url: 'https://service.invalid/slow',
              response: { status: 200, body: 'slow-complete', delayMs: 350 },
            },
            {
              id: 'sim-timeout',
              url: 'https://service.invalid/timeout',
              response: { error: { kind: 'timeout', message: 'Synthetic timeout' } },
            },
            {
              id: 'no-content',
              method: 'POST',
              url: 'https://service.invalid/ack',
              bodyContains: 'ack-1',
              response: { status: 204 },
            },
            {
              id: 'preset-a',
              preset: 'living-room',
              url: 'https://service.invalid/profile',
              response: { status: 200, json: { room: 'living-room' } },
            },
            {
              id: 'preset-b',
              preset: 'bedroom',
              url: 'https://service.invalid/profile',
              response: { status: 200, json: { room: 'bedroom' } },
            },
          ],
          recordings: ['recorded.json'],
          devEndpoints: [`http://127.0.0.1:${devPort}/dev-api`],
        },
        null,
        2
      )
    );

    const presetsPath = writeFile(
      root,
      'data/presets.json',
      JSON.stringify(
        {
          presets: {
            'living-room': {
              name: 'living-room',
              device: { id: 'ultra', model: '4850X', locale: 'en_US' },
              registry: { app: { owner: 'RoomA' } },
              fixtures: 'fixtures.json',
            },
            bedroom: {
              name: 'bedroom',
              device: { id: 'express-hd', model: '3960X', locale: 'es_MX' },
              registry: { app: { owner: 'RoomB' } },
              fixtures: 'fixtures.json',
            },
          },
        },
        null,
        2
      )
    );

    const hashes = {
      recording: sha256(recordingPath),
      fixtures: sha256(fixturesPath),
      presets: sha256(presetsPath),
    };
    const stateDir = join(root, 'isolated-state');

    // 1. BrightScript staged channel exercising fixtures, recording, opt-in dev endpoint,
    //    cancellation, errors, mismatches, device presets, and isolated registry.
    const brsDir = join(root, 'brs-app');
    writeFile(brsDir, 'manifest', 'title=FixtureBRS\nui_resolutions=fhd\n');
    writeFile(
      brsDir,
      'source/main.brs',
      `sub Main(args)
  info = CreateObject("roDeviceInfo")
  sec = CreateObject("roRegistrySection", "app")
  print "DEVICE|" + info.GetModel() + "|" + info.GetDisplayMode() + "|" + info.GetCurrentLocale()
  print "REG_BEFORE|" + sec.Read("owner") + "|" + sec.Read("saved")
  if args.writeVal <> invalid and args.writeVal <> "" then
    sec.Write("saved", args.writeVal)
    sec.Flush()
    print "REG_AFTER|" + sec.Read("saved")
  end if

  ' Sync fixture retry sequence + preset-scoped response + redacted recording + mismatch + error + dev endpoint
  t = CreateObject("roUrlTransfer")
  t.SetUrl("https://service.invalid/retry")
  b1 = t.GetToString()
  c1 = t.GetResponseCode()
  b2 = t.GetToString()
  c2 = t.GetResponseCode()
  print "RETRY|" + c1.toStr() + "|" + b1 + "|" + c2.toStr() + "|" + b2

  t.SetUrl("https://service.invalid/profile")
  pb = t.GetToString()
  print "PROFILE|" + t.GetResponseCode().toStr() + "|" + pb

  t.SetUrl("https://service.invalid/recorded?region=us&token=synthetic")
  rb = t.GetToString()
  print "RECORDED|" + t.GetResponseCode().toStr() + "|" + rb

  t.SetUrl("https://service.invalid/timeout")
  t.GetToString()
  print "ERROR|" + t.GetResponseCode().toStr() + "|" + t.GetFailureReason()

  t.SetUrl("http://127.0.0.1:${sentinelPort}/blocked")
  t.GetToString()
  print "SENTINEL|" + t.GetResponseCode().toStr()

  tDev = CreateObject("roUrlTransfer")
  tDev.SetUrl("http://127.0.0.1:${devPort}/dev-api/status")
  tDev.AddHeader("Authorization", "Bearer never-forward-brs")
  tDev.AddHeader("X-Safe", "brs-ok")
  db = tDev.GetToString()
  print "DEV|" + tDev.GetResponseCode().toStr() + "|" + db

  ' Async cancellation: start delayed request, cancel immediately, confirm no event arrives.
  port = CreateObject("roMessagePort")
  tAsync = CreateObject("roUrlTransfer")
  tAsync.SetMessagePort(port)
  tAsync.SetUrl("https://service.invalid/slow")
  started = tAsync.AsyncGetToString()
  cancelled = tAsync.AsyncCancel()
  msg = wait(80, port)
  print "CANCEL|" + started.toStr() + "|" + cancelled.toStr() + "|" + type(msg)
end sub
`
    );

    // Launch two CONCURRENT BRS preview sessions with different presets & isolated reuse state.
    const brsA = await startPreviewCli(root, [
      brsDir,
      '--preset',
      `${presetsPath}#living-room`,
      '--session',
      'brs-a',
      '--reuse-session',
      '--state-dir',
      stateDir,
    ]);
    const brsB = await startPreviewCli(root, [
      brsDir,
      '--preset',
      `${presetsPath}#bedroom`,
      '--session',
      'brs-b',
      '--reuse-session',
      '--state-dir',
      stateDir,
    ]);

    const pageA = await browser.newPage();
    const pageB = await browser.newPage();
    try {
      const logsA = [];
      const logsB = [];
      pageA.on('console', m => logsA.push(m.text()));
      pageB.on('console', m => logsB.push(m.text()));

      await Promise.all([
        pageA.goto(brsA.origin + '/?writeVal=fromA'),
        pageB.goto(brsB.origin + '/'),
      ]);
      await Promise.all([
        pageA.waitForFunction(() => true),
        pageB.waitForFunction(() => true),
      ]);
      // Wait for BRS Cancel wait(80, port) + console output to finish.
      const waitForLine = (logs, prefix) =>
        new Promise((res, rej) => {
          const deadline = Date.now() + 8000;
          const poll = () => {
            if (logs.some(line => line.startsWith(prefix))) return res();
            if (Date.now() > deadline) return rej(Error(`Timed out waiting for ${prefix}; logs=${JSON.stringify(logs)}`));
            setTimeout(poll, 25);
          };
          poll();
        });

      await Promise.all([waitForLine(logsA, 'CANCEL|'), waitForLine(logsB, 'CANCEL|')]);

      assert.ok(logsA.includes('DEVICE|4850X|1080p|en_US'), logsA.join('\n'));
      assert.ok(logsA.includes('REG_BEFORE|RoomA|'), logsA.join('\n'));
      assert.ok(logsA.includes('REG_AFTER|fromA'), logsA.join('\n'));
      assert.ok(logsA.includes('RETRY|503|{"attempt":1}|200|{"attempt":2}'), logsA.join('\n'));
      assert.ok(logsA.includes('PROFILE|200|{"room":"living-room"}'), logsA.join('\n'));
      assert.ok(logsA.includes('RECORDED|200|{"source":"recording","items":[1,2]}'), logsA.join('\n'));
      assert.ok(logsA.includes('ERROR|-28|Synthetic timeout'), logsA.join('\n'));
      assert.ok(logsA.includes('SENTINEL|404'), logsA.join('\n'));
      assert.ok(logsA.includes('DEV|200|{"env":"local-dev","ok":true}'), logsA.join('\n'));
      assert.ok(logsA.includes('CANCEL|true|true|Invalid'), logsA.join('\n'));

      // Concurrent session B has its own device preset, registry (no "fromA"), and profile fixture.
      assert.ok(logsB.includes('DEVICE|3960X|720p|es_MX'), logsB.join('\n'));
      assert.ok(logsB.includes('REG_BEFORE|RoomB|'), logsB.join('\n'));
      assert.ok(logsB.includes('PROFILE|200|{"room":"bedroom"}'), logsB.join('\n'));
      assert.ok(logsB.includes('CANCEL|true|true|Invalid'), logsB.join('\n'));

      // Verify browser localStorage was not polluted by isolated sessions.
      assert.equal(await pageA.evaluate(() => localStorage.length), 0);

      // Verify reset via session bridge restores initial preset seed on A without touching B.
      await pageA.evaluate(async () => {
        await window.__hstPreviewSession.reset();
      });
      const regAfterResetA = await pageA.evaluate(() => ({
        owner: window.__hstPreviewSession.registry.read('app', 'owner'),
        saved: window.__hstPreviewSession.registry.read('app', 'saved'),
      }));
      assert.deepEqual(regAfterResetA, { owner: 'RoomA', saved: null });

      // Write again on A so we can test explicit reuse across a server restart.
      await pageA.evaluate(() => {
        window.__hstPreviewSession.registry.write('app', 'saved', 'persistedA');
        window.__hstPreviewSession.registry.flush();
      });
    } finally {
      await pageA.close();
      await pageB.close();
      await brsA.close();
      await brsB.close();
    }

    // Restart BRS session A with --reuse-session and confirm persisted registry is restored!
    const brsAReused = await startPreviewCli(root, [
      brsDir,
      '--preset',
      `${presetsPath}#living-room`,
      '--session',
      'brs-a',
      '--reuse-session',
      '--state-dir',
      stateDir,
    ]);
    const pageReused = await browser.newPage();
    try {
      const logs = [];
      pageReused.on('console', m => logs.push(m.text()));
      await pageReused.goto(brsAReused.origin + '/');
      await new Promise((res, rej) => {
        const deadline = Date.now() + 8000;
        const poll = () => {
          if (logs.some(line => line.startsWith('REG_BEFORE|'))) return res();
          if (Date.now() > deadline) return rej(Error(`Timed out waiting for REG_BEFORE; logs=${JSON.stringify(logs)}`));
          setTimeout(poll, 25);
        };
        poll();
      });
      assert.ok(brsAReused.sessionLine.includes('reused: yes'), brsAReused.sessionLine);
      assert.ok(logs.includes('REG_BEFORE|RoomA|persistedA'), logs.join('\n'));
    } finally {
      await pageReused.close();
      await brsAReused.close();
    }

    // 2. JavaScript preview via HST CLI exercising fixtures, redacted recording,
    //    opt-in dev endpoint, cancellation (AbortController), errors, mismatches,
    //    and two concurrent isolated JS sessions.
    const jsEntry = writeFile(
      root,
      'js-app/index.js',
      `export async function main(params, _canvas, session) {
  const result = {
    model: session.device.model,
    locale: session.device.locale,
    reused: session.reused,
    ownerBefore: session.registry.read('app', 'owner'),
    savedBefore: session.registry.read('app', 'saved'),
  };
  if (params.writeVal) {
    session.registry.write('app', 'saved', params.writeVal);
    session.registry.flush();
    result.savedAfter = session.registry.read('app', 'saved');
  }
  const r1 = await fetch('https://service.invalid/retry');
  const r2 = await fetch('https://service.invalid/retry');
  result.retry = [r1.status, await r1.json(), r2.status, await r2.json()];

  const prof = await fetch('https://service.invalid/profile');
  result.profile = await prof.json();

  const rec = await fetch('https://service.invalid/recorded?region=us&token=synthetic');
  result.recorded = await rec.json();

  const miss = await fetch('http://127.0.0.1:${sentinelPort}/blocked');
  result.sentinelStatus = miss.status;

  try {
    await fetch('https://service.invalid/timeout');
    result.timeoutError = 'none';
  } catch (err) {
    result.timeoutError = err.name + ':' + err.message;
  }

  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  try {
    await fetch('https://service.invalid/slow', { signal: ac.signal });
    result.cancel = 'completed';
  } catch (err) {
    result.cancel = err.name;
  }

  const dev = await fetch('http://127.0.0.1:${devPort}/dev-api/status', {
    headers: { Authorization: 'Bearer never-forward-js', 'X-Safe': 'js-ok' },
  });
  result.dev = { status: dev.status, body: await dev.json() };

  const ack = await fetch(new Request('https://service.invalid/ack', { method: 'POST', body: 'ack-1' }));
  result.ackStatus = ack.status;

  window.__jsResult = result;
}
`
    );

    const jsA = await startPreviewCli(root, [
      jsEntry,
      '--preset',
      `${presetsPath}#living-room`,
      '--session',
      'js-a',
      '--reuse-session',
      '--state-dir',
      stateDir,
    ]);
    const jsB = await startPreviewCli(root, [
      jsEntry,
      '--preset',
      `${presetsPath}#bedroom`,
      '--session',
      'js-b',
      '--reuse-session',
      '--state-dir',
      stateDir,
    ]);
    const jsPageA = await browser.newPage();
    const jsPageB = await browser.newPage();
    try {
      await Promise.all([
        jsPageA.goto(jsA.origin + '/?writeVal=jsSavedA'),
        jsPageB.goto(jsB.origin + '/'),
      ]);
      await Promise.all([
        jsPageA.waitForFunction(() => Boolean(window.__jsResult)),
        jsPageB.waitForFunction(() => Boolean(window.__jsResult)),
      ]);
      const resA = await jsPageA.evaluate(() => window.__jsResult);
      const resB = await jsPageB.evaluate(() => window.__jsResult);

      assert.equal(resA.model, '4850X');
      assert.equal(resA.ownerBefore, 'RoomA');
      assert.equal(resA.savedAfter, 'jsSavedA');
      assert.deepEqual(resA.retry, [503, { attempt: 1 }, 200, { attempt: 2 }]);
      assert.deepEqual(resA.profile, { room: 'living-room' });
      assert.deepEqual(resA.recorded, { source: 'recording', items: [1, 2] });
      assert.equal(resA.sentinelStatus, 404);
      assert.ok(resA.timeoutError.startsWith('TypeError:'), resA.timeoutError);
      assert.equal(resA.cancel, 'AbortError');
      assert.deepEqual(resA.dev, { status: 200, body: { env: 'local-dev', ok: true } });
      assert.equal(resA.ackStatus, 204);

      // Concurrent JS session B is isolated from A.
      assert.equal(resB.model, '3960X');
      assert.equal(resB.ownerBefore, 'RoomB');
      assert.equal(resB.savedBefore, null);
      assert.deepEqual(resB.profile, { room: 'bedroom' });
    } finally {
      await jsPageA.close();
      await jsPageB.close();
      await jsA.close();
      await jsB.close();
    }

    // Verify credentials were stripped from ALL opt-in dev endpoint requests (both BRS & JS).
    assert.ok(devReceivedHeaders.length >= 4, `Expected >=4 dev endpoint hits, got ${devReceivedHeaders.length}`);
    for (const hit of devReceivedHeaders) {
      assert.equal(hit.headers.authorization, undefined);
      assert.equal(hit.headers.cookie, undefined);
    }
    // Verify ZERO unintended requests reached the non-opted-in sentinel server.
    assert.equal(sentinelHits, 0);

    // Verify original fixture, recording, and preset files were never mutated.
    assert.equal(sha256(recordingPath), hashes.recording);
    assert.equal(sha256(fixturesPath), hashes.fixtures);
    assert.equal(sha256(presetsPath), hashes.presets);
  } finally {
    devServer.closeAllConnections();
    devServer.close();
    sentinel.closeAllConnections();
    sentinel.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = mkdtempSync(join(tmpdir(), 'brs-preview-fixtures-'));
  const browser = await chromium
    .launch({ channel: 'msedge', env: { ...process.env, HOME: userInfo().homedir } })
    .catch(() => chromium.launch());
  try {
    await checkFixturesAndPresets(browser, dir);
    console.log('brs-preview fixtures-and-presets checks passed');
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
