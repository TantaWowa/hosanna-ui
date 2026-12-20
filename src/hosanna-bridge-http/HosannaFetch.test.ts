import { WebRoTimespan } from '../hosanna-bridge-targets/web/brs/WebRoTimespan';
/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import {
  describe,
  it,
  expect,
  beforeEach,
  beforeAll,
  afterEach,
} from 'vitest';
import jest from 'jest-mock';
import { ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebRoUrlEvent } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoUrlEvent';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { isValidResponse, HsFetch, HsFetchOptions, IHsFetchError } from './HosannaFetch';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';

describe('HsFetch', () => {
  beforeAll(() => {

    const appUtilsInstance = AppUtils.instance as any;
    Object.defineProperty(appUtilsInstance, '__hs_global', {
      value: {
        __hs_container: {
        },
      },
      writable: true,
    });
    addWebGlobals();

    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('isValidResponse', () => {
    it('should return true for a 200 response code', () => {
      const event = new WebRoUrlEvent(1, 'OK', 200, 'OK', {});
      expect(isValidResponse(event)).toBe(true);
    });

    it('should return true for a 299 response code', () => {
      const event = new WebRoUrlEvent(
        2,
        'Partial Content',
        299,
        'Partial Content',
        {}
      );
      expect(isValidResponse(event)).toBe(true);
    });

    it('should return false for a 300 response code', () => {
      const event = new WebRoUrlEvent(
        3,
        'Multiple Choices',
        300,
        'Multiple Choices',
        {}
      );
      expect(isValidResponse(event)).toBe(false);
    });

    it('should return false for a 404 response code', () => {
      const event = new WebRoUrlEvent(4, 'Not Found', 404, 'Not Found', {});
      expect(isValidResponse(event)).toBe(false);
    });

    it('should return false for a 500 response code', () => {
      const event = new WebRoUrlEvent(
        5,
        'Internal Server Error',
        500,
        'Internal Server Error',
        {}
      );
      expect(isValidResponse(event)).toBe(false);
    });

    it('should return false for a 100 response code', () => {
      const event = new WebRoUrlEvent(6, 'Continue', 100, 'Continue', {});
      expect(isValidResponse(event)).toBe(false);
    });
  });

  describe('createHsFetchResponse', () => {
    let hsFetch: HsFetch;
    let mockTransfer: ISGROUrlTransfer;

    beforeEach(() => {
      hsFetch = new HsFetch();
      mockTransfer = {} as ISGROUrlTransfer; // Mocked transfer object
    });

    it('counts the original UTF-8 body before parsing only when requested', () => {
      const body = '{  "title": "café 🎬" }\n';
      const event = new WebRoUrlEvent(1, body, 200, '', { 'Content-Type': 'application/json' });
      const standard = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(standard.responseBodyBytes).toBeUndefined();
      const measured = hsFetch.createHsFetchResponse(event, mockTransfer, false, true);
      expect(measured.responseBodyBytes).toBe(Buffer.byteLength(body, 'utf8'));
      expect(measured.responseBodyBytes).not.toBe(body.length);
      expect(measured.responseBodyBytes).not.toBe(Buffer.byteLength(JSON.stringify(measured.json), 'utf8'));
      expect(measured.json).toEqual({ title: 'café 🎬' });
    });

    it('should return a successful response for a 200 status code', () => {
      const event = new WebRoUrlEvent(1, 'Success', 200, '', {
        'Content-Type': 'text/plain',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.statusText).toBe('');
      expect(response.text).toBe('Success');
      expect(response.json).toBeUndefined();
      expect(response.headers).toEqual({ 'content-type': 'text/plain' });
    });

    it('should return a failed response for a 404 status code', () => {
      const event = new WebRoUrlEvent(2, 'Not Found', 404, 'Not Found', {
        'Content-Type': 'text/html',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(response.ok).toBe(false);
      expect(response.status).toBe(404);
      expect(response.statusText).toBe('Not Found');
      expect(response.text).toBe('Not Found');
      expect(response.json).toBeUndefined();

      //note that response headers are cleared out for a failure
      expect(response.headers).toEqual({});
    });

    it('should parse JSON response when Content-Type is application/json', () => {
      const jsonData = { message: 'Success' };
      const event = new WebRoUrlEvent(3, JSON.stringify(jsonData), 200, 'OK', {
        'Content-Type': 'application/json',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.statusText).toBe('OK');
      expect(response.json).toEqual(jsonData);
      expect(response.text).toBeUndefined();
      expect(response.headers).toEqual({ 'content-type': 'application/json' });
    });

    it('should handle empty headers and response body correctly', () => {
      const event = new WebRoUrlEvent(4, '', 204, 'No Content', {});

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(response.ok).toBe(true);
      expect(response.status).toBe(204);
      expect(response.statusText).toBe('No Content');
      expect(response.text).toBe('');
      expect(response.json).toBeUndefined();
      expect(response.headers).toEqual({});
    });

    it('should correctly assign transfer and response fields', () => {
      const event = new WebRoUrlEvent(5, 'Response text', 200, 'OK', {
        'Content-Type': 'text/plain',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);
      expect(response.transfer).toBe(mockTransfer);
      expect(response.response).toBe(event);
    });

    it('should force text response and skip JSON parsing when forceText is true', () => {
      const jsonData = { message: 'Success' };
      const rawBody = JSON.stringify(jsonData);
      const event = new WebRoUrlEvent(6, rawBody, 200, 'OK', {
        'Content-Type': 'application/json',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer, true);

      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.json).toBeUndefined();
      expect(response.text).toBe(rawBody);
      expect(response.headers).toEqual({ 'content-type': 'application/json' });
    });

    it('should leave json and text undefined when Content-Type is application/json but body is invalid JSON', () => {
      const event = new WebRoUrlEvent(7, 'not valid json', 200, 'OK', {
        'Content-Type': 'application/json',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);

      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.json).toBeUndefined();
      expect(response.text).toBeUndefined();
      expect(response.headers).toEqual({ 'content-type': 'application/json' });
    });

    it('should normalize response header keys to lowercase', () => {
      const event = new WebRoUrlEvent(8, 'OK', 200, 'OK', {
        'Content-Type': 'text/plain',
        'X-Custom-Header': 'custom-value',
        'Cache-Control': 'no-cache',
      });

      const response = hsFetch.createHsFetchResponse(event, mockTransfer);

      expect(response.headers['content-type']).toBe('text/plain');
      expect(response.headers['x-custom-header']).toBe('custom-value');
      expect(response.headers['cache-control']).toBe('no-cache');
    });
  });

  describe('request headers', () => {
    let originalCreateObject: typeof CreateObject;
    let mockTransfer: any;
    let mockPort: { GetMessage: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      originalCreateObject = CreateObject;
      AppUtils.register('timerService', {
        registerTickable: vi.fn(),
        unregisterTickable: vi.fn(),
        _tick: vi.fn(),
      });
      mockTransfer = {
        headers: {} as Record<string, string>,
        SetCertificatesFile: vi.fn(),
        SetUrl: vi.fn(),
        SetMessagePort: vi.fn(),
        AddHeader: vi.fn((key: string, value: string) => {
          mockTransfer.headers[key] = value;
          return true;
        }),
        EnableCookies: vi.fn(),
        RetainBodyOnError: vi.fn(),
        SetRequest: vi.fn(),
        AsyncGetToString: vi.fn(),
        AsyncHead: vi.fn(),
        AsyncPostFromString: vi.fn(),
        GetIdentity: vi.fn(() => 101),
      };
      mockPort = { GetMessage: vi.fn() };

      (globalThis as any).CreateObject = vi.fn((type: string) => {
        if (type === 'roTimespan') return new WebRoTimespan();
        if (type === 'roUrlTransfer') {
          return mockTransfer;
        }

        return mockPort;
      });
    });

    afterEach(() => {
      (globalThis as any).CreateObject = originalCreateObject;
    });

    it('treats an omitted method as GET and does not add Content-Type', () => {
      const hosannaFetch = new HsFetch();

      hosannaFetch.fetch('https://example.com/playlist.m3u8');

      expect(mockTransfer.AsyncGetToString).toHaveBeenCalled();
      expect(mockTransfer.SetRequest).not.toHaveBeenCalled();
      expect(mockTransfer.headers).toEqual({
        Accept: 'application/json',
      });
    });

    it('adds the default Content-Type for body-capable methods', () => {
      const hosannaFetch = new HsFetch();

      hosannaFetch.fetch('https://example.com/posts', {
        method: HttpMethod.POST,
        body: JSON.stringify({ ok: true }),
      });

      expect(mockTransfer.AsyncPostFromString).toHaveBeenCalledWith('{"ok":true}');
      expect(mockTransfer.SetRequest).toHaveBeenCalledWith(HttpMethod.POST);
      expect(mockTransfer.headers).toEqual({
        Accept: 'application/json',
        'Content-Type': 'application/json',
      });
    });

    it.each([
      [401, '{"code":"invalid_api_token"}'],
      [403, '{"code":"invalid_refresh_token"}'],
      [500, '{"code":"server_error"}'],
      [400, 'not JSON'],
      [422, ''],
    ])('retains the raw %s error body and the direct caller event', (status, body) => {
      const event = new WebRoUrlEvent(101, body, status, 'Fixture failure', {});
      mockPort.GetMessage.mockReturnValue(event);
      const fetch = new HsFetch();
      let error: IHsFetchError | undefined;
      fetch.fetch('http://127.0.0.1/fixture', { retainBodyError: true }).catch(reason => { error = reason; });

      fetch.activeRequests.get(101)!.promise._tick();

      expect(mockTransfer.RetainBodyOnError).toHaveBeenCalledWith(true);
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toBe(`Request failed with status ${status}: Fixture failure`);
      expect(error?.responseCode).toBe(status);
      expect(error?.body).toBe(body);
      expect(error?.event).toBe(event);
      expect(fetch.activeRequests.size).toBe(0);
    });

    it.each([false, undefined])('does not expose a body when retention is %s', retainBodyError => {
      const event = new WebRoUrlEvent(101, 'not retained', 401, 'Unauthorized', {});
      mockPort.GetMessage.mockReturnValue(event);
      const fetch = new HsFetch();
      let error: IHsFetchError | undefined;
      fetch.fetch('http://127.0.0.1/fixture', { retainBodyError }).catch(reason => { error = reason; });

      fetch.activeRequests.get(101)!.promise._tick();

      expect(error?.body).toBeUndefined();
      expect(error).not.toHaveProperty('body');
      expect(error?.event).toBe(event);
      if (retainBodyError === undefined) expect(mockTransfer.RetainBodyOnError).not.toHaveBeenCalled();
      else expect(mockTransfer.RetainBodyOnError).toHaveBeenCalledWith(false);
    });

    it.each([-28, 0])('does not change transport error %s into a retained HTTP body', status => {
      const event = new WebRoUrlEvent(101, 'transport detail', status, 'Transport failure', {});
      mockPort.GetMessage.mockReturnValue(event);
      const fetch = new HsFetch();
      let error: IHsFetchError | undefined;
      fetch.fetch('http://127.0.0.1/fixture', { retainBodyError: true }).catch(reason => { error = reason; });

      fetch.activeRequests.get(101)!.promise._tick();

      expect(error).toBeInstanceOf(Error);
      expect(error?.responseCode).toBe(status);
      expect(error?.body).toBeUndefined();
      expect(error?.event).toBe(event);
    });
  });

  describe('not-ci: HsFetch Integration Tests', () => {
    const publicApiUrl = 'https://jsonplaceholder.typicode.com';
    let hosannaFetch: HsFetch;
    let timerService: jest.Mocked<TimerService>;

    let tickInterval: any;

    beforeEach(() => {
      // Create and inject a mock TimerService
      timerService = {
        registerTickable: jest.fn(),
        unregisterTickable: jest.fn(),
        _tick: jest.fn(),
      } as unknown as jest.Mocked<TimerService>;
      AppUtils.register('timerService', timerService);

      hosannaFetch = new HsFetch();
    });

    afterEach(() => {
      clearInterval(tickInterval);
    });

    const simulateTick = (interval: number = 50) => {
      const activeRequest = hosannaFetch.activeRequests.values().next().value;

      tickInterval = setInterval(() => {
        activeRequest?.promise?._tick();
      }, interval);

      activeRequest?.promise.finally(() => clearInterval(tickInterval));
    };

    it('should perform a GET request and return JSON response', async () => {
      const options: HsFetchOptions = { method: HttpMethod.GET };
      const url = `${publicApiUrl}/posts/1`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      await fetchPromise.then((response) => {
        expect(response.ok).toBe(true);
        expect(response.status).toBe(200);
        expect(response.json).toHaveProperty('userId');
      });
    });

    it('should accept postProcessFunction and contextData in options and complete successfully', async () => {
      const postProcessFn = () => { };
      const contextData = { rowId: 'row1', source: 'eager' };
      const options: HsFetchOptions = {
        method: HttpMethod.GET,
        postProcessFunction: postProcessFn as any,
        contextData,
      };
      const url = `${publicApiUrl}/posts/1`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      const response = await fetchPromise;
      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.json).toHaveProperty('userId');
    });

    //FIXME(gcook)
    it('should perform a POST request and return JSON response', async () => {
      const options: HsFetchOptions = {
        method: HttpMethod.POST,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'foo', body: 'bar', userId: 1 }),
      };
      const url = `${publicApiUrl}/posts`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      const response = await fetchPromise;
      expect(response.ok).toBe(true);
      expect(response.status).toBeGreaterThanOrEqual(200); // Standard response code for a successful POST
      expect(response.status).toBeLessThanOrEqual(300); // Standard response code for a successful POST
      expect(response.json).toHaveProperty('id');
    });

    it('should perform a HEAD request and receive response headers only', async () => {
      const options: HsFetchOptions = { method: HttpMethod.HEAD };
      const url = `${publicApiUrl}/posts/1`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      const response = await fetchPromise;
      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.headers).toHaveProperty('content-type');
    });

    it('should perform a PATCH request and receive response', async () => {
      const options: HsFetchOptions = { method: HttpMethod.PATCH };
      const url = `${publicApiUrl}/posts/1`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      const response = await fetchPromise;
      expect(response.ok).toBe(true);
      expect(response.status).toBe(200);
      expect(response.headers).toHaveProperty('content-type');
    });

    it('should handle cancellation of a request before it starts', async () => {
      const options: HsFetchOptions = { method: HttpMethod.GET };
      const url = `${publicApiUrl}/posts/1`;
      const cancellationToken = new HsCancellationToken();
      cancellationToken.cancel();

      const fetchPromise = hosannaFetch.fetch(url, options, cancellationToken);
      simulateTick();

      await expect(fetchPromise).rejects.toThrow('Fetch request was canceled');
    });

    //FIX THIS TEST
    it.skip('should handle cancellation of a request after it starts', async () => {
      const options: HsFetchOptions = { method: HttpMethod.GET };
      const url = `${publicApiUrl}/posts/1`;
      const cancellationToken = new HsCancellationToken();

      const fetchPromise = hosannaFetch.fetch(url, options, cancellationToken);

      cancellationToken.cancel();
      simulateTick();

      await expect(fetchPromise).rejects.toThrow('Fetch request was canceled');
    });

    //FIX THIS TEST
    it.skip('should handle an error response for an invalid request', async () => {
      const options: HsFetchOptions = { method: HttpMethod.GET };
      const url = `${publicApiUrl}/invalid-endpoint`;

      const fetchPromise = hosannaFetch.fetch(url, options);
      simulateTick();

      await expect(fetchPromise).rejects.toThrow('Request failed with status');
    });
  });
});
