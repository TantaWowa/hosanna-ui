/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WEB_RO_URL_TRANSFER_METHOD_MATRIX,
  WebRoUrlTransfer,
} from './WebRoUrlTransfer';
import { WebRoMessagePort } from './WebRoMessagePort';

function makeResponse(
  body: BodyInit | null,
  init: ResponseInit = {}
): Response {
  return new Response(body, {
    status: init.status ?? 200,
    statusText: init.statusText ?? 'OK',
    headers: init.headers,
  });
}

async function flushAsyncWork(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

async function nextUrlEvent(
  messagePort: WebRoMessagePort,
  timeoutMs = 1000
): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await flushAsyncWork();
    const event = messagePort.GetMessage();
    if (event) return event;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return null;
}

const realInternetIt =
  process.env.HS_REAL_INTERNET_TEST === '1' ? it : it.skip;

describe('WebRoUrlTransfer', () => {
  let urlTransfer: WebRoUrlTransfer;
  let messagePort: WebRoMessagePort;
  let fetchMock: any;
  let fileSystem: {
    readFile: ReturnType<typeof vi.fn>;
    writeFile: ReturnType<typeof vi.fn>;
    writeBytes: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    urlTransfer = new WebRoUrlTransfer();
    messagePort = new WebRoMessagePort();
    fileSystem = {
      readFile: vi.fn(),
      writeFile: vi.fn().mockReturnValue(true),
      writeBytes: vi.fn().mockReturnValue(true),
    };
    urlTransfer.SetMessagePort(messagePort);
    urlTransfer['fileSystem'] = fileSystem as any;
    urlTransfer.SetUrl('https://example.test/resource');
    fetchMock = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('documents each browser behavior in the exported method matrix', () => {
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.AsyncGetToString.status).toBe('implemented');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.AsyncGetToFile.status).toBe('implemented');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.AsyncCancel.status).toBe('implemented');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.EnableResume.status).toBe('unsupported');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.GetToString.status).toBe('unsupported');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.InitClientCertificates.status).toBe('unsupported');
    expect(WEB_RO_URL_TRANSFER_METHOD_MATRIX.EnablePeerVerification.status).toBe('browser-managed');
  });

  it('sends async GET requests through fetch and posts a Roku-compatible URL event', async () => {
    fetchMock.mockResolvedValue(
      makeResponse('response text', {
        status: 202,
        statusText: 'Accepted',
        headers: { 'x-test': 'yes' },
      })
    );

    expect(urlTransfer.AsyncGetToString()).toBe(true);
    await flushAsyncWork();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/resource',
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
        body: null,
      })
    );
    const event = await nextUrlEvent(messagePort);
    expect(event.GetSourceIdentity()).toBe(urlTransfer.GetIdentity());
    expect(event.GetInt()).toBe(1);
    expect(event.GetResponseCode()).toBe(202);
    expect(event.GetString()).toBe('response text');
    expect(event.GetFailureReason()).toBe('Accepted');
    expect(event.GetResponseHeaders()).toEqual(
      expect.objectContaining({ 'x-test': 'yes' })
    );
    expect(urlTransfer.GetFailureReason()).toBe('');
  });

  it('retains the response body as failure reason for failed string requests when enabled', async () => {
    fetchMock.mockResolvedValue(
      makeResponse('{"error":"bad"}', {
        status: 400,
        statusText: 'Bad Request',
      })
    );
    urlTransfer.RetainBodyOnError(true);

    await urlTransfer.initiateFetch();

    const event = messagePort.GetMessage();
    expect(event.GetResponseCode()).toBe(400);
    expect(event.GetString()).toBe('{"error":"bad"}');
    expect(event.GetFailureReason()).toBe('{"error":"bad"}');
    expect(event.GetResponseHeaders()).toEqual({});
    expect(urlTransfer.GetFailureReason()).toBe('{"error":"bad"}');
  });

  it('uses status text as failure reason for failed string requests when retain body is disabled', async () => {
    fetchMock.mockResolvedValue(
      makeResponse('{"error":"bad"}', {
        status: 403,
        statusText: 'Forbidden',
      })
    );
    urlTransfer.RetainBodyOnError(false);

    await urlTransfer.initiateFetch();

    const event = messagePort.GetMessage();
    expect(event.GetResponseCode()).toBe(403);
    expect(event.GetString()).toBe('{"error":"bad"}');
    expect(event.GetFailureReason()).toBe('Forbidden');
    expect(urlTransfer.GetFailureReason()).toBe('Forbidden');
  });

  it('sends async POST string requests with caller headers and body', async () => {
    fetchMock.mockResolvedValue(makeResponse('ok'));
    urlTransfer.AddHeader('X-Token', 'abc');

    expect(urlTransfer.AsyncPostFromString('payload')).toBe(true);
    await nextUrlEvent(messagePort);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/resource',
      expect.objectContaining({
        method: 'POST',
        body: 'payload',
        headers: expect.objectContaining({
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Token': 'abc',
        }),
      })
    );
  });

  it('honors SetRequest for non-GET async string requests', async () => {
    fetchMock.mockResolvedValue(makeResponse('ok'));
    urlTransfer.SetRequest('put');

    expect(urlTransfer.AsyncPostFromString('payload')).toBe(true);
    await nextUrlEvent(messagePort);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/resource',
      expect.objectContaining({
        method: 'PUT',
        body: 'payload',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      })
    );
  });

  it('posts HEAD response events with headers and no body', async () => {
    fetchMock.mockResolvedValue(
      makeResponse(null, {
        status: 204,
        statusText: 'No Content',
        headers: { etag: 'v1' },
      })
    );

    expect(urlTransfer.AsyncHead()).toBe(true);
    await flushAsyncWork();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/resource',
      expect.objectContaining({ method: 'HEAD', body: null })
    );
    const event = await nextUrlEvent(messagePort);
    expect(event.GetResponseCode()).toBe(204);
    expect(event.GetString()).toBe('');
    expect(event.GetResponseHeaders()).toEqual({ etag: 'v1' });
  });

  it('writes text file downloads through WebFileSystem', async () => {
    fetchMock.mockResolvedValue(
      makeResponse('plain text', {
        headers: { 'content-type': 'text/plain' },
      })
    );

    expect(urlTransfer.AsyncGetToFile('tmp:/download.txt')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(fileSystem.writeFile).toHaveBeenCalledWith(
      'tmp:/download.txt',
      'plain text',
      'text/plain'
    );
    expect(fileSystem.writeBytes).not.toHaveBeenCalled();
    expect(event.GetResponseCode()).toBe(200);
    expect(event.GetString()).toBe('');
  });

  it('writes binary file downloads through WebFileSystem', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    fetchMock.mockResolvedValue(
      makeResponse(bytes, {
        headers: { 'content-type': 'application/octet-stream' },
      })
    );

    expect(urlTransfer.AsyncGetToFile('tmp:/download.bin')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(fileSystem.writeBytes).toHaveBeenCalledWith(
      'tmp:/download.bin',
      bytes,
      'application/octet-stream'
    );
    expect(event.GetResponseCode()).toBe(200);
  });

  it('reports a rejected binary download write as a failed completion event', async () => {
    fileSystem.writeBytes.mockReturnValue(false);
    fetchMock.mockResolvedValue(
      makeResponse(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'application/octet-stream' },
      })
    );

    expect(urlTransfer.AsyncGetToFile('tmp:/rejected.bin')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(event.GetResponseCode()).toBe(0);
    expect(event.GetFailureReason()).toBe('Failed to write downloaded file: tmp:/rejected.bin');
    expect(urlTransfer.GetFailureReason()).toBe('Failed to write downloaded file: tmp:/rejected.bin');
  });

  it('retries without signal when fetch rejects a jsdom AbortSignal brand', async () => {
    fetchMock
      .mockRejectedValueOnce(
        new TypeError(
          'RequestInit: Expected signal ("AbortSignal {}") to be an instance of AbortSignal.'
        )
      )
      .mockResolvedValueOnce(
        makeResponse('plain text', {
          headers: { 'content-type': 'text/plain' },
        })
      );

    expect(urlTransfer.AsyncGetToFile('tmp:/download.txt')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeDefined();
    expect((fetchMock.mock.calls[1][1] as RequestInit).signal).toBeUndefined();
    expect(fileSystem.writeFile).toHaveBeenCalledWith(
      'tmp:/download.txt',
      'plain text',
      'text/plain'
    );
    expect(event.GetResponseCode()).toBe(200);
  });

  realInternetIt(
    'downloads a real internet JSON response through AsyncGetToFile',
    async () => {
      urlTransfer.SetUrl('https://dummyjson.com/test');

      expect(urlTransfer.AsyncGetToFile('tmp:/real-internet.json')).toBe(true);
      const event = await nextUrlEvent(messagePort, 10000);

      expect(event).not.toBeNull();
      expect(event.GetResponseCode()).toBe(200);
      expect(urlTransfer.GetFailureReason()).toBe('');
      expect(fileSystem.writeFile).toHaveBeenCalledTimes(1);
      expect(fileSystem.writeBytes).not.toHaveBeenCalled();

      const [path, body, contentType] = fileSystem.writeFile.mock.calls[0];
      expect(path).toBe('tmp:/real-internet.json');
      expect(contentType).toMatch(/^application\/json/);
      expect(JSON.parse(body)).toEqual(
        expect.objectContaining({
          status: 'ok',
          method: 'GET',
        })
      );
    },
    15000
  );

  it('posts failed file download responses without writing output', async () => {
    fetchMock.mockResolvedValue(
      makeResponse('missing', {
        status: 404,
        statusText: 'Not Found',
      })
    );

    expect(urlTransfer.AsyncGetToFile('tmp:/missing.txt')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(fileSystem.writeFile).not.toHaveBeenCalled();
    expect(fileSystem.writeBytes).not.toHaveBeenCalled();
    expect(event.GetResponseCode()).toBe(404);
    expect(event.GetFailureReason()).toBe('Not Found');
    expect(urlTransfer.GetFailureReason()).toBe('Not Found');
  });

  it('posts files from WebFileSystem as multipart form data', async () => {
    fileSystem.readFile.mockReturnValue('file body');
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: vi.fn().mockResolvedValue('uploaded'),
      headers: new Headers(),
    } as unknown as Response);

    expect(urlTransfer.AsyncPostFromFile('tmp:/upload.txt')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    const [, options] = fetchMock.mock.calls[0];
    expect(options).toEqual(expect.objectContaining({ method: 'POST' }));
    expect((options as RequestInit).body).toBeInstanceOf(FormData);
    expect(event.GetResponseCode()).toBe(200);
    expect(event.GetString()).toBe('uploaded');
  });

  it('posts files and writes response files through WebFileSystem', async () => {
    fileSystem.readFile.mockReturnValue('request file');
    fetchMock.mockResolvedValue(
      makeResponse('response file', {
        headers: { 'content-type': 'application/json' },
      })
    );

    expect(urlTransfer.AsyncPostFromFileToFile('tmp:/in.json', 'tmp:/out.json')).toBe(true);
    const event = await nextUrlEvent(messagePort);

    expect(fileSystem.writeFile).toHaveBeenCalledWith(
      'tmp:/out.json',
      'response file',
      'application/json'
    );
    expect(event.GetResponseCode()).toBe(200);
  });

  it('posts a failure event when fetch rejects', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    expect(urlTransfer.AsyncGetToString()).toBe(true);
    await flushAsyncWork();

    const event = messagePort.GetMessage();
    expect(event.GetResponseCode()).toBe(0);
    expect(event.GetFailureReason()).toBe('network down');
    expect(urlTransfer.GetFailureReason()).toBe('network down');
  });

  it('aborts active requests and posts a canceled event', async () => {
    fetchMock.mockImplementation((_url: unknown, options: RequestInit = {}) => {
      return new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    expect(urlTransfer.AsyncGetToString()).toBe(true);
    await Promise.resolve();
    expect(urlTransfer.AsyncCancel()).toBe(true);
    await flushAsyncWork();

    const event = messagePort.GetMessage();
    expect(event.GetResponseCode()).toBe(0);
    expect(event.GetFailureReason()).toBe('Transfer canceled');
    expect(urlTransfer.GetFailureReason()).toBe('Transfer canceled');
  });

  it('returns false when cancel is requested without an active request', () => {
    expect(urlTransfer.AsyncCancel()).toBe(false);
  });

  it('aborts transfers when the configured minimum transfer period expires', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url: unknown, options: RequestInit = {}) => {
      return new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    expect(urlTransfer.SetMinimumTransferRate(1, 1)).toBe(true);
    expect(urlTransfer.AsyncGetToString()).toBe(true);
    await Promise.resolve();
    vi.advanceTimersByTime(1000);
    await flushAsyncWork();

    const event = messagePort.GetMessage();
    expect(event.GetResponseCode()).toBe(0);
    expect(event.GetFailureReason()).toBe('Transfer timed out after 1000ms');
    expect(urlTransfer.GetFailureReason()).toBe('Transfer timed out after 1000ms');
  });

  it('uses include credentials after cookies are added or enabled', async () => {
    fetchMock.mockResolvedValue(makeResponse('ok'));
    expect(urlTransfer.AddCookies({ session: 'abc' })).toBe(true);

    await urlTransfer.initiateFetch();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/resource',
      expect.objectContaining({ credentials: 'include' })
    );
  });

  it('returns stable unsupported values for browser-impossible APIs', () => {
    expect(urlTransfer.InitClientCertificates()).toBe(false);
    expect(urlTransfer.SetCertificatesFile('pkg:/cert.pem')).toBe(false);
    expect(urlTransfer.SetCertificatesDepth(3)).toBe(false);
    expect(urlTransfer.EnableResume(true)).toBe(false);
  });

  it('accepts browser-managed verification toggles without bypassing browser TLS policy', () => {
    expect(urlTransfer.EnableHostVerification(false)).toBe(true);
    expect(urlTransfer.EnablePeerVerification(false)).toBe(true);
  });

  it('throws one stable error for synchronous transfer APIs', () => {
    const message = 'Synchronous roUrlTransfer APIs are not supported in the browser target';

    expect(() => urlTransfer.GetToString()).toThrow(message);
    expect(() => urlTransfer.PostFromString('body')).toThrow(message);
    expect(() => urlTransfer.GetToFile('tmp:/out.txt')).toThrow(message);
    expect(() => urlTransfer.PostFromFile('tmp:/in.txt')).toThrow(message);
  });

  it('keeps URL, request, header, encoding, and auth helpers compatible', () => {
    urlTransfer.SetUrl('https://example.test/next');
    urlTransfer.SetRequest('delete');

    expect(urlTransfer.GetUrl()).toBe('https://example.test/next');
    expect(urlTransfer.GetRequest()).toBe('DELETE');
    expect(urlTransfer.AddHeader('X-One', '1')).toBe(true);
    expect(urlTransfer.SetHeaders({ 'X-Two': '2' })).toBe(true);
    expect(urlTransfer.headers).toEqual(expect.objectContaining({ 'X-One': '1', 'X-Two': '2' }));
    expect(urlTransfer.SetUserAndPassword('user', 'pass')).toBe(true);
    expect(urlTransfer.headers.Authorization).toBe('Basic dXNlcjpwYXNz');
    expect(urlTransfer.Escape('a b')).toBe('a%20b');
    expect(urlTransfer.Unescape('a%20b')).toBe('a b');
    expect(urlTransfer.UrlEncode('https://example.test/a b')).toBe('https%3A%2F%2Fexample.test%2Fa%20b');
    expect(urlTransfer.EnableEncodings(true)).toBe(true);
    expect(urlTransfer.EnableFreshConnection(false)).toBe(true);
  });
});
