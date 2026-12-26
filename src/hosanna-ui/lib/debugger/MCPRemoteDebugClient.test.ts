// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi, beforeAll, beforeEach, describe, it, expect } from 'vitest';
import { mockPlatformModules, prepareUITestEnv } from '../test-utils';
import { MCPRemoteDebugClient } from './MCPRemoteDebugClient';
import { RemoteDebugCommand } from './remote-debug-types';
import { BaseApp } from '../BaseApp';

mockPlatformModules();

vi.mock('./remote-debug-context', () => ({
  getDebugContext: vi.fn().mockReturnValue({ navigation: {}, route: {} }),
  getAppStructure: vi.fn().mockReturnValue({}),
  IRemoteDebugAppLike: {},
}));

vi.mock('./remote-debug-focus-graph', () => ({
  buildFocusGraph: vi.fn(() => ({ graph: 'mock-focus-graph' })),
}));

vi.mock('./remote-debug-utils', async (importOriginal) => {
  const orig = await importOriginal<Record<string, unknown>>();
  return {
    ...orig,
    getErrorsList: vi.fn().mockReturnValue([]),
  };
});

import { getDebugContext, getAppStructure } from './remote-debug-context';
import { getErrorsList } from './remote-debug-utils';
import { buildFocusGraph } from './remote-debug-focus-graph';

vi.mock('@hs-src/hosanna-bridge-targets/common/sg-api', () => ({
  ISGNScene: {},
  IROSGNodeEvent: {},
}));

global.GetGlobalAA = vi.fn(() => ({
  scene: {
    findNode: vi.fn(),
  },
}));

const mockCreateObject = vi.fn();
global.CreateObject = mockCreateObject;

describe('MCPRemoteDebugClient', () => {
  let client: MCPRemoteDebugClient;
  let mockApp: BaseApp;
  let mockWebSocketClient: any;
  let mockFocusManager: {
    setFocus: ReturnType<typeof vi.fn>;
    onInputEvent: ReturnType<typeof vi.fn>;
    focusedView?: unknown;
  };

  beforeAll(() => {
    mockFocusManager = {
      setFocus: vi.fn(),
      onInputEvent: vi.fn(),
      focusedView: undefined,
    };
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          invalidateLayout: vi.fn(),
          measureAndLayout: vi.fn(),
          invalidateViewState: vi.fn(),
          invalidateViewLayout: vi.fn(),
          makeDirty: vi.fn(),
          getViewsWithErrors: vi.fn().mockReturnValue([]),
        },
        focusManager: mockFocusManager,
      },
      __hs_ioc: {
        resolve: vi.fn((key: string) => {
          if (key === 'focusManager') {
            return mockFocusManager;
          }
          if (key === 'deviceRegistry') {
            return {};
          }
          return undefined;
        }),
      },
    });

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
  });

  beforeEach(() => {
    delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
    delete (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_MODE;
    delete (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_RUN_ID;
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

    mockCreateObject.mockReturnValue(mockWebSocketClient);

    client = new MCPRemoteDebugClient();
    (client as any).focusManager = mockFocusManager;
    client.configure(mockApp);
  });

  it('traces only changed fields and restores the original receiver when disabled', () => {
    const root = mockApp.rootView;
    if (!root) throw new Error('Missing root view');
    const state = { visible: true };
    const setField = vi.fn();
    Object.assign(root, { state, setField });
    const sent = vi.fn();
    class TraceClient extends MCPRemoteDebugClient {
      protected override send = sent;
    }
    const tracing = new TraceClient();
    tracing.configure(mockApp);
    tracing.processRemoteDebugCommand({
      command: RemoteDebugCommand.SetRenderTracing,
      message: { enabled: true, watch_hids: ['root-view'] },
    });
    root.setField('visible', true);
    root.setField('visible', false);
    tracing.processRemoteDebugCommand({ command: RemoteDebugCommand.GetRenderTrace });
    expect(JSON.parse(sent.mock.lastCall?.[0].message).mutations).toEqual([
      expect.objectContaining({ viewHid: 'root-view', property: 'visible', oldValue: true, newValue: false }),
    ]);
    tracing.processRemoteDebugCommand({ command: RemoteDebugCommand.SetRenderTracing, message: { enabled: false } });
    root.setField('visible', false);
    tracing.processRemoteDebugCommand({ command: RemoteDebugCommand.GetRenderTrace });
    expect(JSON.parse(sent.mock.lastCall?.[0].message).mutations).toHaveLength(1);
    expect(setField.mock.contexts).toEqual([root, root, root]);
  });

  it('includes command id on outbound debug responses when command has id', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetHsViews,
      id: 'mcp-req-1',
      message: undefined,
    });

    expect(mockWebSocketClient.send).toEqual(expect.any(Array));
    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('mcp-req-1');
    expect(sent.command).toBe(RemoteDebugCommand.GetHsViews);
  });

  it('keeps the request id on deferred file-system responses', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    let fulfill!: (payload: {
      path: string;
      text: string;
      truncated: boolean;
      size: number;
      encoding: 'text';
    }) => void;
    const deferredRead = {
      then: vi.fn((onFulfilled: typeof fulfill) => {
        fulfill = onFulfilled;
      }),
    };
    vi.spyOn(client as any, 'debugFileSystemUtil').mockReturnValue({
      readFile: vi.fn(() => deferredRead),
    });

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.ReadFileSystemFile,
      id: 'filesystem-1',
      message: JSON.stringify({ path: 'pkg:/assets/meta/build-config.json' }),
    });

    expect((client as any).currentRequestId).toBeUndefined();
    expect(mockWebSocketClient.send).toEqual(expect.any(Function));

    fulfill({
      path: 'pkg:/assets/meta/build-config.json',
      text: '{}',
      truncated: false,
      size: 2,
      encoding: 'text',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('filesystem-1');
    expect(sent.command).toBe(RemoteDebugCommand.ReadFileSystemFile);
    expect(JSON.parse(sent.message)).toMatchObject({
      path: 'pkg:/assets/meta/build-config.json',
      text: '{}',
    });
  });

  it('handles GetDebugContext and echoes request id', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetDebugContext,
      id: 'ctx-1',
    });

    expect(getDebugContext).toHaveBeenCalled();
    expect(getErrorsList).toHaveBeenCalled();
    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('ctx-1');
    expect(sent.command).toBe(RemoteDebugCommand.GetDebugContext);
  });

  it('reports exact test launch identity and root layout readiness', () => {
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestRunId=run-123&hsTestPlatform=roku&appConfig=tv';
    Object.assign(mockApp.rootView as object, { calculatedWidth: 1920, calculatedHeight: 1080 });
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'status-1',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('status-1');
    expect(sent.command).toBe(RemoteDebugCommand.GetTestStatus);
    expect(JSON.parse(sent.message)).toMatchObject({
      testRunId: 'run-123',
      appId: 'object',
      platform: 'roku',
      appConfig: 'tv',
      phase: 'ready',
    });
  });

  it('reports touch support for the canonical Browser platform name', () => {
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestRunId=browser-run&hsTestPlatform=browser';
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({ command: RemoteDebugCommand.GetTestStatus, id: 'browser-status' });

    expect(JSON.parse(JSON.parse(mockWebSocketClient.send[0]).message)).toMatchObject({
      platform: 'browser',
      capabilities: {
        touch: true,
        text: true,
        deepLink: true,
        screenshot: true,
      },
    });
  });

  it('prefers the launch query over a conflicting global test run id in status', () => {
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestRunId=current-query-run';
    (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_RUN_ID =
      'stale-global-run';
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'status-query-precedence',
    });

    expect(JSON.parse(JSON.parse(mockWebSocketClient.send[0]).message)).toMatchObject({
      testRunId: 'current-query-run',
    });
  });

  it('honors an explicit false test-mode launch argument over the web query', () => {
    Object.assign(mockApp, {
      launchArgs: {
        hsTestMode: false,
      },
    });
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestRunId=query-run';
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'status-explicit-disabled',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.command).toBe(RemoteDebugCommand.SetError);
    expect(JSON.parse(sent.message).error).toMatch(/test mode is not enabled/i);
  });

  it('reports a protocol error when test status introspection fails', () => {
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestRunId=run-failed-context';
    vi.mocked(getDebugContext).mockImplementationOnce(() => {
      throw new Error('context unavailable');
    });
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    expect(() => {
      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.GetTestStatus,
        id: 'status-error',
      });
    }).not.toThrow();

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('status-error');
    expect(sent.command).toBe(RemoteDebugCommand.SetError);
    expect(JSON.parse(sent.message)).toEqual({ error: 'context unavailable' });
  });

  it('reports test identity supplied by a device launch', () => {
    Object.assign(mockApp, {
      launchArgs: {
        hsTestMode: 'true',
        hsTestRunId: 'device-run-456',
        hsTestPlatform: 'roku',
        expression: 'tv',
        appConfig: 'device-tv',
      },
    });
    Object.assign(mockApp.rootView as object, { calculatedWidth: 1920, calculatedHeight: 1080 });
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'device-status',
    });

    expect(JSON.parse(JSON.parse(mockWebSocketClient.send[0]).message)).toMatchObject({
      testRunId: 'device-run-456',
      platform: 'roku',
      appConfig: 'device-tv',
      phase: 'ready',
    });
  });

  it('uses a trimmed query test run id when the device launch id is blank', () => {
    Object.assign(mockApp, {
      launchArgs: {
        hsTestMode: 'true',
        hsTestRunId: '   ',
        hsTestPlatform: 'roku',
      },
    });
    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestRunId=%20query-run-987%20';
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'fallback-status',
    });

    expect(JSON.parse(JSON.parse(mockWebSocketClient.send[0]).message)).toMatchObject({
      testRunId: 'query-run-987',
      platform: 'roku',
    });
  });

  it('rejects test status outside an identified test launch', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetTestStatus,
      id: 'status-disabled',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.command).toBe(RemoteDebugCommand.SetError);
    expect(JSON.parse(sent.message).error).toMatch(/test mode is not enabled/i);
  });

  it('handles GetAppStructure, passes focused view to getAppStructure, and echoes id', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockFocusManager.focusedView = {
      id: 'fv',
      _hid: 'h-focus',
      constructor: { name: 'ButtonView' },
    } as any;
    vi.mocked(getAppStructure).mockReturnValueOnce({ appType: 'test-structure' } as any);
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetAppStructure,
      id: 'as-1',
    });

    expect(getAppStructure).toHaveBeenCalledWith(mockApp, { focusedView: mockFocusManager.focusedView });
    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('as-1');
    expect(sent.command).toBe(RemoteDebugCommand.GetAppStructure);
    expect(JSON.parse(sent.message)).toEqual({ appType: 'test-structure' });
  });

  it('handles GetFocusGraph, calls buildFocusGraph with root and focused view, and echoes id', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockFocusManager.focusedView = { id: 'x' } as any;
    vi.mocked(buildFocusGraph).mockClear();
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetFocusGraph,
      id: 'fg-1',
    });

    expect(buildFocusGraph).toHaveBeenCalledWith(mockApp.rootView, mockFocusManager.focusedView);
    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('fg-1');
    expect(sent.command).toBe(RemoteDebugCommand.GetFocusGraph);
    expect(JSON.parse(sent.message)).toEqual({ graph: 'mock-focus-graph' });
  });

  it('sends SetError for GetFocusGraph when rootView is missing', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockApp.rootView = undefined as any;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetFocusGraph,
      id: 'fg-err',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.command).toBe(RemoteDebugCommand.SetError);
    expect(sent.id).toBe('fg-err');
    expect(JSON.parse(sent.message).error).toContain('root');
  });

  it('sends SetError for GetDebugContext when app is not available', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    (client as any).app = undefined;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetDebugContext,
      id: 'ctx-err',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.command).toBe(RemoteDebugCommand.SetError);
    expect(sent.id).toBe('ctx-err');
    expect(JSON.parse(sent.message).error).toBe('App not available');
  });

  it('handles SetFocusTracing with JSON message and echoes id', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.SetFocusTracing,
      id: 'ft-1',
      message: JSON.stringify({ enabled: true, recordCandidates: true }),
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.id).toBe('ft-1');
    expect(sent.command).toBe(RemoteDebugCommand.SetFocusTracing);
    const msg = JSON.parse(sent.message);
    expect(msg.success).toBe(true);
    expect(msg.enabled).toBe(true);
    expect(msg.recordCandidates).toBe(true);
  });

  it('handles GetFocusResolutionTrace with null trace and context when no focused view', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    mockFocusManager.focusedView = undefined;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetFocusResolutionTrace,
      id: 'frt-1',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    expect(sent.command).toBe(RemoteDebugCommand.GetFocusResolutionTrace);
    expect(sent.id).toBe('frt-1');
    const msg = JSON.parse(sent.message);
    expect(msg.trace).toBeNull();
    expect(msg.context).toBeNull();
  });

  it('handles GetFocusResolutionTrace with sibling context when focused view exists', () => {
    (client as any).isConnected = true;
    (client as any).wsClient = mockWebSocketClient;
    const focused: any = {
      id: 'fv2',
      _hid: 'hid-fv',
      canReceiveFocus: true,
      constructor: { name: 'VGroupView' },
    };
    const sibling = {
      id: 's1',
      _hid: 'h-sib',
      canReceiveFocus: true,
      constructor: { name: 'ButtonView' },
    };
    focused.parent = { children: [sibling, focused] };
    mockFocusManager.focusedView = focused;
    mockWebSocketClient.send.mockClear();

    client.processRemoteDebugCommand({
      command: RemoteDebugCommand.GetFocusResolutionTrace,
      id: 'frt-2',
    });

    const sent = JSON.parse(mockWebSocketClient.send[0]);
    const msg = JSON.parse(sent.message);
    expect(msg.trace).toBeNull();
    expect(msg.context).not.toBeNull();
    expect(msg.context.focusedView.id).toBe('fv2');
    expect(msg.context.focusedView.layoutType).toBe('vgroup');
    expect(msg.context.siblings.length).toBe(2);
    expect(msg.context.siblings.find((s: { isFocused: boolean }) => s.isFocused)?.id).toBe('fv2');
  });

  describe('GetRowsSlice lightweight options', () => {
    function createSliceCv() {
      const cells = [
        {
          _hid: 'cell-0',
          viewStatus: 1,
          viewFragment: { view: { translation: [10, 20] } },
        },
        {
          _hid: 'cell-1',
          viewStatus: 2,
          viewFragment: { view: { translation: [30, 40] } },
        },
        {
          _hid: 'cell-2',
          viewStatus: 3,
          viewFragment: { view: { translation: [50, 60] } },
        },
      ];
      const getLayoutRenderedCells = vi.fn(() => cells);
      const row = {
        _hid: 'row-0',
        focusedIndex: 1,
        lastRenderedY: 42,
        startIndex: 0,
        content: {
          id: 'row-content-0',
          data: { label: 'Featured' },
          items: [
            { title: 'First', contentId: 'first-id' },
            { title: 'Second', id: 'second-id' },
            { title: 'Third', contentId: 'third-id' },
          ],
        },
        getHeight: vi.fn(() => 100),
        getLayoutRenderedCells,
        layout: {
          renderedCells: cells,
          numberOfItems: 3,
          getCellPositions: vi.fn(() => [0, 100, 200]),
        },
      };
      const cv = {
        _hid: 'cv-1',
        id: 'collectionView',
        rows: [row],
        focusedIndices: [0, 1],
        virtualY: 12,
        targetVirtualY: 24,
        firstVisibleRow: 0,
        lastVisibleRow: 0,
        viewportHeight: 600,
      };
      return { cv, row, getLayoutRenderedCells };
    }

    it('skips rendered-cell extraction when include_cells is false', () => {
      const { cv, getLayoutRenderedCells } = createSliceCv();

      const result = (client as any).extractRowsSlice(cv, [0], { includeCells: false });

      expect(getLayoutRenderedCells).not.toHaveBeenCalled();
      expect(result.rows[0].cells).toEqual([]);
      expect(result.rows[0].renderedCellCount).toBe(3);
    });

    it('clamps cells with max_cells_per_row', () => {
      const { cv, getLayoutRenderedCells } = createSliceCv();

      const result = (client as any).extractRowsSlice(cv, [0], { maxCellsPerRow: 2 });

      expect(getLayoutRenderedCells).toHaveBeenCalledTimes(1);
      expect(result.rows[0].cells).toHaveLength(2);
      expect(result.rows[0].cells.map((cell: { _hid?: string }) => cell._hid)).toEqual(['cell-0', 'cell-1']);
    });

    it('omits cell identity and translation fields when requested', () => {
      const { cv } = createSliceCv();

      const result = (client as any).extractRowsSlice(cv, [0], {
        includeCellIdentity: false,
        includeCellTranslation: false,
      });

      expect(result.rows[0].cells[0]).toEqual({
        index: 0,
        _hid: 'cell-0',
        viewStatus: 1,
      });
    });
  });

  it('handles ReloadPage: sends ReloadPage payload with ok and echoes request id', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0 as unknown as NodeJS.Timeout);

    try {
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.ReloadPage,
        id: 'reload-1',
      });

      const sent = JSON.parse(mockWebSocketClient.send[0]);
      expect(sent.command).toBe(RemoteDebugCommand.ReloadPage);
      expect(sent.id).toBe('reload-1');
      const msg = JSON.parse(sent.message);
      expect(msg.ok).toBe(true);

      expect(setTimeoutSpy).toHaveBeenCalled();
      const deferred = setTimeoutSpy.mock.calls[setTimeoutSpy.mock.calls.length - 1][0] as () => void;
      expect(typeof deferred).toBe('function');
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('allows ReloadPage to navigate to a same-origin URL', () => {
    const replace = vi.fn();
    vi.stubGlobal('location', {
      href: 'https://example.test/current',
      origin: 'https://example.test',
      replace,
      reload: vi.fn(),
    });
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0 as unknown as NodeJS.Timeout);

    try {
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.ReloadPage,
        id: 'reload-safe',
        message: { url: '/products?selected=1' },
      });

      const sent = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(sent.message)).toEqual({ ok: true });
      const deferred = setTimeoutSpy.mock.calls[setTimeoutSpy.mock.calls.length - 1][0] as () => void;
      deferred();
      expect(replace).toHaveBeenCalledWith('https://example.test/products?selected=1');
    } finally {
      setTimeoutSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('rejects ReloadPage navigation to another packaged file', () => {
    const replace = vi.fn();
    vi.stubGlobal('location', {
      href: 'file:///opt/usr/apps/hosanna/index.html',
      origin: 'null',
      replace,
      reload: vi.fn(),
    });
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    try {
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.ReloadPage,
        id: 'reload-other-packaged-file',
        message: { url: './secrets.json?defaultSpringboardRig=ButtonRig' },
      });

      const sent = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(sent.message)).toEqual({
        error: 'ReloadPage URL must be same-origin HTTP(S)',
      });
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('rejects ReloadPage navigation to unsafe URLs', () => {
    const replace = vi.fn();
    vi.stubGlobal('location', {
      href: 'https://example.test/current',
      origin: 'https://example.test',
      replace,
      reload: vi.fn(),
    });
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    try {
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.ReloadPage,
        id: 'reload-unsafe',
        message: { url: 'javascript:alert(1)' },
      });

      const sent = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(sent.message)).toEqual({
        error: 'ReloadPage URL must be same-origin HTTP(S)',
      });
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('rejects a non-enumerable ReloadPage URL', () => {
    const replace = vi.fn();
    vi.stubGlobal('location', {
      href: 'https://example.test/current',
      origin: 'https://example.test',
      replace,
      reload: vi.fn(),
    });
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const message = Object.defineProperty({}, 'url', {
      value: 'javascript:alert(1)',
    });

    try {
      (client as any).isConnected = true;
      (client as any).wsClient = mockWebSocketClient;
      mockWebSocketClient.send.mockClear();

      client.processRemoteDebugCommand({
        command: RemoteDebugCommand.ReloadPage,
        id: 'reload-non-enumerable',
        message,
      });

      const sent = JSON.parse(mockWebSocketClient.send[0]);
      expect(JSON.parse(sent.message)).toEqual({
        error: 'ReloadPage URL must be same-origin HTTP(S)',
      });
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    } finally {
      setTimeoutSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
