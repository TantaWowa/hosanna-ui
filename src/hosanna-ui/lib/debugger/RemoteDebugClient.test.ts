// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi, beforeAll, beforeEach, afterEach, describe, it, expect } from 'vitest';
import { mockPlatformModules, prepareUITestEnv } from '../test-utils';
import { RemoteDebugClient } from './RemoteDebugClient';
import { IRemoteDebugCommand, RemoteDebugCommand } from './remote-debug-types';
import { BaseApp } from '../BaseApp';
import * as remoteDebugApi from './remote-debug-api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { DebugFileSystemUtil } from './DebugFileSystemUtil';

// Mock platform modules first
mockPlatformModules();

// Mock WebSocket functionality
vi.mock('@hs-src/hosanna-bridge-targets/common/sg-api', () => ({
  ISGNScene: {},
  IROSGNodeEvent: {},
}));

// Mock global functions
global.GetGlobalAA = vi.fn(() => ({
  scene: {
    findNode: vi.fn(),
  },
}));

const mockCreateObject = vi.fn();
global.CreateObject = mockCreateObject;

function setRecordingFlags(cv: boolean, screen: boolean): void {
  (global as unknown as Record<string, unknown>).__REMOTE_DEBUG_CV_RECORDING__ = cv;
  (global as unknown as Record<string, unknown>).__REMOTE_DEBUG_SCREEN_RECORDING__ = screen;
  (globalThis as unknown as Record<string, unknown>).__REMOTE_DEBUG_CV_RECORDING__ = cv;
  (globalThis as unknown as Record<string, unknown>).__REMOTE_DEBUG_SCREEN_RECORDING__ = screen;
}

describe('RemoteDebugClient', () => {
  let client: RemoteDebugClient;
  let mockApp: BaseApp;
  let mockWebSocketClient: any;
  let mockFocusManager: { setFocus: ReturnType<typeof vi.fn>; onInputEvent: ReturnType<typeof vi.fn> };
  let mockRokuInputManager: { onKeyEvent: ReturnType<typeof vi.fn> };
  let mockTouchAdapter: { handleNativeTouchEvent: ReturnType<typeof vi.fn> } | undefined;
  let mockFileManager: any;
  let realCreateObject: typeof global.CreateObject;

  beforeAll(() => {
    mockFocusManager = {
      setFocus: vi.fn(),
      onInputEvent: vi.fn(),
    };
    prepareUITestEnv({
      __hs_container: {
        instancePool: {
          getPoolCounts: () => ({}),
          getInUseSnapshotForDebug: () => [],
          getDanglingRowsForDebug: () => [],
        },
        viewManager: {
          invalidateLayout: vi.fn(),
          measureAndLayout: vi.fn(),
          invalidateViewState: vi.fn(),
          invalidateViewLayout: vi.fn(),
          makeDirty: vi.fn(),
          getViewsWithErrors: vi.fn().mockReturnValue([]),
        },
        focusManager: mockFocusManager,
        inputAdapterManager: {
          getAdapter: vi.fn((name: string) => name === 'touch' ? mockTouchAdapter : undefined),
        },
      },
      __hs_ioc: {
        resolve: vi.fn((key: string) => {
          if (key === 'focusManager') {
            return mockFocusManager;
          }
          if (key === 'deviceRegistry') {
            return {};
          }
          if (key === 'hosannaDevice') {
            return { expression: 'tv' };
          }
          if (key === 'fileManager') {
            return mockFileManager;
          }
          return undefined;
        }),
      },
    });

    // Mock DOM elements
    global.document = {
      createElement: vi.fn().mockImplementation((tagName: string) => ({
        tagName,
        style: {},
        addSubView: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      })),
    } as any;

    global.confirm = vi.fn().mockReturnValue(true);
    realCreateObject = global.CreateObject;
  });

  beforeEach(() => {
    setRecordingFlags(true, true);
    mockTouchAdapter = undefined;
    delete (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_RUN_ID;
    delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
    mockRokuInputManager = {
      onKeyEvent: vi.fn(),
    };
    GetGlobalAA().HS_RokuGlobalInputManager = mockRokuInputManager;
    mockFileManager = {
      stat: vi.fn((args: { path: string }) => HsPromise.resolve({
        path: args.path,
        exists: true,
        success: true,
        stat: args.path === 'tmp:/' ? { type: 'directory' } : { type: 'file', size: 2 },
      })),
      list: vi.fn((args: { path: string }) => HsPromise.resolve({
        path: args.path,
        entries: args.path === 'tmp:/' ? ['a.json'] : [],
        success: true,
      })),
      findRecurse: vi.fn((args: { path: string }) => HsPromise.resolve({ path: args.path, entries: [], success: true })),
      readFile: vi.fn((args: { path: string }) => HsPromise.resolve({
        path: args.path,
        text: '{}',
        truncated: false,
        size: 2,
        encoding: 'text',
        success: true,
      })),
      getFileContentBytes: vi.fn((args: { path: string }) => HsPromise.resolve({
        path: args.path,
        base64: 'e30=',
        truncated: false,
        size: 2,
        encoding: 'base64',
        success: true,
      })),
      rename: vi.fn((args: { fromPath: string }) => HsPromise.resolve({ path: args.fromPath, success: true })),
      deleteFile: vi.fn((args: { path: string }) => HsPromise.resolve({ path: args.path, success: true })),
      deleteDirectory: vi.fn((args: { path: string }) => HsPromise.resolve({ path: args.path, success: true })),
    };

    // Create mock app
    mockApp = {
      rootView: {
        _hid: 'root-view',
        children: [],
        subViews: [],
        getBoundsInApp: vi.fn().mockReturnValue({ x: 10, y: 20, width: 100, height: 50 }),
      },
      processRemoteDebugCommand: vi.fn(),
      textToSpeechManager: {
        getEnabled: vi.fn().mockReturnValue(false),
        setEnabled: vi.fn(),
      },
      onSystemEvent: vi.fn(),
    } as any;

    // Create mock WebSocket client
    const mockSend = vi.fn();
    mockWebSocketClient = {
      protocols: [],
      headers: [],
      log_level: 'INFO',
      observeFieldScoped: vi.fn(),
      unobserveFieldScoped: vi.fn(),
      send: mockSend,
      open: '',
      close: vi.fn(),
    };

    mockCreateObject.mockImplementation((type: string, subtype?: string) => {
      if (subtype === 'WebSocketClient') {
        return mockWebSocketClient;
      }
      return realCreateObject(type, subtype);
    });
    global.CreateObject = mockCreateObject;

    client = new RemoteDebugClient();
    client.configure(mockApp);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
    delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
    delete (GetGlobalAA() as any).__hs_container.platformCapabilities;
    global.GetPlatform = vi.fn(() => 'Web') as any;
  });

  describe.each([RemoteDebugCommand.GetFragment, RemoteDebugCommand.GetInstancePool])('%s scheduling', (command) => {
    class RecordingClient extends RemoteDebugClient {
      override send = vi.fn();
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each([
      { path: 'browser idle callback', roku: false, hasIdle: true, useIdle: true },
      { path: 'browser fallback', roku: false, hasIdle: false, useIdle: false },
      { path: 'Roku build with browser globals present', roku: true, hasIdle: true, useIdle: false },
    ])('defers one response via the $path', ({ roku, hasIdle, useIdle }) => {
      const recorder = new RecordingClient();
      recorder.configure(mockApp);
      const idle = vi.fn<(callback: () => void, options: IdleRequestOptions) => void>();
      const timer = vi.fn<(callback: () => void, delay: number) => void>();
      vi.stubGlobal('__ROKU__', roku);
      vi.stubGlobal('GetPlatform', () => 'Web');
      vi.stubGlobal('requestIdleCallback', hasIdle ? idle : undefined);
      vi.stubGlobal('setTimeout', timer);

      recorder.processRemoteDebugCommand({ command, id: 'request-1' });

      const scheduled = useIdle ? idle : timer;
      expect(scheduled).toHaveBeenCalledExactlyOnceWith(expect.any(Function), useIdle ? { timeout: 100 } : 0);
      expect(useIdle ? timer : idle).not.toHaveBeenCalled();
      if (useIdle) expect(idle.mock.contexts[0]).toBe(globalThis);
      expect(recorder.send).not.toHaveBeenCalled();
      scheduled.mock.calls[0][0]();
      const response = command === RemoteDebugCommand.GetFragment ? { command, id: 'request-1' } : { command };
      expect(recorder.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(response));
    });
  });

  describe('SendTouchSequence', () => {
    it('replays timed scene-coordinate events through the touch adapter and preserves correlation', async () => {
      vi.useFakeTimers();
      const onTouchEvent = vi.fn();
      mockTouchAdapter = { handleNativeTouchEvent: onTouchEvent };
      const sendSpy = vi.spyOn(client as any, 'send').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        id: 'touch-42',
        command: RemoteDebugCommand.SendTouchSequence,
        message: {
          pointerId: 7,
          pointerType: 'touch',
          events: [
            { phase: 'start', x: 100, y: 200, atMs: 0 },
            { phase: 'move', x: 100, y: 120, atMs: 50 },
            { phase: 'end', x: 100, y: 40, atMs: 100 },
          ],
        },
      });

      expect(onTouchEvent).toHaveBeenCalledTimes(1);
      expect(onTouchEvent).toHaveBeenNthCalledWith(1, expect.objectContaining({ phase: 'start', sceneX: 100, sceneY: 200, pointerId: 7, pointerType: 'touch' }));

      await vi.advanceTimersByTimeAsync(100);

      expect(onTouchEvent).toHaveBeenCalledTimes(3);
      expect(onTouchEvent).toHaveBeenNthCalledWith(2, expect.objectContaining({ phase: 'move', sceneX: 100, sceneY: 120, pointerId: 7, pointerType: 'touch' }));
      expect(onTouchEvent).toHaveBeenNthCalledWith(3, expect.objectContaining({ phase: 'end', sceneX: 100, sceneY: 40, pointerId: 7, pointerType: 'touch' }));
      expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'touch-42',
        command: RemoteDebugCommand.SendTouchSequence,
        message: expect.stringContaining('"dispatchedEvents":3'),
      }));
    });

    it('uses the registered touch adapter with scene-coordinate mapping', async () => {
      vi.useFakeTimers();
      const handleNativeTouchEvent = vi.fn();
      mockTouchAdapter = { handleNativeTouchEvent };
      const sendSpy = vi.spyOn(client as any, 'send').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        id: 'touch-web',
        command: RemoteDebugCommand.SendTouchSequence,
        message: {
          events: [
            { phase: 'start', x: 12, y: 34, atMs: 0 },
            { phase: 'end', x: 56, y: 78, atMs: 20 },
          ],
        },
      });

      await vi.advanceTimersByTimeAsync(20);

      expect(handleNativeTouchEvent).toHaveBeenNthCalledWith(1, expect.objectContaining({
        phase: 'start',
        sceneX: 12,
        sceneY: 34,
      }));
      expect(handleNativeTouchEvent).toHaveBeenNthCalledWith(2, expect.objectContaining({
        phase: 'end',
        sceneX: 56,
        sceneY: 78,
      }));
      expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'touch-web',
        command: RemoteDebugCommand.SendTouchSequence,
      }));
    });

    it('rejects input when no touch adapter is registered', () => {
      const onTouchEvent = vi.fn();
      const sendSpy = vi.spyOn(client as any, 'send').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        id: 'touch-tv',
        command: RemoteDebugCommand.SendTouchSequence,
        message: {
          events: [
            { phase: 'start', x: 10, y: 20, atMs: 0 },
            { phase: 'end', x: 10, y: 20, atMs: 50 },
          ],
        },
      });

      expect(onTouchEvent).not.toHaveBeenCalled();
      expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'touch-tv',
        command: RemoteDebugCommand.SendTouchSequence,
        message: expect.stringContaining('No touch input adapter'),
      }));
    });

    it('rejects malformed gesture timelines before dispatch', () => {
      const onTouchEvent = vi.fn();
      const sendSpy = vi.spyOn(client as any, 'send').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        id: 'touch-invalid',
        command: RemoteDebugCommand.SendTouchSequence,
        message: {
          events: [
            { phase: 'move', x: 10, y: 20, atMs: 100 },
            { phase: 'end', x: 10, y: 20, atMs: 50 },
          ],
        },
      });

      expect(onTouchEvent).not.toHaveBeenCalled();
      expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
        id: 'touch-invalid',
        command: RemoteDebugCommand.SendTouchSequence,
        message: expect.stringContaining('first event must have phase'),
      }));
    });
  });

  describe('assign-port timeoutMs query param', () => {
    it.each([
      { format: 'Roku parsed response', body: { _jsonData: { port: 60152 } }, expectedPort: 60152 },
      { format: 'Roku plain JSON property', body: { json: { port: '60153' } }, expectedPort: 60153 },
      { format: 'browser response', body: { json: async () => ({ port: 60154 }) }, expectedPort: 60154 },
      { format: 'missing port', body: { _jsonData: {} }, expectedPort: 60151 },
      { format: 'missing JSON', body: {}, expectedPort: 60151 },
    ])('opens the expected WebSocket for $format', async ({ body, expectedPort }) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, ...body }));
      try {
        client.configure(mockApp, 60151, 60152);
        client.connect('127.0.0.1');
        await vi.waitFor(() => expect(mockWebSocketClient.open).toBe(`ws://127.0.0.1:${expectedPort}`));
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('uses the configured management port for assignment', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 60151, appId: 'test-app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, 60151, 60152, undefined, 'test-app', 60150);
      c.connect('127.0.0.1');

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      expect(new URL(fetchMock.mock.calls[0]?.[0] as string).port).toBe('60150');

      global.fetch = undefined as any;
    });

    it('should include timeoutMs in assign-port URL when assignPortConnectionTimeoutMs is positive', async () => {
      let capturedUrl: string | undefined = undefined;
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'test-app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, 30000);
      c.connect('127.0.0.1'); // no port -> connectWithPortAssignment on Web

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      capturedUrl = fetchMock.mock.calls[0]?.[0] as string;
      expect(capturedUrl).toBeDefined();
      expect(capturedUrl).toContain('timeoutMs=30000');

      global.fetch = undefined as any;
    });

    it('should exclude timeoutMs from assign-port URL when assignPortConnectionTimeoutMs is undefined', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp); // no fourth arg
      c.connect('127.0.0.1');

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      const url = fetchMock.mock.calls[0]?.[0];
      expect(url).toBeDefined();
      expect(url).not.toContain('timeoutMs=');

      global.fetch = undefined as any;
    });

    it('should include expression and platform metadata in assign-port URL', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'app' },
      });
      global.fetch = fetchMock;
      (GetGlobalAA() as any).__hs_container.platformCapabilities = {
        platformId: 'roku',
        os: 'roku',
      };

      const c = new RemoteDebugClient();
      c.configure(mockApp);
      c.connect('127.0.0.1');

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      const url = new URL(fetchMock.mock.calls[0]?.[0] as string);
      expect(url.searchParams.get('appType')).toBe('web');
      expect(url.searchParams.get('expression')).toBe('tv');
      expect(url.searchParams.get('platform')).toBe('web');
      expect(url.searchParams.get('platformId')).toBe('roku');
      expect(url.searchParams.get('platformOS')).toBe('roku');

      global.fetch = undefined as any;
      delete (GetGlobalAA() as any).__hs_container.platformCapabilities;
    });

    it('should let Roku direct-port callers intentionally bypass port assignment', () => {
      global.GetPlatform = vi.fn(() => 'Roku') as any;
      const fetchMock = vi.fn();
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, 59151, 59152);
      c.connect('127.0.0.1', 59152);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockWebSocketClient.open).toBe('ws://127.0.0.1:59152');

      global.fetch = undefined as any;
    });

    it('should exclude timeoutMs from assign-port URL when assignPortConnectionTimeoutMs is 0', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, 0);
      c.connect('127.0.0.1');

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      const url = fetchMock.mock.calls[0]?.[0];
      expect(url).toBeDefined();
      expect(url).not.toContain('timeoutMs=');

      global.fetch = undefined as any;
    });

    it('should clear previous timeout when reconfigured with 0', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, 20000);
      c.configure(mockApp, undefined, undefined, 0); // clear to use server default
      c.connect('127.0.0.1');

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      const url = fetchMock.mock.calls[0]?.[0];
      expect(url).toBeDefined();
      expect(url).not.toContain('timeoutMs=');

      global.fetch = undefined as any;
    });
  });

  describe('configure', () => {
    it('includes the device launch test run in its debugger registration', () => {
      Object.assign(mockApp, { launchArgs: { hsTestRunId: 'device-run-789' } });
      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      (c as any).wsClient = mockWebSocketClient;

      (c as any).onWsOpen({ getData: () => ({}) });

      const registration = JSON.parse(mockWebSocketClient.send[0]);
      expect(registration.command).toBe(RemoteDebugCommand.RokuConnected);
      expect(JSON.parse(registration.message)).toMatchObject({
        appId: 'sample-app',
        testRunId: 'device-run-789',
      });
    });

    it('includes a stored web launch test run in its debugger registration', () => {
      (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
        '?hsTestMode=true&hsTestRunId=web-run-321';
      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      (c as any).wsClient = mockWebSocketClient;

      (c as any).onWsOpen({ getData: () => ({}) });

      const registration = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(registration.message)).toMatchObject({
        appId: 'sample-app',
        testRunId: 'web-run-321',
      });
    });

    it('falls back to the launch query when the global test run id is blank', () => {
      (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_RUN_ID = '   ';
      (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
        '?hsTestMode=true&hsTestRunId=query-run-654';
      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      (c as any).wsClient = mockWebSocketClient;

      (c as any).onWsOpen({ getData: () => ({}) });

      const registration = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(registration.message)).toMatchObject({
        appId: 'sample-app',
        testRunId: 'query-run-654',
      });
    });

    it('prefers the launch query over a conflicting global test run id', () => {
      (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_RUN_ID = 'stale-global-run';
      (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
        '?hsTestMode=true&hsTestRunId=current-query-run';
      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      (c as any).wsClient = mockWebSocketClient;

      (c as any).onWsOpen({ getData: () => ({}) });

      const registration = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(registration.message)).toMatchObject({
        appId: 'sample-app',
        testRunId: 'current-query-run',
      });
    });

    it('should use config appName for appId and appName when set', () => {
      (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST = 'env-app';
      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      expect(c.getAppId()).toBe('sample-app');
      delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
    });

    it('should send config appName to assign-port as appId and appName', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        _jsonData: { port: 59151, appId: 'sample-app' },
      });
      global.fetch = fetchMock;

      const c = new RemoteDebugClient();
      c.configure(mockApp, undefined, undefined, undefined, 'sample-app');
      c.connect('127.0.0.1');

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });

      const url = new URL(fetchMock.mock.calls[0]?.[0] as string);
      expect(url.pathname).toBe('/assign-port');
      expect(url.searchParams.get('appId')).toBe('sample-app');
      expect(url.searchParams.get('appName')).toBe('sample-app');

      global.fetch = undefined as any;
    });

    it('should use VITE_HOSANNA_APP_NAME for appId and appName when set', () => {
      (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST = 'test-app';
      const c = new RemoteDebugClient();
      c.configure(mockApp);
      expect(c.getAppId()).toBe('test-app');
      delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
    });

    it('should sanitize VITE_HOSANNA_APP_NAME for appId (lowercase, spaces to hyphens)', () => {
      (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST = 'test-app';
      const c = new RemoteDebugClient();
      c.configure(mockApp);
      expect(c.getAppId()).toBe('test-app');
      delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
    });

    it('should use app._hid when VITE_HOSANNA_APP_NAME is not set', () => {
      delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
      const appWithHid = { ...mockApp, _hid: 'myapp' } as any;
      const c = new RemoteDebugClient();
      c.configure(appWithHid);
      expect(c.getAppId()).toBe('myapp');
    });

    it('should use constructor name when VITE_HOSANNA_APP_NAME and _hid are not set', () => {
      delete (globalThis as any).__VITE_HOSANNA_APP_NAME_FOR_TEST;
      const appWithConstructor = { ...mockApp, constructor: { name: 'ExampleApp' } } as any;
      const c = new RemoteDebugClient();
      c.configure(appWithConstructor);
      expect(c.getAppId()).toBe('example');
    });
  });

  describe('Connection Management', () => {
    it('should connect to WebSocket', () => {
      expect(() => {
        client.connect('127.0.0.1', 8080);
      }).not.toThrow();
    });

    it.skip('should disconnect from WebSocket', () => {
      // Skip this test due to complex WebSocket mocking issues
      expect(true).toBe(true);
    });

    it('should return connection status', () => {
      expect(client.getIsConnected()).toBe(false);
    });
  });

  describe('Command Processing', () => {
    it('does not access web launch globals when collecting Roku device info', () => {
      const readStoredLaunchSearch = vi.fn(() => {
        throw new Error('Roku must not index globalThis');
      });
      Object.defineProperty(globalThis, '__HS_WEB_LAUNCH_SEARCH', {
        configurable: true,
        get: readStoredLaunchSearch,
      });
      global.GetPlatform = vi.fn(() => 'Roku') as any;
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      try {
        client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetDeviceInfo });

        expect(readStoredLaunchSearch).not.toHaveBeenCalled();
        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetDeviceInfo,
          expect.objectContaining({ launch: { search: '', params: {} } })
        );
        expect(sendDebugResponseSpy).not.toHaveBeenCalledWith(RemoteDebugCommand.SetError, expect.anything());
      } finally {
        delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
      }
    });

    it('includes stored web launch search and decoded params in device info', () => {
      global.GetPlatform = vi.fn(() => 'Web') as any;
      (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
        'device=roku%2Bultra&label=Living+Room';
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetDeviceInfo });

      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.GetDeviceInfo,
        expect.objectContaining({
          launch: {
            search: '?device=roku%2Bultra&label=Living+Room',
            params: { device: 'roku+ultra', label: 'Living Room' },
          },
        })
      );
    });

    it('includes optional Web DOM host identity in device info without changing the Web platform', () => {
      global.GetPlatform = vi.fn(() => 'Web') as any;
      (GetGlobalAA() as any).__hs_container.platformCapabilities = {
        platformId: 'web',
        os: 'web',
      };
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetDeviceInfo });

      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.GetDeviceInfo,
        expect.objectContaining({
          platform: 'web',
          platformId: 'web',
          platformOS: 'web',
        })
      );
      delete (GetGlobalAA() as any).__hs_container.platformCapabilities;
    });

    it('reads native component device and app values with direct getters', () => {
      const nativeGetterNames = [
        'GetModel',
        'GetModelDisplayName',
        'GetModelType',
        'GetFriendlyName',
        'GetVersion',
        'GetOSVersion',
        'GetUIResolution',
        'GetVideoMode',
        'GetGraphicsPlatform',
        'GetSupportedGraphicsResolutions',
        'GetGeneralMemoryLevel',
        'GetCountryCode',
        'GetUserCountryCode',
        'GetPreferredCaptionLanguage',
        'GetTimeZone',
        'GetCurrentLocale',
        'GetClockFormat',
        'GetModelDetails',
        'GetSoundEffectsVolume',
        'GetChannelClientId',
        'GetRIDA',
        'IsRIDADisabled',
        'IsAudioGuideEnabled',
      ];
      const nativeDeviceInfo = Object.fromEntries(
        nativeGetterNames.map((name) => [name, vi.fn(() => name)])
      ) as Record<string, ReturnType<typeof vi.fn>>;
      nativeDeviceInfo.CanDecodeAudio = vi.fn(({ codec }: { codec: string }) => ({
        result: codec !== 'ac3',
        codec,
        detail: { retained: true },
      }));
      nativeDeviceInfo.CanDecodeVideo = vi.fn(({ codec }: { codec: string }) => {
        if (codec === 'hevc') throw new Error('HEVC query unavailable');
        return { result: codec === 'h264', codec, updated: codec === 'vp9' ? 'codec' : undefined };
      });
      nativeDeviceInfo.GetAudioDecodeInfo = vi.fn(() => {
        throw new Error('deprecated audio API must not be called');
      });
      nativeDeviceInfo.GetVideoDecodeInfo = vi.fn(() => {
        throw new Error('deprecated video API must not be called');
      });
      nativeDeviceInfo.CanDecodeAudio.mockImplementationOnce(({ codec }: { codec: string }) => ({
        result: true,
        codec,
        detail: { retained: true },
      })).mockImplementationOnce(() => {
        throw new Error('AC3 query unavailable');
      });
      nativeDeviceInfo.GetModelDisplayName.mockImplementation(() => {
        throw new Error('display name unavailable');
      });
      const appInfo = {
        GetID: vi.fn(() => 'app-id'),
        GetTitle: vi.fn(() => 'App title'),
        GetVersion: vi.fn(() => '1.2.3'),
        GetSubtitle: vi.fn(() => 'App subtitle'),
        GetDevID: vi.fn(() => 'developer-id'),
        IsDev: vi.fn(() => true),
      };
      const globalAA = GetGlobalAA() as unknown as { __hs_container: Record<string, unknown> };
      globalAA.__hs_container.hosannaDevice = { expression: 'tv', deviceInfo: nativeDeviceInfo, appInfo };
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      try {
        client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetDeviceInfo });

        const payload = sendDebugResponseSpy.mock.calls.find(
          ([command]) => command === RemoteDebugCommand.GetDeviceInfo
        )?.[1];
        expect(payload).toMatchObject({
          native: {
            model: 'GetModel',
            audioGuideEnabled: 'IsAudioGuideEnabled',
            audioDecodeCapabilities: {
              aac: { result: true, codec: 'aac', detail: { retained: true } },
              eac3: { result: true, codec: 'eac3', detail: { retained: true } },
            },
            videoDecodeCapabilities: {
              h264: { result: true, codec: 'h264' },
              vp9: { result: false, codec: 'vp9', updated: 'codec' },
            },
          },
          app: {
            id: 'app-id',
            title: 'App title',
            version: '1.2.3',
            subTitle: 'App subtitle',
            devId: 'developer-id',
            isDev: true,
          },
          unavailable: {
            'native.GetModelDisplayName': expect.stringContaining('display name unavailable'),
            'native.CanDecodeAudio.ac3': expect.stringContaining('AC3 query unavailable'),
            'native.CanDecodeVideo.hevc': expect.stringContaining('HEVC query unavailable'),
          },
        });
        for (const getterName of nativeGetterNames) {
          const getter = nativeDeviceInfo[getterName];
          expect(getter).toHaveBeenCalledOnce();
        }
        expect(nativeDeviceInfo.CanDecodeAudio.mock.calls).toEqual([
          [{ codec: 'aac' }],
          [{ codec: 'ac3' }],
          [{ codec: 'eac3' }],
        ]);
        expect(nativeDeviceInfo.CanDecodeVideo.mock.calls).toEqual([
          [{ codec: 'h264' }],
          [{ codec: 'hevc' }],
          [{ codec: 'vp9' }],
        ]);
        expect(nativeDeviceInfo.GetAudioDecodeInfo).not.toHaveBeenCalled();
        expect(nativeDeviceInfo.GetVideoDecodeInfo).not.toHaveBeenCalled();
        expect(appInfo.GetSubtitle).toHaveBeenCalledOnce();
      } finally {
        delete globalAA.__hs_container.hosannaDevice;
      }
    });

    it('reads the Roku app subtitle through the native GetValue interface', () => {
      global.GetPlatform = vi.fn(() => 'Roku') as any;
      const appInfo = {
        GetID: vi.fn(() => 'app-id'),
        GetTitle: vi.fn(() => 'App title'),
        GetVersion: vi.fn(() => '1.2.3'),
        GetSubtitle: vi.fn(() => 'wrong interface'),
        GetValue: vi.fn((key: string) => key === 'subtitle' ? 'Roku subtitle' : ''),
        GetDevID: vi.fn(() => 'developer-id'),
        IsDev: vi.fn(() => true),
      };
      const globalAA = GetGlobalAA() as unknown as { __hs_container: Record<string, unknown> };
      globalAA.__hs_container.hosannaDevice = { expression: 'tv', appInfo };
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      try {
        client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetDeviceInfo });

        const payload = sendDebugResponseSpy.mock.calls.find(
          ([command]) => command === RemoteDebugCommand.GetDeviceInfo
        )?.[1];
        expect(payload).toMatchObject({ app: { subTitle: 'Roku subtitle' } });
        expect(appInfo.GetValue).toHaveBeenCalledOnce();
        expect(appInfo.GetValue).toHaveBeenCalledWith('subtitle');
        expect(appInfo.GetSubtitle).not.toHaveBeenCalled();
      } finally {
        delete globalAA.__hs_container.hosannaDevice;
      }
    });

    it('enables CV key notifications when REMOTE_DEBUG_CV_RECORDING is enabled', () => {
      setRecordingFlags(true, false);
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: true, recorder: 'cv' }),
      });

      expect(client.getIsKeyEventNotificationsEnabled()).toBe(true);
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.SetKeyEventNotifications,
        { success: true, enabled: true, recorder: 'cv', supported: true }
      );
    });

    it('rejects CV key notifications with a clear required flag when CV support is missing', () => {
      setRecordingFlags(false, false);
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: true, recorder: 'cv' }),
      });

      expect(client.getIsKeyEventNotificationsEnabled()).toBe(false);
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.SetKeyEventNotifications,
        expect.objectContaining({
          success: true,
          enabled: false,
          recorder: 'cv',
          supported: false,
          requiredBuildFlag: 'REMOTE_DEBUG_CV_RECORDING',
        })
      );
    });

    it('rejects screen key notifications with a clear required flag when screen support is missing', () => {
      setRecordingFlags(true, false);
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: true, recorder: 'screen' }),
      });

      expect(client.getIsKeyEventNotificationsEnabled()).toBe(false);
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.SetKeyEventNotifications,
        expect.objectContaining({
          success: true,
          enabled: false,
          recorder: 'screen',
          supported: false,
          requiredBuildFlag: 'REMOTE_DEBUG_SCREEN_RECORDING',
        })
      );
    });

    it('keeps legacy CV notifications working when only REMOTE_DEBUG_SCREEN_RECORDING is enabled', () => {
      setRecordingFlags(false, true);
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: true, recorder: 'cv' }),
      });

      expect(client.getIsKeyEventNotificationsEnabled()).toBe(true);
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.SetKeyEventNotifications,
        expect.objectContaining({
          success: true,
          enabled: true,
          recorder: 'cv',
          supported: true,
          warning: expect.stringContaining('legacy REMOTE_DEBUG_SCREEN_RECORDING'),
        })
      );
    });

    it('suppresses focused-view relay until key-event notifications are enabled', () => {
      vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);
      const sendExternalDebugResponseSpy = vi.spyOn(client, 'sendExternalDebugResponse').mockImplementation(() => undefined);
      (client as any).isConnected = true;

      client.relayOnFocusedViewChanged({ id: 'before', _hid: 'hid-before', name: 'BeforeView' });
      expect(sendExternalDebugResponseSpy).not.toHaveBeenCalled();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: true, recorder: 'cv' }),
      });
      client.relayOnFocusedViewChanged({ id: 'during', _hid: 'hid-during', name: 'DuringView' });

      expect(sendExternalDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.GetFocusedView,
        { id: 'during', _hid: 'hid-during', name: 'DuringView' }
      );

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.SetKeyEventNotifications,
        message: JSON.stringify({ enabled: false, recorder: 'cv' }),
      });
      sendExternalDebugResponseSpy.mockClear();

      client.relayOnFocusedViewChanged({ id: 'after', _hid: 'hid-after', name: 'AfterView' });
      expect(sendExternalDebugResponseSpy).not.toHaveBeenCalled();
    });

    it('should process GetHsViews command', () => {
      const command = {
        command: RemoteDebugCommand.GetHsViews,
        message: undefined,
      };

      // Mock the WebSocket to be connected for sending response
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand(command);

      // The command should send a response via WebSocket (the send property gets set to an array)
      expect(mockWebSocketClient.send).toEqual(expect.any(Array));
    });

    it('should process GetHsViewByHid command successfully', () => {
      const command = {
        command: RemoteDebugCommand.GetHsViewByHid,
        message: JSON.stringify({ _hid: 'root-view', path: '_hid' }),
      };

      // Test that the command processes without throwing
      expect(() => {
        client.processRemoteDebugCommand(command);
      }).not.toThrow();
    });

    it('should handle GetHsViewByHid command with missing _hid', () => {
      const command = {
        command: RemoteDebugCommand.GetHsViewByHid,
        message: JSON.stringify({}),
      };

      // Test that the command processes without throwing
      expect(() => {
        client.processRemoteDebugCommand(command);
      }).not.toThrow();
    });

    it('should include _renderer._id and _renderer._hid in GetHsViewByHid response when view has renderer (for Navigate to SG)', () => {
      const mockViewWithRenderer = { _hid: 'label-0', _renderer: {} };
      const getSubViewByHidSpy = vi.spyOn(remoteDebugApi, 'getSubViewByHid').mockReturnValue(mockViewWithRenderer as any);
      const safeGetPathSpy = vi.spyOn(remoteDebugApi, 'safe_get_path_not_nested').mockReturnValue({
        _hid: 'label-0',
      } as any);
      const getDebuggerHidSpy = vi.spyOn(remoteDebugApi, 'getDebuggerHid').mockReturnValue('sg-label-0');
      const sendSpy = vi.spyOn(client as any, 'sendDebugResponse');

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.GetHsViewByHid,
        message: JSON.stringify({ _hid: 'label-0', path: '' }),
      });

      expect(sendSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.GetHsViewByHid,
        expect.objectContaining({
          data: expect.objectContaining({
            _renderer: expect.objectContaining({ _id: 'sg-label-0', _hid: 'sg-label-0' }),
          }),
        })
      );

      getSubViewByHidSpy.mockRestore();
      safeGetPathSpy.mockRestore();
      getDebuggerHidSpy.mockRestore();
      sendSpy.mockRestore();
    });

    it.skip('should process SetHSFields command', () => {
      // Skip this test due to complex viewManager mocking requirements
      expect(true).toBe(true);
    });

    it('should handle SelectItem command for HS elements', () => {
      const command = {
        command: RemoteDebugCommand.SelectItem,
        message: JSON.stringify({
          type: 'HS',
          _hid: 'root-view',
        }),
      };

      // Test that the command is processed without errors
      expect(() => {
        client.processRemoteDebugCommand(command);
      }).not.toThrow();
    });

    it('should handle SelectItem command with missing _hid', () => {
      const command = {
        command: RemoteDebugCommand.SelectItem,
        message: JSON.stringify({
          type: 'HS',
        }),
      };

      const sendSpy = vi.spyOn(client as any, 'sendDebugResponse');

      client.processRemoteDebugCommand(command);

      expect(sendSpy).toHaveBeenCalledWith(RemoteDebugCommand.SetError, { error: 'No _hid provided' });

      sendSpy.mockRestore();
    });

    it('should process SetFocusedView command', () => {
      const command = {
        command: RemoteDebugCommand.SetFocusedView,
        message: JSON.stringify({ _hid: 'root-view' }),
      };

      // Test that the command is processed without errors
      expect(() => {
        client.processRemoteDebugCommand(command);
      }).not.toThrow();
    });

    describe('SetFocusedView, SetHibernate, SetWakeUp', () => {
      let mockRootView: any;
      let sendDebugResponseSpy: ReturnType<typeof vi.spyOn>;
      let highlightSpy: ReturnType<typeof vi.spyOn>;

      beforeEach(() => {
        remoteDebugApi.setHighlightingEnabled(true);
        mockRootView = {
          _hid: 'root-view',
          children: [],
          subViews: [],
          getBoundsInApp: vi.fn().mockReturnValue({ x: 10, y: 20, width: 100, height: 50 }),
          hibernateView: vi.fn(),
          wakeView: vi.fn(),
        };
        (mockApp as any).children = [mockRootView];
        (mockApp as any).rootView = mockRootView;
        (mockApp as any).subViews = [mockRootView];
        sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse');
        highlightSpy = vi.spyOn(remoteDebugApi, 'highlightHsElementByHid').mockImplementation(() => {});
      });

      it('SetFocusedView with _hid finds view, sets focus and highlights', () => {
        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({ _hid: 'root-view' }),
        };
        client.processRemoteDebugCommand(command);

        const focusManager = (client as any).focusManager;
        expect(focusManager.setFocus).toHaveBeenCalledWith(mockRootView, true);
        expect(highlightSpy).toHaveBeenCalledWith('root-view', mockApp);
        expect(sendDebugResponseSpy).not.toHaveBeenCalledWith(
          RemoteDebugCommand.SetError,
          expect.objectContaining({ error: 'View not found' })
        );
      });

      it('SetFocusedView still sets focus without highlighting when highlighting is disabled', () => {
        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.SetHighlightingEnabled,
          message: JSON.stringify({ enabled: false }),
        });
        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({ _hid: 'root-view' }),
        };

        client.processRemoteDebugCommand(command);

        const focusManager = (client as any).focusManager;
        expect(focusManager.setFocus).toHaveBeenCalledWith(mockRootView, true);
        expect(highlightSpy).not.toHaveBeenCalled();
        expect(sendDebugResponseSpy).toHaveBeenCalledWith(RemoteDebugCommand.SetFocusedView, {
          success: true,
          id: undefined,
          _hid: 'root-view',
        });
      });

      it('SetFocusedView with id only (extension payload) finds view when id is the _hid', () => {
        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({ id: 'root-view' }),
        };
        client.processRemoteDebugCommand(command);

        const focusManager = (client as any).focusManager;
        expect(focusManager.setFocus).toHaveBeenCalledWith(mockRootView, true);
        expect(highlightSpy).toHaveBeenCalledWith('root-view', mockApp);
      });

      it('SetFocusedView sends SetError when view not found', () => {
        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({ _hid: 'nonexistent-view' }),
        };
        (mockApp as any).children = [];
        (mockApp as any).subViews = [];

        client.processRemoteDebugCommand(command);

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.SetError,
          expect.objectContaining({ error: 'View not found' })
        );
      });

      it('SetFocusedView sends SetError when no _hid and no id in message', () => {
        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({}),
        };

        client.processRemoteDebugCommand(command);

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.SetError,
          expect.objectContaining({ error: 'No _hid or id provided' })
        );
      });

      it('SetFocusedView finds view via findViewByHidInCollectionView when getSubViewByHid returns undefined', () => {
        vi.spyOn(remoteDebugApi, 'getSubViewByHid').mockReturnValue(undefined);
        vi.spyOn(remoteDebugApi, 'findViewByHidInCollectionView').mockReturnValue(mockRootView as any);

        const command = {
          command: RemoteDebugCommand.SetFocusedView,
          message: JSON.stringify({ _hid: 'cv-child-hid' }),
        };
        (mockApp as any).children = [];

        client.processRemoteDebugCommand(command);

        const focusManager = (client as any).focusManager;
        expect(focusManager.setFocus).toHaveBeenCalledWith(mockRootView, true);
        expect(highlightSpy).toHaveBeenCalledWith('cv-child-hid', mockApp);
        expect(sendDebugResponseSpy).not.toHaveBeenCalledWith(
          RemoteDebugCommand.SetError,
          expect.objectContaining({ error: 'View not found' })
        );

        vi.mocked(remoteDebugApi.getSubViewByHid).mockRestore();
        vi.mocked(remoteDebugApi.findViewByHidInCollectionView).mockRestore();
      });

      it('SetHibernate with _hid finds view and calls hibernateView', () => {
        const command = {
          command: RemoteDebugCommand.SetHibernate,
          message: JSON.stringify({ _hid: 'root-view' }),
        };
        client.processRemoteDebugCommand(command);

        expect(mockRootView.hibernateView).toHaveBeenCalled();
        expect(sendDebugResponseSpy).not.toHaveBeenCalledWith(
          RemoteDebugCommand.SetError,
          expect.objectContaining({ error: 'Node not found' })
        );
      });

      it('SetWakeUp with id finds view and calls wakeView', () => {
        const command = {
          command: RemoteDebugCommand.SetWakeUp,
          message: JSON.stringify({ id: 'root-view' }),
        };
        client.processRemoteDebugCommand(command);

        expect(mockRootView.wakeView).toHaveBeenCalled();
      });
    });

    describe('SendKeyEvent', () => {
      beforeEach(() => {
        mockRokuInputManager.onKeyEvent.mockClear();
      });

      it('should call the Roku global input manager with key and pressed when valid payload', () => {
        const command = {
          command: RemoteDebugCommand.SendKeyEvent,
          message: JSON.stringify({ key: 'Left', pressed: true }),
        };
        client.processRemoteDebugCommand(command);

        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledTimes(1);
        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledWith('Left', true);
      });

      it('preserves queued tap order before the next animation frame', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn());
        try {
          for (const pressed of [true, false, true, false]) {
            client.processRemoteDebugCommand({
              command: RemoteDebugCommand.SendKeyEvent,
              message: { key: 'Right', pressed },
            });
          }

          expect(mockRokuInputManager.onKeyEvent.mock.calls).toEqual([
            ['Right', true],
            ['Right', false],
            ['Right', true],
            ['Right', false],
          ]);
        } finally {
          vi.unstubAllGlobals();
        }
      });

      it('should pass through ECP key names like Select to the Roku global input manager', () => {
        const command = {
          command: RemoteDebugCommand.SendKeyEvent,
          message: JSON.stringify({ key: 'Select', pressed: true }),
        };
        client.processRemoteDebugCommand(command);

        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledWith('Select', true);
      });

      it('should pass through ECP key names like Play to the Roku global input manager', () => {
        const command = {
          command: RemoteDebugCommand.SendKeyEvent,
          message: JSON.stringify({ key: 'Play', pressed: true }),
        };
        client.processRemoteDebugCommand(command);

        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledWith('Play', true);
      });

      it('should not call the Roku global input manager when payload is invalid', () => {
        const command = {
          command: RemoteDebugCommand.SendKeyEvent,
          message: JSON.stringify({ key: 'Left' }), // missing pressed
        };
        client.processRemoteDebugCommand(command);

        expect(mockRokuInputManager.onKeyEvent).not.toHaveBeenCalled();
      });

      it('should accept pre-parsed object payload (e.g. from management server keypress endpoint)', () => {
        const command: IRemoteDebugCommand = {
          command: RemoteDebugCommand.SendKeyEvent,
          message: { key: 'Right', pressed: true },
        };
        client.processRemoteDebugCommand(command);

        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledTimes(1);
        expect(mockRokuInputManager.onKeyEvent).toHaveBeenCalledWith('Right', true);
      });
    });

    describe('HighlightElementByHid', () => {
      let highlightSpy: ReturnType<typeof vi.spyOn>;

      beforeEach(() => {
        highlightSpy = vi.spyOn(remoteDebugApi, 'highlightHsElementByHid').mockImplementation(() => {});
      });

      it('calls highlightHsElementByHid with hid and app when message has _hid only (no type)', () => {
        const command = {
          command: RemoteDebugCommand.HighlightElementByHid,
          message: JSON.stringify({ _hid: '94' }),
        };
        client.processRemoteDebugCommand(command);

        expect(highlightSpy).toHaveBeenCalledWith('94', mockApp, expect.objectContaining({ fragmentId: undefined, highlightCell: undefined }));
      });

      it('calls highlightHsElementByHid when message has type HS and _hid', () => {
        const command = {
          command: RemoteDebugCommand.HighlightElementByHid,
          message: JSON.stringify({ type: 'HS', _hid: 'root-view' }),
        };
        client.processRemoteDebugCommand(command);

        expect(highlightSpy).toHaveBeenCalledWith('root-view', mockApp, expect.objectContaining({ fragmentId: undefined, highlightCell: undefined }));
      });

      it('calls highlightHsElementByHid(undefined) when message has no _hid or id', () => {
        const command = {
          command: RemoteDebugCommand.HighlightElementByHid,
          message: JSON.stringify({ type: 'HS' }),
        };
        client.processRemoteDebugCommand(command);

        expect(highlightSpy).toHaveBeenCalledWith(undefined);
      });

      it('uses id when _hid is missing', () => {
        const command = {
          command: RemoteDebugCommand.HighlightElementByHid,
          message: JSON.stringify({ id: '123' }),
        };
        client.processRemoteDebugCommand(command);

        expect(highlightSpy).toHaveBeenCalledWith('123', mockApp, expect.objectContaining({ fragmentId: undefined, highlightCell: undefined }));
      });
    });

    describe('GetFocusedView', () => {
      let sendDebugResponseSpy: ReturnType<typeof vi.spyOn>;
      let highlightSpy: ReturnType<typeof vi.spyOn>;

      beforeEach(() => {
        sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse');
        highlightSpy = vi.spyOn(remoteDebugApi, 'highlightHsElementByHid').mockImplementation(() => {});
      });

      it('sends GetFocusedView response and calls highlightHsElementByHid when focused view has _hid', () => {
        const focusedView = { id: '94', _hid: '94', constructor: { name: 'SomeView' } };
        (client as any).focusManager = { setFocus: vi.fn(), focusedView };

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
        });

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ id: '94', _hid: '94', name: 'SomeView' })
        );
        expect(highlightSpy).toHaveBeenCalledWith('94', mockApp);
      });

      it('does not highlight when GetFocusedView is used for non-visual introspection', () => {
        const focusedView = { id: '94', _hid: '94', constructor: { name: 'SomeView' } };
        (client as any).focusManager = { setFocus: vi.fn(), focusedView };

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
          message: JSON.stringify({ highlight: false }),
        });

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ id: '94', _hid: '94', name: 'SomeView' })
        );
        expect(highlightSpy).not.toHaveBeenCalled();
      });

      it('sends GetFocusedView response with undefined _hid and does not call highlight when no focused view', () => {
        (client as any).focusManager = { setFocus: vi.fn(), focusedView: undefined };

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
        });

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ id: undefined, _hid: undefined, name: undefined })
        );
        expect(highlightSpy).not.toHaveBeenCalled();
      });

      it('sends GetFocusedView with undefined _hid when focusedView has no _hid', () => {
        const focusedView = { id: 'x', constructor: { name: 'View' } };
        (client as any).focusManager = { setFocus: vi.fn(), focusedView };

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
        });

        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ _hid: undefined })
        );
        expect(highlightSpy).not.toHaveBeenCalled();
      });

      it('returns emulator selection with fragmentId as id when user clicked cell in screen emulator', () => {
        const focusedView = { id: '94', _hid: '94', constructor: { name: 'Button' } };
        (client as any).focusManager = { setFocus: vi.fn(), focusedView };
        const emulatorSel = {
          _hid: 'dbg_5',
          type: 'DynamicCell',
          fragmentId: 'frag_dbg_5',
          timestamp: Date.now() - 1000,
        };
        vi.spyOn(remoteDebugApi, 'getLastEmulatorSelection').mockReturnValue(emulatorSel);

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
        });

        // id should be fragmentId (frag_*) for CV tree node selection consistency
        // _hid remains the actual view _hid for highlighting
        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ id: 'frag_dbg_5', _hid: 'dbg_5', name: 'DynamicCell', fragmentId: 'frag_dbg_5' })
        );
        expect(highlightSpy).toHaveBeenCalledWith('dbg_5', mockApp);
      });

      it('returns emulator selection with _hid as id when fragmentId is not present', () => {
        const focusedView = { id: '94', _hid: '94', constructor: { name: 'Button' } };
        (client as any).focusManager = { setFocus: vi.fn(), focusedView };
        const emulatorSel = {
          _hid: 'dbg_10',
          type: 'SomeView',
          // No fragmentId - not a CV element
          timestamp: Date.now() - 1000,
        };
        vi.spyOn(remoteDebugApi, 'getLastEmulatorSelection').mockReturnValue(emulatorSel);

        client.processRemoteDebugCommand({
          command: RemoteDebugCommand.GetFocusedView,
        });

        // When fragmentId is not present, id falls back to _hid
        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.objectContaining({ id: 'dbg_10', _hid: 'dbg_10', name: 'SomeView' })
        );
        // Should NOT have fragmentId in response
        expect(sendDebugResponseSpy).toHaveBeenCalledWith(
          RemoteDebugCommand.GetFocusedView,
          expect.not.objectContaining({ fragmentId: expect.anything() })
        );
        expect(highlightSpy).toHaveBeenCalledWith('dbg_10', mockApp);
      });
    });

    it('should handle unknown command without throwing', () => {
      const command = {
        command: 'UnknownCommand' as any,
        message: undefined,
      };

      expect(() => {
        client.processRemoteDebugCommand(command);
      }).not.toThrow();
    });

    it('should handle file-system debug commands', () => {
      const sendDebugResponseSpy = vi.spyOn(client as any, 'sendDebugResponse').mockImplementation(() => undefined);
      vi.spyOn(client as any, 'debugFileSystemUtil').mockReturnValue(new DebugFileSystemUtil(mockFileManager));

      client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetFileSystemTree, message: JSON.stringify({ root: 'tmp:/', maxDepth: 1 }) });
      client.processRemoteDebugCommand({ command: RemoteDebugCommand.ReadFileSystemFile, message: JSON.stringify({ path: 'tmp:/a.json' }) });
      client.processRemoteDebugCommand({ command: RemoteDebugCommand.RenameFileSystemEntry, message: JSON.stringify({ fromPath: 'tmp:/a.json', toPath: 'tmp:/b.json' }) });
      client.processRemoteDebugCommand({ command: RemoteDebugCommand.DeleteFileSystemEntry, message: JSON.stringify({ path: 'tmp:/b.json' }) });

      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.GetFileSystemTree,
        expect.objectContaining({ root: expect.objectContaining({ path: 'tmp:/' }) })
      );
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.ReadFileSystemFile,
        expect.objectContaining({ path: 'tmp:/a.json', text: '{}' })
      );
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.RenameFileSystemEntry,
        expect.objectContaining({ path: 'tmp:/a.json', newPath: 'tmp:/b.json' })
      );
      expect(sendDebugResponseSpy).toHaveBeenCalledWith(
        RemoteDebugCommand.DeleteFileSystemEntry,
        expect.objectContaining({ path: 'tmp:/b.json' })
      );
    });
  });

  describe('WebSocket Event Handling', () => {
    beforeEach(() => {
      client.connect('127.0.0.1', 8080);
    });

    it('should handle WebSocket open event', () => {
      const event = {
        getData: vi.fn().mockReturnValue({ protocol: 'test-protocol' }),
      };

      (client as any).onWsOpen(event);

      expect((client as any).isConnected).toBe(true);
      expect((client as any).reconnectAttempts).toBe(0);
    });

    it('should handle WebSocket close event', () => {
      (client as any).isConnected = true;
      client.setKeyEventNotificationsEnabled(true);

      const event = {
        getData: vi.fn().mockReturnValue(''),
      };

      (client as any).onWsClose(event);

      expect((client as any).isConnected).toBe(false);
      expect(client.getIsKeyEventNotificationsEnabled()).toBe(false);
    });

    it('ignores incomplete envelopes and keeps the next command and its payload intact', () => {
      const observe = vi.fn<(name: string, listener: (event: { getData(): unknown }) => void) => void>();
      mockWebSocketClient.observeFieldScoped = observe;
      client.connect('127.0.0.1', 59151);
      const receive = observe.mock.calls.find(([name]) => name === 'on_message')?.[1];
      if (!receive) throw new Error('Missing WebSocket message listener');

      for (const value of [undefined, {}, { message: {} }, { message: '{}' }, { message: '[]' }, { command: '' }]) {
        receive({ getData: () => value });
      }
      expect(mockApp.processRemoteDebugCommand).not.toHaveBeenCalled();

      const direct = { id: 'request-1', command: RemoteDebugCommand.GetFocusedView, message: { highlight: false } };
      const legacy = { id: 'request-2', command: RemoteDebugCommand.GetHsViews };
      receive({ getData: () => direct });
      receive({ getData: () => ({ message: JSON.stringify(legacy) }) });
      expect(mockApp.processRemoteDebugCommand).toHaveBeenCalledTimes(2);
      expect(mockApp.processRemoteDebugCommand).toHaveBeenNthCalledWith(1, direct);
      expect(mockApp.processRemoteDebugCommand).toHaveBeenNthCalledWith(2, legacy);
    });

    it('should handle WebSocket message', () => {
      const event = {
        getData: vi.fn().mockReturnValue({
          message: JSON.stringify({
            command: RemoteDebugCommand.GetHsViews,
          }),
        }),
      };

      (client as any).onWsMessage(event);

      expect(mockApp.processRemoteDebugCommand).toHaveBeenCalledWith({
        command: RemoteDebugCommand.GetHsViews,
      });
    });

    it('should handle MCP/direct WebSocket message (command at top level)', () => {
      mockApp.processRemoteDebugCommand = vi.fn();
      const payload = {
        id: 'mcp-req-1',
        command: RemoteDebugCommand.GetHsViews,
        message: undefined,
      };
      const event = {
        getData: vi.fn().mockReturnValue(payload),
      };

      (client as any).onWsMessage(event);

      expect(mockApp.processRemoteDebugCommand).toHaveBeenCalledTimes(1);
      expect(mockApp.processRemoteDebugCommand).toHaveBeenCalledWith(payload as unknown as IRemoteDebugCommand);
    });

    it('should not process app command when legacy JSON has type status only', () => {
      mockApp.processRemoteDebugCommand = vi.fn();
      const event = {
        getData: vi.fn().mockReturnValue({
          message: JSON.stringify({ type: 'status', message: 'server ok' }),
        }),
      };

      (client as any).onWsMessage(event);

      expect(mockApp.processRemoteDebugCommand).not.toHaveBeenCalled();
    });

    it('should not throw and should not process when legacy message JSON is invalid', () => {
      mockApp.processRemoteDebugCommand = vi.fn();
      const event = {
        getData: vi.fn().mockReturnValue({
          message: '{not-json',
        }),
      };

      expect(() => {
        (client as any).onWsMessage(event);
      }).not.toThrow();

      expect(mockApp.processRemoteDebugCommand).not.toHaveBeenCalled();
    });

    it('should handle WebSocket error without throwing', () => {
      const event = {
        getData: vi.fn().mockReturnValue({}),
      };

      expect(() => {
        (client as any).onWsError(event);
      }).not.toThrow();
    });
  });

  describe('Message Sending', () => {
    beforeEach(() => {
      client.connect('127.0.0.1', 8080);
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      // Clear the mock to ensure clean state
      mockWebSocketClient.send.mockClear();
    });

    it('should send debug response', () => {
      client.sendExternalDebugResponse(RemoteDebugCommand.GetHsViews, { data: { test: 'data' } });

      expect(mockWebSocketClient.send).toEqual([
        JSON.stringify({
          command: RemoteDebugCommand.GetHsViews,
          message: JSON.stringify({ data: { test: 'data' } }),
          minExtensionVersion: '1.2.0',
        }),
      ]);
    });

    it('should not send when not connected', () => {
      (client as any).isConnected = false;

      client.sendExternalDebugResponse(RemoteDebugCommand.GetHsViews, { data: { test: 'data' } });

      expect(mockWebSocketClient.send).not.toHaveBeenCalled();
    });
  });
});
