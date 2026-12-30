// @vitest-environment node
import { createServer } from 'node:http';
import { mkdtemp, realpath, rm, writeFile, readFile, chmod, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishChromeArtifact } from '../../scripts/publish-chrome.mjs';

vi.mock('node:timers/promises', async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, setTimeout: vi.fn(original.setTimeout) };
});

const fixtures = [];
const credentials = {
  extensionId: 'extension-1', publisherId: 'publisher-1', clientId: 'fixture-client',
  clientSecret: 'fixture-secret', refreshToken: 'fixture-refresh',
};
const item = { name: 'publishers/publisher-1/items/extension-1', itemId: 'extension-1' };
const uploadPath = `/upload/v2/${item.name}:upload`;
const statusPath = `/v2/${item.name}:fetchStatus`;
const publishPath = `/v2/${item.name}:publish`;
const token = { method: 'POST', path: '/token', body: { access_token: 'fixture-access-token' } };
const upload = (uploadState) => ({ method: 'POST', path: uploadPath, body: { ...item, uploadState } });
const status = (lastAsyncUploadState) => ({ method: 'GET', path: statusPath, body: { ...item, lastAsyncUploadState } });
const publish = (state = 'PENDING_REVIEW') => ({ method: 'POST', path: publishPath, body: { ...item, state } });

async function createFixture(responses) {
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'hosanna-chrome-publish-'));
  const artifact = join(directory, 'validated.zip');
  const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0xff, 0x80]);
  await writeFile(artifact, bytes);
  const calls = [];
  const queue = [...responses];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    calls.push({ method: request.method, path: request.url, headers: request.headers, body: Buffer.concat(chunks) });
    const expected = queue.shift();
    if (!expected || expected.method !== request.method || expected.path !== request.url) {
      response.writeHead(500).end('Unexpected fixture request');
      return;
    }
    if (expected.hang) return;
    response.writeHead(expected.status ?? 200, { 'Content-Type': 'application/json', ...expected.headers });
    if (expected.hangBody) { response.flushHeaders(); return; }
    response.end(typeof expected.body === 'string' ? expected.body : JSON.stringify(expected.body));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  fixtures.push({ server, directory });
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  return {
    calls, queue, artifact, directory, bytes,
    publish: (options = {}, selectedCredentials = credentials) => publishChromeArtifact(artifact, selectedCredentials, {
      endpoint, tokenEndpoint: `${endpoint}/token`, pollIntervalMs: 0,
      maxPolls: 3, requestTimeoutMs: 2_000, ...options,
    }),
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const { server, directory } of fixtures.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

describe('Chrome V2 publishing', () => {
  it('uploads the exact archive, waits for validation, and accepts pending human review', async () => {
    const responses = [token, upload('IN_PROGRESS'), status('IN_PROGRESS'), status('SUCCEEDED'), publish()];
    const fixture = await createFixture(responses);
    await expect(fixture.publish()).resolves.toEqual({ ...item, state: 'PENDING_REVIEW' });
    expect(fixture.calls.map(({ method, path }) => ({ method, path })))
      .toEqual(responses.map(({ method, path }) => ({ method, path })));
    expect(fixture.queue).toHaveLength(0);
    const auth = new URLSearchParams(fixture.calls[0].body.toString());
    expect(Object.fromEntries(auth)).toEqual({
      client_id: credentials.clientId, client_secret: credentials.clientSecret,
      refresh_token: credentials.refreshToken, grant_type: 'refresh_token',
    });
    for (const call of fixture.calls.slice(1)) expect(call.headers.authorization).toBe('Bearer fixture-access-token');
    expect(fixture.calls[1].headers['content-type']).toBe('application/zip');
    expect(fixture.calls[1].body).toEqual(fixture.bytes);
    expect(JSON.parse(fixture.calls.at(-1).body.toString())).toEqual({ publishType: 'DEFAULT_PUBLISH' });
  });

  it('publishes immediately validated uploads without polling', async () => {
    const fixture = await createFixture([token, upload('SUCCEEDED'), publish('PUBLISHED')]);
    await expect(fixture.publish()).resolves.toMatchObject({ state: 'PUBLISHED' });
    expect(fixture.calls).toHaveLength(3);
  });

  it.each(['FAILED', 'NOT_FOUND', 'UPLOAD_STATE_UNSPECIFIED', undefined])('does not submit an unsuccessful upload: %s', async (state) => {
    const fixture = await createFixture([token, upload('IN_PROGRESS'), status(state)]);
    await expect(fixture.publish()).rejects.toThrow('Chrome upload did not succeed');
    expect(fixture.calls).toHaveLength(3);
  });

  it.each(['REJECTED', 'CANCELLED', 'ITEM_STATE_UNSPECIFIED', undefined])('rejects an unsuccessful submission: %s', async (state) => {
    const response = publish();
    response.body.state = state;
    const fixture = await createFixture([token, upload('SUCCEEDED'), response]);
    await expect(fixture.publish()).rejects.toThrow('unsuccessful or unknown submission state');
  });

  it('bounds asynchronous validation polling and never submits after exhaustion', async () => {
    const fixture = await createFixture([token, upload('IN_PROGRESS'), ...Array.from({ length: 3 }, () => status('IN_PROGRESS'))]);
    await expect(fixture.publish()).rejects.toThrow('did not complete after 3 polls');
    expect(fixture.calls).toHaveLength(5);
  });

  it('does not start another poll when the deadline timer wakes one millisecond early', async () => {
    const fixture = await createFixture([token, upload('IN_PROGRESS')]);
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const wakeEarly = vi.fn(async (milliseconds) => { now += milliseconds - 1; });
    vi.mocked(delay).mockImplementationOnce(wakeEarly);
    await expect(fixture.publish({ operationTimeoutMs: 100, pollIntervalMs: 200 })).rejects.toThrow('operation timed out');
    expect(wakeEarly).toHaveBeenCalledExactlyOnceWith(100);
    expect(fixture.calls).toHaveLength(2);
  });

  it.each(['hang', 'hangBody'])('aborts a stalled upload response: %s', async (behavior) => {
    const fixture = await createFixture([token, { ...upload('SUCCEEDED'), [behavior]: true }]);
    await expect(fixture.publish({ requestTimeoutMs: 100 })).rejects.toThrow('timed out');
    expect(fixture.calls).toHaveLength(2);
  });

  it('aborts a stalled publish response without retrying the mutation', async () => {
    const fixture = await createFixture([token, upload('SUCCEEDED'), { ...publish(), hang: true }]);
    await expect(fixture.publish({ requestTimeoutMs: 100 })).rejects.toThrow('timed out');
    expect(fixture.calls).toHaveLength(3);
  });

  it('rejects HTTP errors without exposing response bodies or submitting an upload', async () => {
    const fixture = await createFixture([{ ...token, status: 401, body: { error: credentials.refreshToken } }]);
    await expect(fixture.publish()).rejects.toThrow('Chrome authentication returned HTTP 401; expected 200');
    expect(fixture.calls).toHaveLength(1);
  });

  it('rejects redirects before forwarding credentials', async () => {
    const fixture = await createFixture([{ ...token, status: 302, headers: { Location: '/leak' } }]);
    await expect(fixture.publish()).rejects.toThrow('Chrome authentication request failed');
    expect(fixture.calls).toHaveLength(1);
  });

  it.each([
    { ...token, body: {} },
    { ...token, body: 'invalid JSON' },
  ])('fails closed on malformed token responses', async (response) => {
    const fixture = await createFixture([response]);
    await expect(fixture.publish()).rejects.toThrow(/no access token|response is invalid/);
    expect(fixture.calls).toHaveLength(1);
  });

  it('requires response identity to match the configured publisher and extension', async () => {
    const response = upload('SUCCEEDED');
    response.body.name = 'publishers/other/items/extension-1';
    const fixture = await createFixture([token, response]);
    await expect(fixture.publish()).rejects.toThrow('unexpected item');
    expect(fixture.calls).toHaveLength(2);
  });

  it('requires the publisher ID before authentication', async () => {
    const fixture = await createFixture([]);
    await expect(fixture.publish({}, { ...credentials, publisherId: '' })).rejects.toThrow('Missing Chrome publisherId');
    expect(fixture.calls).toHaveLength(0);
  });

  it.each([
    { CHROME_PUBLISHER_ID: '' },
    { EDGE_PRODUCT_ID: 'fixture-product' },
    { EDGE_PRODUCT_ID: 'fixture-product', EDGE_CLIENT_ID: 'fixture-client', EDGE_API_KEY: '   ' },
  ])('validates both store credential sets before starting either publisher: %j', async (overrides) => {
    const fixture = await createFixture([]);
    const node = join(fixture.directory, 'node');
    const marker = join(fixture.directory, 'publisher-called');
    await writeFile(node, '#!/bin/sh\nprintf called > "$PUBLISHER_CALLED_MARKER"\nexit 91\n');
    await chmod(node, 0o755);
    const script = fileURLToPath(new URL('../../scripts/publish-stores.sh', import.meta.url));
    const result = spawnSync('/bin/bash', [script, fixture.artifact], {
      encoding: 'utf8', env: {
        PATH: `${fixture.directory}:${process.env.PATH}`, PUBLISHER_CALLED_MARKER: marker,
        CHROME_EXTENSION_ID: credentials.extensionId, CHROME_PUBLISHER_ID: credentials.publisherId,
        CHROME_CLIENT_ID: credentials.clientId, CHROME_CLIENT_SECRET: credentials.clientSecret,
        CHROME_REFRESH_TOKEN: credentials.refreshToken, ...overrides,
      },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Missing browser store credential/);
    await expect(access(marker)).rejects.toThrow();
    expect(fixture.calls).toHaveLength(0);
  });

  it('resolves a relative archive before changing to the package directory', async () => {
    const fixture = await createFixture([]);
    const node = join(fixture.directory, 'node');
    const marker = join(fixture.directory, 'artifact-path');
    await writeFile(node, '#!/bin/sh\nprintf "%s" "$2" > "$PUBLISHER_CALLED_MARKER"\n');
    await chmod(node, 0o755);
    const script = fileURLToPath(new URL('../../scripts/publish-stores.sh', import.meta.url));
    const result = spawnSync('/bin/bash', [script, 'validated.zip'], {
      cwd: fixture.directory, encoding: 'utf8', env: {
        PATH: `${fixture.directory}:${process.env.PATH}`, PUBLISHER_CALLED_MARKER: marker,
        CHROME_EXTENSION_ID: credentials.extensionId, CHROME_PUBLISHER_ID: credentials.publisherId,
        CHROME_CLIENT_ID: credentials.clientId, CHROME_CLIENT_SECRET: credentials.clientSecret,
        CHROME_REFRESH_TOKEN: credentials.refreshToken,
      },
    });
    expect(result.status).toBe(0);
    expect(await readFile(marker, 'utf8')).toBe(fixture.artifact);
  });
});
