import { afterEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '../../hosanna-bridge-core/Promises';
import { AsyncCommand } from '../../hosanna-ui/async/AsyncApi';
import { WebRoUrlEvent } from '../web/brs/WebRoUrlEvent';
import { fetch } from './polyfills.roku';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

const url = 'https://example.org/items';

function dispatch(result: HsPromise<unknown>) {
  return vi.spyOn(AsyncCommand.prototype, 'dispatch').mockImplementationOnce(function (this: AsyncCommand) {
    this.promise = result;
  });
}

describe('Roku fetch', () => {
  afterEach(() => vi.restoreAllMocks());

  it('dispatches the request and copies response headers independently of the request', async () => {
    const headers = { 'Content-Type': 'application/json', 'X-Test': 'response' };
    const send = dispatch(HsPromise.resolve<unknown>({ status: 201, json: false, headers }));
    const result = await fetch(url, { method: 'post', headers: { 'X-Test': 'request' }, body: 'data' });

    expect(send).toHaveBeenCalledWith('Http.Post', { url, headers: { 'X-Test': 'request' }, body: 'data' });
    expect(result).toMatchObject({ ok: true, status: 201, _jsonData: false });
    expect(result.json()).toBe(false);
    expect(result.text()).toBe('false');
    expect(result.headers['X-Test']).toBe('response');
    expect(result.headers.get?.('x-test')).toBe('response');
    expect(result.headers.has?.('CoNtEnT-TyPe')).toBe(true);
    expect(result.headers.get?.('missing')).toBeNull();
    expect(result.headers.entries?.()).toContainEqual(['X-Test', 'response']);
    expect(headers).not.toHaveProperty('get');
  });

  it('keeps explicit false, parses raw text on demand and preserves the serialized body', async () => {
    const text = '{"id":1}';
    dispatch(HsPromise.resolve<unknown>({ status: 200, ok: false, text }));
    const result = await fetch(url);
    expect(result).toMatchObject({ ok: false, status: 200, _textData: text });
    expect(result.text()).toBe(text);
    expect(result.json()).toEqual({ id: 1 });
  });

  it('keeps the invalid-status fallback and reports malformed JSON only when read', async () => {
    dispatch(HsPromise.resolve<unknown>({ status: '200', text: 'invalid-body' }));
    const result = await fetch(url);
    expect(result).toMatchObject({ ok: false, status: 0 });
    expect(result.text()).toBe('invalid-body');
    expect(() => result.json()).toThrow('JSON parse error');
  });

  it.each([undefined, null])('keeps the no-response result for %s', async value => {
    dispatch(HsPromise.resolve<unknown>(value));
    const result = await fetch(url);
    expect(result).toMatchObject({ ok: false, status: 0, statusText: 'No response' });
    expect(result.headers).toEqual({});
    expect(result.text()).toBe('');
    expect(() => result.json()).toThrow('No response data');
  });

  it('reads a URL event using its original receiver', async () => {
    const event = new WebRoUrlEvent(1, '{"error":true}', 404, 'Not Found', {});
    dispatch(HsPromise.reject({ event }));
    const result = await fetch(url);
    expect(result).toMatchObject({ ok: false, status: 404, statusText: 'Not Found' });
    expect(result.json()).toEqual({ error: true });
    expect(result.text()).toBe('{"error":true}');
  });

  it('prefers a supplied response code and handles a partial event with mixed-case headers', async () => {
    const getCode = vi.fn(() => 500);
    const event = { GetResponseCode: getCode, GetResponseHeaders: () => ({ 'X-Test': 'value' }) };
    dispatch(HsPromise.reject({ responseCode: 0, message: 'Failure', event }));
    const result = await fetch(url);
    expect(getCode).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, status: 0, statusText: 'Failure' });
    expect(result.headers['x-test']).toBe('value');
    expect(result.headers.get?.('X-TEST')).toBe('value');
    expect(result.text()).toBe('');
    expect(() => result.json()).toThrow('No JSON data available');
  });

  it('preserves a non-object rejection for the caller', async () => {
    dispatch(HsPromise.reject('offline'));
    const result = await fetch(url);
    expect(result).toMatchObject({ status: 0, ok: false, statusText: 'Network error' });
    expect(result.headers.get?.('missing')).toBeNull();
    expect(result.headers.has?.('missing')).toBe(false);
    expect(result.headers.entries?.()).toEqual([]);
    expect(() => result.json()).toThrow('offline');
  });
});
