// @vitest-environment node
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishEdgeArtifact } from '../../scripts/publish-edge.mjs';

vi.mock('node:timers/promises', async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, setTimeout: vi.fn(original.setTimeout) };
});

const fixtures = [];
const credentials = { productId: 'product-1', clientId: 'fixture-client', apiKey: 'fixture-key' };
const upload = '/v1/products/product-1/submissions/draft/package';
const submission = '/v1/products/product-1/submissions';
const accepted = (path, operation) => ({ method: 'POST', path, status: 202, headers: { Location: operation } });
const status = (path, operation, value, extra = {}) => ({
  method: 'GET', path: `${path}/operations/${operation}`, status: 200,
  body: { id: operation, status: value, ...extra },
});
const pending = (path, operation, body = '') => ({
  method: 'GET', path: `${path}/operations/${operation}`, status: 202, body,
});

async function createFixture(responses) {
  const directory = await mkdtemp(join(tmpdir(), 'hosanna-edge-publish-'));
  const artifact = join(directory, 'extension.zip');
  await writeFile(artifact, 'fixture ZIP bytes');
  const calls = [];
  const queue = [...responses];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    calls.push({ method: request.method, path: request.url, headers: request.headers, body: Buffer.concat(chunks).toString() });
    const expected = queue.shift();
    if (!expected || expected.method !== request.method || expected.path !== request.url) {
      response.writeHead(500).end('Unexpected fixture request');
      return;
    }
    if (expected.hang) return;
    response.writeHead(expected.status, expected.headers ?? { 'Content-Type': 'application/json' });
    response.end(typeof expected.body === 'string' ? expected.body : JSON.stringify(expected.body ?? {}));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  fixtures.push({ server, directory });
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  return {
    calls, queue, endpoint,
    publish: (options = {}) => publishEdgeArtifact(artifact, credentials, {
      endpoint, pollIntervalMs: 0, maxPolls: 3, requestTimeoutMs: 2_000,
      ...options,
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

describe('Edge asynchronous publishing', () => {
  it('waits for upload success before submission, then waits for submission success', async () => {
    const responses = [
      accepted(upload, 'upload-1'),
      status(upload, 'upload-1', 'InProgress'),
      status(upload, 'upload-1', 'Succeeded'),
      accepted(submission, 'publish-1'),
      status(submission, 'publish-1', 'InProgress'),
      status(submission, 'publish-1', 'Succeeded'),
    ];
    const fixture = await createFixture(responses);
    await expect(fixture.publish()).resolves.toMatchObject({ status: 'Succeeded', id: 'publish-1' });
    expect(fixture.calls.map(({ method, path }) => ({ method, path })))
      .toEqual(responses.map(({ method, path }) => ({ method, path })));
    expect(fixture.queue).toHaveLength(0);
    for (const call of fixture.calls) {
      expect(call.headers.authorization).toBe('ApiKey fixture-key');
      expect(call.headers['x-clientid']).toBe('fixture-client');
    }
    expect(fixture.calls[0].headers['content-type']).toBe('application/zip');
    expect(fixture.calls[0].body).toBe('fixture ZIP bytes');
    expect(JSON.parse(fixture.calls[3].body)).toEqual({ notes: 'Hosanna monorepo release' });
  });

  it('accepts a same-product operation path in Location', async () => {
    const fixture = await createFixture([
      accepted(upload, `${upload}/operations/upload-1`),
      status(upload, 'upload-1', 'Succeeded'),
      accepted(submission, `${submission}/operations/publish-1`),
      status(submission, 'publish-1', 'Succeeded'),
    ]);
    await expect(fixture.publish()).resolves.toMatchObject({ status: 'Succeeded' });
  });

  it('waits through empty and populated HTTP 202 responses at both stages', async () => {
    const responses = [
      accepted(upload, 'upload-1'),
      pending(upload, 'upload-1'),
      pending(upload, 'upload-1', { status: 'InProgress' }),
      status(upload, 'upload-1', 'Succeeded'),
      accepted(submission, 'publish-1'),
      pending(submission, 'publish-1', ' \n'),
      pending(submission, 'publish-1', { status: 'InProgress' }),
      status(submission, 'publish-1', 'Succeeded'),
    ];
    const fixture = await createFixture(responses);
    await expect(fixture.publish()).resolves.toMatchObject({ status: 'Succeeded', id: 'publish-1' });
    expect(fixture.calls.map(({ method, path }) => ({ method, path })))
      .toEqual(responses.map(({ method, path }) => ({ method, path })));
    expect(fixture.queue).toHaveLength(0);
  });

  it('accepts validated terminal success bodies under HTTP 202 at both stages', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      pending(upload, 'upload-1', { id: 'upload-1', status: 'Succeeded' }),
      accepted(submission, 'publish-1'),
      pending(submission, 'publish-1', { id: 'publish-1', status: 'Succeeded' }),
    ]);
    await expect(fixture.publish()).resolves.toMatchObject({ status: 'Succeeded', id: 'publish-1' });
    expect(fixture.calls).toHaveLength(4);
    expect(fixture.queue).toHaveLength(0);
  });

  it.each(['upload', 'submission'])('rejects a failed HTTP 202 %s operation', async (stage) => {
    const fixture = await createFixture(stage === 'upload' ? [
      accepted(upload, 'upload-1'),
      pending(upload, 'upload-1', { status: 'Failed', errorCode: 'InvalidPackage', message: 'Bad ZIP' }),
    ] : [
      accepted(upload, 'upload-1'), status(upload, 'upload-1', 'Succeeded'),
      accepted(submission, 'publish-1'),
      pending(submission, 'publish-1', { status: 'Failed', errorCode: 'InvalidPackage', message: 'Bad ZIP' }),
    ]);
    await expect(fixture.publish()).rejects.toThrow(`Edge ${stage} operation failed: InvalidPackage: Bad ZIP`);
    expect(fixture.calls).toHaveLength(stage === 'upload' ? 2 : 4);
  });

  it('never submits after a failed upload', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      status(upload, 'upload-1', 'Failed', { errorCode: 'InvalidPackage', message: 'Bad ZIP' }),
    ]);
    await expect(fixture.publish()).rejects.toThrow('Edge upload operation failed: InvalidPackage: Bad ZIP');
    expect(fixture.calls).toHaveLength(2);
  });

  it('fails when the submission operation fails after acceptance', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'), status(upload, 'upload-1', 'Succeeded'),
      accepted(submission, 'publish-1'),
      status(submission, 'publish-1', 'Failed', { errorCode: 'SubmissionValidationError' }),
    ]);
    await expect(fixture.publish()).rejects.toThrow('Edge submission operation failed: SubmissionValidationError');
    expect(fixture.calls).toHaveLength(4);
  });

  it.each([
    { headers: {}, error: 'no Location operation ID' },
    { headers: { Location: 'https://example.invalid/operation' }, error: 'invalid Location operation' },
  ])('fails before polling an invalid Location: $error', async ({ headers, error }) => {
    const fixture = await createFixture([{ method: 'POST', path: upload, status: 202, headers }]);
    await expect(fixture.publish()).rejects.toThrow(error);
    expect(fixture.calls).toHaveLength(1);
  });

  it('fails on an HTTP error without submitting', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      { method: 'GET', path: `${upload}/operations/upload-1`, status: 503 },
    ]);
    await expect(fixture.publish()).rejects.toThrow('Edge upload returned HTTP 503');
    expect(fixture.calls).toHaveLength(2);
  });

  it.each([200, 202])('rejects an unknown operation status under HTTP %s', async (httpStatus) => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      { ...status(upload, 'upload-1', 'UnexpectedState'), status: httpStatus },
    ]);
    await expect(fixture.publish()).rejects.toThrow('unknown operation status');
    expect(fixture.calls).toHaveLength(2);
  });

  it.each([
    { httpStatus: 200, body: '' },
    { httpStatus: 200, body: 'not JSON' },
    { httpStatus: 202, body: 'not JSON' },
    { httpStatus: 202, body: '{}' },
    { httpStatus: 202, body: 'null' },
  ])('rejects an invalid HTTP $httpStatus status body: $body', async ({ httpStatus, body }) => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      { ...pending(upload, 'upload-1', body), status: httpStatus },
    ]);
    await expect(fixture.publish()).rejects.toThrow();
    expect(fixture.calls).toHaveLength(2);
  });

  it('bounds the number of InProgress polls and never submits afterward', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      ...Array.from({ length: 3 }, () => status(upload, 'upload-1', 'InProgress')),
    ]);
    await expect(fixture.publish()).rejects.toThrow('did not complete after 3 polls');
    expect(fixture.calls).toHaveLength(4);
  });

  it.each(['', { status: 'InProgress' }])('bounds HTTP 202 polls and never submits afterward: %j', async (body) => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      ...Array.from({ length: 3 }, () => pending(upload, 'upload-1', body)),
    ]);
    await expect(fixture.publish()).rejects.toThrow('did not complete after 3 polls');
    expect(fixture.calls).toHaveLength(4);
  });

  it('does not start another HTTP 202 poll when the deadline timer wakes one millisecond early', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      pending(upload, 'upload-1'),
    ]);
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const wakeEarly = vi.fn(async (milliseconds) => { now += milliseconds - 1; });
    vi.mocked(delay).mockImplementationOnce(wakeEarly);
    await expect(fixture.publish({ operationTimeoutMs: 100, pollIntervalMs: 1_000 }))
      .rejects.toThrow('Edge upload operation timed out');
    expect(wakeEarly).toHaveBeenCalledExactlyOnceWith(100);
    expect(fixture.calls).toHaveLength(2);
  });

  it('rejects a polling redirect without following it or submitting', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      { method: 'GET', path: `${upload}/operations/upload-1`, status: 302, headers: { Location: '/redirected' } },
    ]);
    await expect(fixture.publish()).rejects.toThrow('Edge upload request failed');
    expect(fixture.calls).toHaveLength(2);
  });

  it('times out a stalled status request without submitting', async () => {
    const fixture = await createFixture([
      accepted(upload, 'upload-1'),
      { method: 'GET', path: `${upload}/operations/upload-1`, hang: true },
    ]);
    await expect(fixture.publish({ requestTimeoutMs: 100 })).rejects.toThrow(/timed out|timeout/i);
    expect(fixture.calls).toHaveLength(2);
  });
});
