/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Mock hs_resolveAsyncFunctionPointer globally (signature matches globals.d.ts)
declare global {
  function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;
}
global.hs_resolveAsyncFunctionPointer = vi.fn((ptr: any) => {
  // Return the function pointer as-is for testing (in real runtime it would resolve from string)
  return typeof ptr === 'function' ? ptr : () => { };
}) as typeof globalThis.hs_resolveAsyncFunctionPointer;

import { HttpCommands } from './HttpCommands';
import { IAsyncCommand, AsyncCommandState } from './AsyncApi';
import { HttpArgs, HttpDownloadFileArgs, HttpMethod } from './http-commands-api';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { IHsFetchError } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { WebRoUrlEvent } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoUrlEvent';
import { IDeveloperUtils } from '../views/lib/DeveloperUtils';
import { describe, beforeEach, it, expect, beforeAll } from 'vitest';
import { IAsyncManager } from './AbstractAsyncHandler';
import { prepareUITestEnv } from '../lib/test-utils';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { SystemMessageManager } from '@hs-src/hosanna-bridge-lib/SystemMessageManager';
import jest from 'jest-mock';

describe('HttpCommands', () => {
  let httpCommands: HttpCommands;
  let developerUtilsMock: IDeveloperUtils;
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore
  let hsFetchMock: { fetch: vi.Mock };
  let mockManager: IAsyncManager;
  let mockSystemService: ISystemService;
  let mockTimerService: TimerService;
  let mockSystemMessageManager: SystemMessageManager;


  beforeAll(() => {
    developerUtilsMock = {
      getFlag: vi.fn(),
      loadFlags: vi.fn(),
      getMockResponse: vi.fn(),
      getMockResponseForHttpRequest: vi.fn(),
      notifyConfigurationChange: vi.fn()
    };

    mockSystemService = {
      _tick: jest.fn(),
    } as unknown as ISystemService;

    mockTimerService = {
      _tick: jest.fn(),
      registerTickable: jest.fn(),
      unregisterTickable: jest.fn(),
    } as unknown as TimerService;

    mockSystemMessageManager = {
      addMessage: vi.fn(),
    } as unknown as SystemMessageManager;

    const ioc = {
      systemService: mockSystemService,
      timerService: mockTimerService,
      developerUtils: developerUtilsMock,
      systemMessageManager: mockSystemMessageManager,
      hsFetch: { fetch: vi.fn() },
    };

    prepareUITestEnv({
      __hs_container: ioc,
    });
  });


  beforeEach(() => {
    developerUtilsMock.getMockResponseForHttpRequest = vi.fn().mockReturnValue(undefined);
    developerUtilsMock.getFlag = vi.fn();
    vi.mocked(mockSystemMessageManager.addMessage).mockClear();
    hsFetchMock = {
      fetch: vi.fn(),
    };
    mockManager = {
      completeCommandWithEvent: vi.fn(),
      cancelCommand: vi.fn(),
      taskNode: {} as any,
      taskId: 'test-task-1'
    };
    httpCommands = new HttpCommands(mockManager, {});
    httpCommands.hsFetch = hsFetchMock as any;
    httpCommands['complete'] = vi.fn();
    vi.spyOn(httpCommands as any, 'execute').mockImplementation(() => { });
    // Spy on hs_resolveAsyncFunctionPointer after addWebGlobals() has run
    // This ensures we can mock it even though addWebGlobals() overwrote our initial mock
    vi.spyOn(global, 'hs_resolveAsyncFunctionPointer').mockImplementation(<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>) => {
      return (typeof ptr === 'function' ? ptr : () => { }) as T;
    });
    vi.spyOn(console, 'error').mockImplementation(() => { });
  });

  describe('execute', () => {
    it('should complete DownloadFile commands when the file download succeeds', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands['complete'] = vi.fn();
      vi.spyOn(httpCommands as any, 'executeDownloadFile').mockResolvedValue({
        url: 'https://example.com/image.jpg',
        path: 'tmp:/hs-image-cache/scope/image.jpg',
        success: true,
        status: 200,
      });

      const command: IAsyncCommand<HttpDownloadFileArgs> = {
        id: 'download-1',
        args: {
          url: 'https://example.com/image.jpg',
          path: 'tmp:/hs-image-cache/scope/image.jpg',
        },
        scope: '',
        handler: '',
      };

      await httpCommands.downloadFile(command);

      expect(httpCommands['complete']).toHaveBeenCalledWith({
        id: 'download-1',
        data: {
          url: 'https://example.com/image.jpg',
          path: 'tmp:/hs-image-cache/scope/image.jpg',
          success: true,
          status: 200,
        },
        state: AsyncCommandState.Completed,
      });
    });

    it('should fail DownloadFile commands when the file download fails', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands['complete'] = vi.fn();
      vi.spyOn(httpCommands as any, 'executeDownloadFile').mockResolvedValue({
        url: 'https://example.com/image.jpg',
        path: 'tmp:/hs-image-cache/scope/image.jpg',
        success: false,
        error: 'nope',
      });

      const command: IAsyncCommand<HttpDownloadFileArgs> = {
        id: 'download-1',
        args: {
          url: 'https://example.com/image.jpg',
          path: 'tmp:/hs-image-cache/scope/image.jpg',
        },
        scope: '',
        handler: '',
      };

      await httpCommands.downloadFile(command);

      expect(httpCommands['complete']).toHaveBeenCalledWith({
        id: 'download-1',
        data: {
          url: 'https://example.com/image.jpg',
          path: 'tmp:/hs-image-cache/scope/image.jpg',
          success: false,
          error: 'nope',
        },
        state: AsyncCommandState.Failed,
      });
    });

    it('retains a file transfer until its URL event is handled', () => {
      const transfer = {
        GetIdentity: vi.fn().mockReturnValue(42),
        SetCertificatesFile: vi.fn(),
        SetUrl: vi.fn(),
        SetMessagePort: vi.fn(),
        AddHeader: vi.fn(),
        AsyncGetToFile: vi.fn().mockReturnValue(true),
      };
      const event = {
        GetResponseCode: vi.fn().mockReturnValue(200),
        GetFailureReason: vi.fn(),
      };
      const port = {
        GetMessage: vi.fn().mockReturnValue(event),
      };
      const fileSystem = {
        CreateDirectory: vi.fn(),
        Exists: vi.fn().mockReturnValue(false),
        Delete: vi.fn(),
        Rename: vi.fn().mockReturnValue(true),
      };

      vi.spyOn(httpCommands, 'createUrlTransfer').mockReturnValue(transfer as any);
      vi.spyOn(httpCommands, 'createMessagePort').mockReturnValue(port as any);
      vi.spyOn(httpCommands, 'createFileSystem').mockReturnValue(fileSystem as any);

      let result: any;
      httpCommands['executeDownloadFile']({
        url: 'https://example.com/config.json',
        path: 'tmp:/config/app.config.json',
      }).then((value) => {
        result = value;
      });

      expect(httpCommands['activeFileDownloads']['42']?.request).toBe(transfer);

      const portPromise = vi.mocked(mockTimerService.registerTickable).mock.calls[0][0];
      portPromise._tick();

      expect(result).toEqual({
        url: 'https://example.com/config.json',
        path: 'tmp:/config/app.config.json',
        success: true,
        status: 200,
      });
      expect(Object.keys(httpCommands['activeFileDownloads'])).toHaveLength(0);
    });

    it('should return mock response if active', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      httpCommands['complete'] = vi.fn();
      const mockReturnSpy = vi.spyOn(httpCommands as any, 'returnMockResponseIfActive');

      console.debug('wut');
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.GET
          }
        },
        scope: '',
        handler: ''
      };
      const mockResponse: IHsFetchResponse = {
        ok: true, json: { data: 'test' },
        status: 0,
        statusText: '',
        headers: {},
        ipAddress: ''
      };
      developerUtilsMock.getMockResponseForHttpRequest = vi.fn().mockReturnValue(mockResponse);

      await httpCommands['execute'](command, HttpMethod.GET);

      expect(mockReturnSpy).toHaveBeenCalled();
      expect(developerUtilsMock.getMockResponseForHttpRequest).toHaveBeenCalledWith(HttpMethod.GET, '/test-url');
      expect(httpCommands['complete']).toHaveBeenCalledWith({
        id: '1',
        data: mockResponse,
        state: AsyncCommandState.Completed
      });
      expect(hsFetchMock.fetch).not.toHaveBeenCalled();
    });

    it('can suppress the on-screen mock diagnostic without disabling the mock response', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      httpCommands.developerUtils = developerUtilsMock;
      httpCommands['complete'] = vi.fn();
      developerUtilsMock.getMockResponseForHttpRequest = vi.fn().mockReturnValue({
        ok: true,
        json: { data: 'test' },
        status: 200,
        statusText: 'OK',
        headers: {},
        ipAddress: '',
      });
      developerUtilsMock.getFlag = vi.fn().mockReturnValue(false);

      await httpCommands['execute']({
        id: '1',
        args: { url: '/test-url', options: { method: HttpMethod.GET } },
        scope: '',
        handler: '',
      }, HttpMethod.GET);

      expect(httpCommands['complete']).toHaveBeenCalled();
      expect(mockSystemMessageManager.addMessage).not.toHaveBeenCalled();
    });

    it('should fetch and complete with response if no mock response is active', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      httpCommands['complete'] = vi.fn();
      const mockReturnSpy = vi.spyOn(httpCommands as any, 'returnMockResponseIfActive');

      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.GET
          }
        },
        scope: '',
        handler: ''
      };
      const fetchResponse: IHsFetchResponse = {
        ok: true, json: { data: 'test' },
        status: 0,
        statusText: '',
        headers: {},
        ipAddress: ''
      };
      hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

      await httpCommands['execute'](command, HttpMethod.GET);

      expect(mockReturnSpy).toHaveBeenCalled();
      expect(hsFetchMock.fetch).toHaveBeenCalledWith('/test-url', {
        url: '/test-url',
        options: {
          method: HttpMethod.GET
        },
        method: HttpMethod.GET
      });
      expect(httpCommands['complete']).toHaveBeenCalledWith({
        id: '1',
        data: fetchResponse,
        state: AsyncCommandState.Completed
      });
    });

    it('should complete with error if fetch fails', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      httpCommands['complete'] = vi.fn();

      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: ''
          }
        },
        scope: '',
        handler: ''
      };
      const fetchError = new Error('Fetch failed');
      hsFetchMock.fetch = vi.fn().mockRejectedValue(fetchError);

      await httpCommands['execute'](command, HttpMethod.GET);

      expect(hsFetchMock.fetch).toHaveBeenCalledWith('/test-url', {
        url: '/test-url',
        options: {
          method: ''
        },
        method: HttpMethod.GET
      });
      expect(httpCommands['complete']).toHaveBeenCalledWith({
        id: '1',
        data: fetchError,
        state: AsyncCommandState.Failed
      });
    });

    it.each([
      [401, '{"code":"invalid_api_token"}'],
      [403, '{"code":"invalid_refresh_token"}'],
      [500, '{"code":"server_error"}'],
      [400, 'not JSON'],
      [422, ''],
      [401, undefined],
    ])('sends a plain serializable HTTP %s rejection without its native event', async (status, body) => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      const error: IHsFetchError = new Error(`Request failed with status ${status}`);
      error.responseCode = status;
      error.event = new WebRoUrlEvent(1, body ?? '', status, 'Fixture failure', {});
      if (body !== undefined) error.body = body;
      hsFetchMock.fetch.mockRejectedValue(error);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      expect(complete).toHaveBeenCalledTimes(1);
      const result = complete.mock.calls[0][0];
      expect(result.id).toBe('error');
      expect(result.state).toBe(AsyncCommandState.Failed);
      expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
      expect(result.data).toEqual({ name: error.name, message: error.message, responseCode: status, stack: error.stack, ...(body === undefined ? {} : { body }) });
      expect(result.data).not.toHaveProperty('event');
      expect(JSON.parse(JSON.stringify(result.data))).toEqual(result.data);
      expect(error.event.GetString()).toBe(body ?? '');
      if (body === undefined) expect(result.data).not.toHaveProperty('body');
    });

    it.each([401, 403, 500])('retains plain response headers on HTTP %s errors across the task boundary', async status => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      const error: IHsFetchError = new Error('Request failed');
      error.responseCode = status;
      const event = new WebRoUrlEvent(1, '', status, 'Fixture failure', {});
      // Roku exposes non-2xx headers through GetResponseHeadersArray.
      vi.spyOn(event, 'GetResponseHeadersArray').mockReturnValue([
        { 'X-Request-ID': 'backend-request' },
        { 'Content-Type': 'application/json' },
      ]);
      error.event = event;
      hsFetchMock.fetch.mockRejectedValue(error);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      const result = complete.mock.calls[0][0];
      expect(result.state).toBe(AsyncCommandState.Failed);
      expect(result.data.headers).toEqual({ 'X-Request-ID': 'backend-request', 'Content-Type': 'application/json' });
      expect(result.data).not.toHaveProperty('event');
      expect(JSON.parse(JSON.stringify(result.data))).toEqual(result.data);
    });

    it('preserves the HTTP rejection when native response headers are unavailable', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      const error: IHsFetchError = new Error('Forbidden');
      error.responseCode = 403;
      const event = new WebRoUrlEvent(1, '', 403, 'Forbidden', {});
      vi.spyOn(event, 'GetResponseHeadersArray').mockImplementation(() => { throw new Error('Headers unavailable'); });
      error.event = event;
      hsFetchMock.fetch.mockRejectedValue(error);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      expect(complete.mock.calls[0][0]).toEqual({
        id: 'error',
        state: AsyncCommandState.Failed,
        data: { name: error.name, message: error.message, responseCode: 403, stack: error.stack },
      });
    });

    it('omits an unavailable stack from the task-safe HTTP error', async () => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      const error: IHsFetchError = { name: 'Error', message: 'Forbidden', responseCode: 403, body: '' };
      hsFetchMock.fetch.mockRejectedValue(error);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      expect(complete.mock.calls[0][0].data).toEqual(error);
      expect(complete.mock.calls[0][0].data).not.toBe(error);
      expect(complete.mock.calls[0][0].data).not.toHaveProperty('stack');
    });

    it.each([-28, 0])('preserves transport error %s by identity', async responseCode => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      const error: IHsFetchError = new Error('Transport failure');
      error.responseCode = responseCode;
      error.event = new WebRoUrlEvent(1, '', responseCode, 'Transport failure', {});
      hsFetchMock.fetch.mockRejectedValue(error);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      expect(complete.mock.calls[0][0].data).toBe(error);
      expect(complete.mock.calls[0][0].state).toBe(AsyncCommandState.Failed);
    });

    it.each([undefined, 'cancelled', { message: 'not an HTTP error' }])('preserves a non-HTTP rejection unchanged: %s', async reason => {
      httpCommands = new HttpCommands(mockManager, {});
      httpCommands.hsFetch = hsFetchMock as any;
      const complete = vi.fn();
      httpCommands['complete'] = complete;
      hsFetchMock.fetch.mockRejectedValue(reason);

      await httpCommands['execute']({ id: 'error', scope: '', handler: '', args: { url: '/fixture', options: { method: 'GET' } } }, HttpMethod.GET);

      expect(complete.mock.calls[0][0].data).toBe(reason);
      expect(complete.mock.calls[0][0].state).toBe(AsyncCommandState.Failed);
    });

    describe('postProcessFunction', () => {
      it('should invoke postProcessFunction after successful HTTP response', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(fetchResponse);
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should invoke postProcessFunction after HTTP response with ok: false (404/500 errors)', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: false,
          json: { error: 'Not found' },
          status: 404,
          statusText: 'Not Found',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        // Real HTTP responses with ok: false should still invoke postProcessFunction
        // and be marked as Completed (only network failures are Failed)
        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(fetchResponse);
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should invoke postProcessFunction with mock response', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const contextData = { rowId: 'mock-row', source: 'mock' };
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn,
            contextData,
          },
          scope: '',
          handler: ''
        };

        const mockResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'mock' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        developerUtilsMock.getMockResponseForHttpRequest = vi.fn().mockReturnValue(mockResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        // Mock path uses a copy of the stored response with contextData (does not mutate stored mock)
        expect(postProcessFn).toHaveBeenCalledWith(expect.objectContaining({
          ok: true,
          json: { data: 'mock' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1',
          contextData,
        }));
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: expect.objectContaining({ ok: true, json: { data: 'mock' }, contextData }),
          state: AsyncCommandState.Completed
        });
        expect(hsFetchMock.fetch).not.toHaveBeenCalled();
      });

      it('should invoke postProcessFunction with response (contextData on response) when provided', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const contextData = { rowId: 'row1', source: 'eager' };
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: { method: HttpMethod.GET },
            postProcessFunction: postProcessFn,
            contextData,
          },
          scope: '',
          handler: '',
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1',
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(fetchResponse);
        expect(postProcessFn).toHaveBeenCalledTimes(1);
        expect(fetchResponse.contextData).toEqual(contextData);
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed,
        });
      });

      it('should not invoke postProcessFunction if not provided', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const command: IAsyncCommand<HttpArgs> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            }
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should handle postProcessFunction errors gracefully and still complete request', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn(() => {
          throw new Error('Post-processing failed: pin=1234');
        });
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(fetchResponse);
        expect(console.error).toHaveBeenCalledWith('[HTTP] Error in postProcessFunction:', 'Post-processing failed: pin=[REDACTED]');
        // Request should still complete successfully despite post-processing error
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should handle postProcessFunction resolution errors gracefully', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const invalidPointer = 'invalid-pointer';
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: invalidPointer
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);
        (global.hs_resolveAsyncFunctionPointer as any).mockImplementation(() => {
          throw new Error('Invalid function pointer');
        });

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(invalidPointer);
        expect(console.error).toHaveBeenCalledWith('[HTTP] Error in postProcessFunction:', 'Invalid function pointer');
        // Request should still complete successfully despite resolution error
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should not invoke postProcessFunction on failed HTTP requests', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const fetchError = new Error('Network error');
        hsFetchMock.fetch = vi.fn().mockRejectedValue(fetchError);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
        expect(postProcessFn).not.toHaveBeenCalled();
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchError,
          state: AsyncCommandState.Failed
        });
      });

      it('should invoke postProcessFunction on mock responses with ok: false (matching real HTTP behavior)', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn();
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const mockResponse: IHsFetchResponse = {
          ok: false,
          json: { error: 'Not found' },
          status: 404,
          statusText: 'Not Found',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        developerUtilsMock.getMockResponseForHttpRequest = vi.fn().mockReturnValue(mockResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        // Mock responses with ok: false should invoke postProcessFunction and be marked as Completed
        // (matching real HTTP behavior where all resolved responses are Completed)
        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(mockResponse);
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: mockResponse,
          state: AsyncCommandState.Completed
        });
      });

      it('should work with functions that have multiple parameters', async () => {
        httpCommands = new HttpCommands(mockManager, {});
        httpCommands.hsFetch = hsFetchMock as any;
        httpCommands['complete'] = vi.fn();

        const postProcessFn = vi.fn((response: IHsFetchResponse, extra: string, count: number) => {
          // Multi-parameter function
        });
        const command: IAsyncCommand<any> = {
          id: '1',
          args: {
            url: '/test-url',
            options: {
              method: HttpMethod.GET
            },
            postProcessFunction: postProcessFn
          },
          scope: '',
          handler: ''
        };

        const fetchResponse: IHsFetchResponse = {
          ok: true,
          json: { data: 'test' },
          status: 200,
          statusText: 'OK',
          headers: {},
          ipAddress: '127.0.0.1'
        };
        hsFetchMock.fetch = vi.fn().mockResolvedValue(fetchResponse);

        await httpCommands['execute'](command, HttpMethod.GET);

        expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(postProcessFn);
        expect(postProcessFn).toHaveBeenCalledWith(fetchResponse);
        expect(httpCommands['complete']).toHaveBeenCalledWith({
          id: '1',
          data: fetchResponse,
          state: AsyncCommandState.Completed
        });
      });
    });
  });

  describe('get', () => {
    it('should call execute with GET method', () => {
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.GET
          }
        },
        scope: '',
        handler: ''
      };
      const executeSpy = vi.spyOn(httpCommands as any, 'execute');

      httpCommands.get(command);

      expect(executeSpy).toHaveBeenCalledWith(command, HttpMethod.GET);
    });
  });

  describe('post', () => {
    it('should call execute with POST method', () => {
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.POST
          }
        },
        scope: '',
        handler: ''
      };
      const executeSpy = vi.spyOn(httpCommands as any, 'execute');

      httpCommands.post(command);

      expect(executeSpy).toHaveBeenCalledWith(command, HttpMethod.POST);
    });
  });

  describe('put', () => {
    it('should call execute with PUT method', () => {
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.PUT
          }
        },
        scope: '',
        handler: ''
      };

      const executeSpy = vi.spyOn(httpCommands as any, 'execute');

      httpCommands.put(command);

      expect(executeSpy).toHaveBeenCalledWith(command, HttpMethod.PUT);
    });
  });

  describe('delete', () => {
    it('should call execute with DELETE method', () => {
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.DELETE
          }
        },
        scope: '',
        handler: ''
      };
      const executeSpy = vi.spyOn(httpCommands as any, 'execute');

      httpCommands.delete(command);

      expect(executeSpy).toHaveBeenCalledWith(command, HttpMethod.DELETE);
    });
  });

  describe('head', () => {
    it('should call execute with HEAD method', () => {
      const command: IAsyncCommand<HttpArgs> = {
        id: '1',
        args: {
          url: '/test-url', options: {
            method: HttpMethod.GET
          }
        },
        scope: '',
        handler: ''
      };
      const executeSpy = vi.spyOn(httpCommands as any, 'execute');

      httpCommands.head(command);

      expect(executeSpy).toHaveBeenCalledWith(command, HttpMethod.HEAD);
    });
  });
});
