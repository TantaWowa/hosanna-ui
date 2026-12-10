/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { toast } from 'react-hot-toast';

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  toast: {
    error: vi.fn(),
  },
}));

// Hoist mock so it's available inside vi.mock factory
const { mockGetState } = vi.hoisted(() => ({
  mockGetState: vi.fn(),
}));

// Mock the settings store (Zustand: useSettingsStore.getState() is used in socketUtils)
vi.mock('../store/settings-store', () => {
  const mockStore = vi.fn(() => ({
    getState: mockGetState,
  }));
  (mockStore as any).getState = mockGetState;
  return { useSettingsStore: mockStore };
});
import {
  discoverApps,
  getWebSocket,
  isWebSocketConnected,
  handleParseSocketMessage,
  sendMessageToServer,
  sendGameDebugStateRequestWhenOpenOrNow,
  subscribers,
  clearWebSocketInstance,
} from './socketUtils';
import { WebSocketMessageEnum } from '../types';
import { useSettingsStore } from '../store/settings-store';
beforeEach(() => {
  // Clear subscribers
  subscribers.clear();

  // Clear mocks
  vi.clearAllMocks();
});

describe('handleParseSocketMessage', () => {
  it('should successfully parse valid JSON', () => {
    const testMessage = { command: 'test', message: 'data' };
    const result = handleParseSocketMessage(JSON.stringify(testMessage));

    expect(result).toEqual(testMessage);
  });

  it('should return null for invalid JSON', () => {
    const result = handleParseSocketMessage('{invalid json}');

    expect(result).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Error parsing WebSocket message:'));
  });

  it('should handle empty message', () => {
    const result = handleParseSocketMessage('');

    expect(result).toBeNull();
    expect(toast.error).toHaveBeenCalled();
  });
});

describe('subscriber management', () => {
  it('should allow adding and removing subscribers', () => {
    const callback1 = vi.fn();
    const callback2 = vi.fn();

    subscribers.add(callback1);
    subscribers.add(callback2);

    expect(subscribers.size).toBe(2);
    expect(subscribers.has(callback1)).toBe(true);
    expect(subscribers.has(callback2)).toBe(true);

    subscribers.delete(callback1);
    expect(subscribers.size).toBe(1);
    expect(subscribers.has(callback1)).toBe(false);
  });

  it('should handle subscriber notifications', () => {
    const callback = vi.fn();
    subscribers.add(callback);

    // Test that subscribers set works
    expect(subscribers.has(callback)).toBe(true);

    subscribers.delete(callback);
    expect(subscribers.has(callback)).toBe(false);
  });
});

describe('WebSocket integration', () => {
  // Note: Full WebSocket testing requires browser environment or complex mocking
  // These tests verify the basic structure and error handling

    it('should export all required functions', () => {
      expect(typeof discoverApps).toBe('function');
      expect(typeof getWebSocket).toBe('function');
      expect(typeof isWebSocketConnected).toBe('function');
      expect(typeof handleParseSocketMessage).toBe('function');
      expect(typeof sendMessageToServer).toBe('function');
    });

  it('should have subscribers as a Set', () => {
    expect(subscribers).toBeInstanceOf(Set);
  });

  it('should handle different WebSocket message enums', () => {
    // Test that the enums are properly exported and accessible
    expect(WebSocketMessageEnum.Status).toBe('Status');
    expect(WebSocketMessageEnum.GetHsViews).toBe('GetHsViews');
    expect(WebSocketMessageEnum.SendEvent).toBe('SendEvent');
  });

  it('should have proper settings store integration', () => {
    const mockSettings = vi.mocked(useSettingsStore) as any;

    // Call getState to trigger the spy
    mockSettings().getState();

    expect(mockGetState).toHaveBeenCalled();

    // Test different values
    mockGetState.mockReturnValue({ wsType: 'device' });
    expect(mockSettings().getState().wsType).toBe('device');
  });
});

describe('error handling', () => {
  it('should handle JSON parsing errors gracefully', () => {
    const result = handleParseSocketMessage('invalid json');

    expect(result).toBeNull();
    expect(toast.error).toHaveBeenCalled();
  });

  it('should handle malformed inputs', () => {
    // Test with undefined (will be coerced to string)
    const result = handleParseSocketMessage(undefined as any);

    expect(result).toBeNull();
    expect(toast.error).toHaveBeenCalled();
  });
});

describe('constants and configuration', () => {

  it('should handle settings store mocking', () => {
    const mockStore = vi.mocked(useSettingsStore) as any;

    // Test various wsType values
    mockGetState.mockReturnValue({ wsType: 'web' });
    expect(mockStore().getState().wsType).toBe('web');

    mockGetState.mockReturnValue({ wsType: 'device' });
    expect(mockStore().getState().wsType).toBe('device');
  });
});

describe('discoverApps', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('should return apps array when fetch succeeds', async () => {
    const mockApps = [
      { appId: 'app-1', port: 59151, appType: 'web', connected: true },
    ];
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ apps: mockApps }),
    });

    const result = await discoverApps();

    expect(result).toEqual(mockApps);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/connected-apps')
    );
  });

  it('should return empty array when response is not ok', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
    });

    const result = await discoverApps();

    expect(result).toEqual([]);
  });

  it('should return empty array when response has no apps key', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });

    const result = await discoverApps();

    expect(result).toEqual([]);
  });

  it('should return empty array when fetch throws', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Network error')
    );

    const result = await discoverApps();

    expect(result).toEqual([]);
  });
});

describe('multi-app: getWebSocketUrl via getWebSocket', () => {
  let MockWebSocket: ReturnType<typeof vi.fn>;
  let mockWsInstance: { url: string; readyState: number; send: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    // Clear the WebSocket singleton before each test
    clearWebSocketInstance();
    
    mockWsInstance = {
      url: '',
      readyState: 1, // WebSocket.OPEN
      send: vi.fn(),
      close: vi.fn(),
    };
    MockWebSocket = vi.fn((url: string) => {
      mockWsInstance.url = url;
      return mockWsInstance;
    });
    vi.stubGlobal('WebSocket', MockWebSocket);
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: null,
      availableApps: [],
      isHighlightingEnabled: false,
    });
  });

  it('should use extension port (59153) when no app selected', () => {
    getWebSocket();
    expect(MockWebSocket).toHaveBeenCalledWith(expect.stringMatching(/^ws:\/\/.+:59153$/));
  });

  it('should use extension port (59153) for routing by appId when app is selected', () => {
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: 'my-app-1',
      availableApps: [
        { appId: 'my-app-1', port: 59154, appType: 'web', connected: true },
      ],
      isHighlightingEnabled: false,
    });

    getWebSocket();

    // Extension always connects to extension port (59153) and routes by appId
    expect(MockWebSocket).toHaveBeenCalledWith(expect.stringMatching(/^ws:\/\/.+:59153$/));
  });

  it('should use extension port (59153) even when selectedAppId has no matching connected app', () => {
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: 'other-app',
      availableApps: [
        { appId: 'my-app-1', port: 59154, appType: 'web', connected: true },
      ],
      isHighlightingEnabled: false,
    });

    getWebSocket();

    expect(MockWebSocket).toHaveBeenCalledWith(expect.stringMatching(/^ws:\/\/.+:59153$/));
  });
});

describe('multi-app: inbound response routing', () => {
  let mockWsInstance: any;

  beforeEach(() => {
    clearWebSocketInstance();
    mockWsInstance = {
      readyState: 1,
      send: vi.fn(),
      close: vi.fn(),
    };
    const MockWebSocket = vi.fn(() => mockWsInstance) as any;
    MockWebSocket.OPEN = 1;
    MockWebSocket.CONNECTING = 0;
    MockWebSocket.CLOSING = 2;
    MockWebSocket.CLOSED = 3;
    vi.stubGlobal('WebSocket', MockWebSocket);
    mockGetState.mockReturnValue({
      wsType: 'device',
      selectedAppId: 'client1-roku',
      availableApps: [],
      isHighlightingEnabled: false,
    });
  });

  it('delivers responses only for the app selected in this panel', () => {
    const subscriber = vi.fn();
    subscribers.add(subscriber);
    getWebSocket();

    const response = (appId: string) => ({
      data: JSON.stringify({
        command: WebSocketMessageEnum.GetDeviceInfo,
        appId,
        message: JSON.stringify({ platform: 'roku', hosanna: {} }),
      }),
    });

    mockWsInstance.onmessage(response('client1'));
    expect(subscriber).not.toHaveBeenCalled();

    mockWsInstance.onmessage(response('client1-roku'));
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(subscriber).toHaveBeenCalledWith(expect.objectContaining({ appId: 'client1-roku' }));
  });
});

describe('multi-app: sendMessageToServer includes appId', () => {
  const mockSend = vi.fn();
  let MockWebSocket: typeof WebSocket;
  let mockWsInstance: any;

  beforeEach(() => {
    // Clear the WebSocket singleton before each test
    clearWebSocketInstance();
    
    // Create a single mock instance that will be reused
    mockWsInstance = {
      url: 'ws://localhost:59153',
      readyState: 1, // WebSocket.OPEN
      send: mockSend,
      close: vi.fn(),
    };

    const Ctor = vi.fn(function (this: any) {
      return mockWsInstance;
    });
    (Ctor as any).OPEN = 1;
    (Ctor as any).CONNECTING = 0;
    (Ctor as any).CLOSING = 2;
    (Ctor as any).CLOSED = 3;
    MockWebSocket = Ctor as any;
    vi.stubGlobal('WebSocket', MockWebSocket);
    mockSend.mockClear();
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: null,
      availableApps: [],
      isHighlightingEnabled: false,
    });
  });

  it('should send OutboundMessagePayload with command, message, type, and appId when selectedAppId is set', () => {
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: 'app-123',
      availableApps: [{ appId: 'app-123', port: 59154, appType: 'web', connected: true }],
      isHighlightingEnabled: false,
    });

    // Create WebSocket first - this will be stored as singleton
    const ws = getWebSocket();
    // Ensure it's in OPEN state
    if (ws) {
      (ws as any).readyState = 1; // WebSocket.OPEN
    }

    // Update state for sendMessageToServer call
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: 'app-123',
      availableApps: [{ appId: 'app-123', port: 59154, appType: 'web', connected: true }],
      isHighlightingEnabled: false,
    });

    sendMessageToServer(WebSocketMessageEnum.GetHsViews);

    expect(mockSend).toHaveBeenCalled();
    const sent = JSON.parse(mockSend.mock.calls[mockSend.mock.calls.length - 1][0]);
    expect(sent).toMatchObject({
      command: WebSocketMessageEnum.GetHsViews,
      message: '',
      type: 'web',
      appId: 'app-123',
    });
  });

  it('should send OutboundMessagePayload without appId when selectedAppId is null', () => {
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: null,
      availableApps: [],
      isHighlightingEnabled: false,
    });

    // Create WebSocket first - this will be stored as singleton
    const ws = getWebSocket();
    // Ensure it's in OPEN state
    if (ws) {
      (ws as any).readyState = 1; // WebSocket.OPEN
    }

    sendMessageToServer(WebSocketMessageEnum.GetHsViews);

    expect(mockSend).toHaveBeenCalled();
    const sent = JSON.parse(mockSend.mock.calls[mockSend.mock.calls.length - 1][0]);
    expect(sent).toMatchObject({
      command: WebSocketMessageEnum.GetHsViews,
      message: '',
      type: 'web',
    });
    expect(sent).not.toHaveProperty('appId');
  });

  it('sends game debug state instead of HS/SG trees when a game app is selected on open', () => {
    mockGetState.mockReturnValue({
      wsType: 'web',
      selectedAppId: 'default-web',
      availableApps: [
        {
          appId: 'default-web',
          port: 59151,
          appType: 'web',
          connected: true,
          metadata: { name: 'Hosanna Game' },
        },
      ],
      isHighlightingEnabled: false,
    });

    getWebSocket();
    mockWsInstance.readyState = 1;
    mockWsInstance.onopen();

    const commands = mockSend.mock.calls.map(([raw]) => JSON.parse(raw).command);
    expect(commands).toContain(WebSocketMessageEnum.GetGameDebugState);
    expect(commands).not.toContain(WebSocketMessageEnum.GetHsViews);
    expect(commands).not.toContain(WebSocketMessageEnum.GetSGViews);
  });

  it('queues game debug state requests until the WebSocket opens', () => {
    mockWsInstance.readyState = 0;

    sendGameDebugStateRequestWhenOpenOrNow();

    expect(mockSend).not.toHaveBeenCalled();

    mockWsInstance.readyState = 1;
    mockWsInstance.onopen();

    const commands = mockSend.mock.calls.map(([raw]) => JSON.parse(raw).command);
    expect(commands).toContain(WebSocketMessageEnum.GetGameDebugState);
  });
});
