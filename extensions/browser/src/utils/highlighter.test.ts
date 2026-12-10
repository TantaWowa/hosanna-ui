import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { highlightElementById, stopHighlighting } from './highlighter';
import { WebSocketMessageEnum } from '../types';

// Hoist mocks
const { mockGetState, mockSendMessageToServer, mockIsWebSocketConnected } = vi.hoisted(() => ({
  mockGetState: vi.fn(),
  mockSendMessageToServer: vi.fn(),
  mockIsWebSocketConnected: vi.fn(),
}));

// Mock the settings store
vi.mock('../store/settings-store', () => {
  const mockStore = vi.fn(() => ({
    getState: mockGetState,
  }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (mockStore as any).getState = mockGetState;
  return { useSettingsStore: mockStore };
});

// Mock socketUtils
vi.mock('./socketUtils', () => ({
  sendMessageToServer: mockSendMessageToServer,
  isWebSocketConnected: mockIsWebSocketConnected,
}));

describe('highlightElementById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should send highlight message when isHighlightOnHover is true and WebSocket is connected', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('testElement', 'SG', 100);

    // Fast-forward time to trigger the setTimeout
    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      expect.objectContaining({ id: 'testElement', type: 'SG' })
    );
  });

  it('should NOT send highlight message when isHighlightOnHover is false', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: false,
    });

    highlightElementById('testElement', 'SG', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).not.toHaveBeenCalled();
  });

  it('should send highlight when isHighlightOnHover is false but force is true', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: false,
    });

    highlightElementById('testElement', 'HS', 100, { force: true });

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      expect.objectContaining({ id: 'testElement', type: 'HS' })
    );
  });

  it('should NOT send highlight message when WebSocket is not connected', () => {
    mockIsWebSocketConnected.mockReturnValue(false);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('testElement', 'SG', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).not.toHaveBeenCalled();
  });

  it('should NOT send highlight message when id is undefined', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById(undefined, 'SG', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).not.toHaveBeenCalled();
  });

  it('should use _hid key for Hosanna (HS) type', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('hosannaElement', 'HS', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      expect.objectContaining({ _hid: 'hosannaElement', type: 'HS' })
    );
  });

  it('should use _hid key for CollectionView (CV) type', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('cvElement', 'CV', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      expect.objectContaining({ _hid: 'cvElement', type: 'CV' })
    );
  });

  it('should use id key for SG type', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('sgElement', 'SG', 100);

    vi.advanceTimersByTime(100);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      expect.objectContaining({ id: 'sgElement', type: 'SG' })
    );
  });

  it('should respect custom delay parameter', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    highlightElementById('testElement', 'SG', 500);

    // Should not be called yet
    vi.advanceTimersByTime(400);
    expect(mockSendMessageToServer).not.toHaveBeenCalled();

    // Should be called after full delay - now sends 2 messages (SetHighlightingEnabled + HighlightElementByHid)
    vi.advanceTimersByTime(100);
    expect(mockSendMessageToServer).toHaveBeenCalledTimes(2);
  });
});

describe('stopHighlighting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should send stop highlight message when isHighlightOnHover is true and WebSocket is connected', () => {
    vi.useFakeTimers();
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    stopHighlighting();

    // stopHighlighting now uses a 150ms debounce delay
    vi.advanceTimersByTime(150);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      { id: null }
    );
    vi.useRealTimers();
  });

  it('should NOT send stop highlight message when isHighlightOnHover is false', () => {
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: false,
    });

    stopHighlighting();

    expect(mockSendMessageToServer).not.toHaveBeenCalled();
  });

  it('should send stop highlight when isHighlightOnHover is false but force is true', () => {
    vi.useFakeTimers();
    mockIsWebSocketConnected.mockReturnValue(true);
    mockGetState.mockReturnValue({
      isHighlightOnHover: false,
    });

    stopHighlighting({ force: true });

    vi.advanceTimersByTime(150);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      WebSocketMessageEnum.HighlightElementByHid,
      { id: null }
    );
    vi.useRealTimers();
  });

  it('should NOT send stop highlight message when WebSocket is not connected', () => {
    mockIsWebSocketConnected.mockReturnValue(false);
    mockGetState.mockReturnValue({
      isHighlightOnHover: true,
    });

    stopHighlighting();

    expect(mockSendMessageToServer).not.toHaveBeenCalled();
  });
});
