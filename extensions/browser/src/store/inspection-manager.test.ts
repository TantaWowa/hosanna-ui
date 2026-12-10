import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useInspectionManager } from './inspection-manager';

// Mock the socket utils
vi.mock('../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
}));

import { sendMessageToServer } from '../utils/socketUtils';

describe('useInspectionManager', () => {
  const mockSendMessageToServer = vi.mocked(sendMessageToServer);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should initialize with default values', () => {
    const { result } = renderHook(() => useInspectionManager());

    expect(result.current.currentMode).toBe('mouse');
    expect(result.current.isMouseHighlightingEnabled).toBe(true);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(false);
  });

  it('should enable mouse inspection and disable simulator inspection', () => {
    const { result } = renderHook(() => useInspectionManager());

    act(() => {
      result.current.enableMouseInspection();
    });

    expect(result.current.currentMode).toBe('mouse');
    expect(result.current.isMouseHighlightingEnabled).toBe(true);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(false);

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      'SetHighlightingEnabled',
      { enabled: true }
    );
  });

  it('should enable simulator inspection and disable mouse inspection', () => {
    const { result } = renderHook(() => useInspectionManager());

    act(() => {
      result.current.enableSimulatorInspection();
    });

    expect(result.current.currentMode).toBe('simulator');
    expect(result.current.isMouseHighlightingEnabled).toBe(false);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(true);
  });

  it('should disable all inspection modes', () => {
    const { result } = renderHook(() => useInspectionManager());

    // First enable mouse inspection
    act(() => {
      result.current.enableMouseInspection();
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(true);

    // Then disable all
    act(() => {
      result.current.disableAllInspection();
    });

    expect(result.current.currentMode).toBe('none');
    expect(result.current.isMouseHighlightingEnabled).toBe(false);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(false);

    expect(mockSendMessageToServer).toHaveBeenLastCalledWith(
      'SetHighlightingEnabled',
      { enabled: false }
    );
  });

  it('should prevent enabling mouse inspection when simulator is active', () => {
    const { result } = renderHook(() => useInspectionManager());

    // Enable simulator first
    act(() => {
      result.current.enableSimulatorInspection();
    });

    expect(result.current.currentMode).toBe('simulator');

    // Try to set mouse highlighting - should be prevented
    act(() => {
      result.current.setMouseHighlighting(true);
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(false);
    expect(result.current.currentMode).toBe('simulator');
  });

  it('should prevent enabling simulator inspection when mouse is active', () => {
    const { result } = renderHook(() => useInspectionManager());

    // Enable mouse first
    act(() => {
      result.current.enableMouseInspection();
    });

    expect(result.current.currentMode).toBe('mouse');

    // Try to set simulator highlighting - should be prevented
    act(() => {
      result.current.setSimulatorHighlighting(true);
    });

    expect(result.current.isSimulatorHighlightingEnabled).toBe(false);
    expect(result.current.currentMode).toBe('mouse');
  });

  it('should allow setting mouse highlighting when no mode is active', () => {
    const { result } = renderHook(() => useInspectionManager());

    act(() => {
      result.current.setMouseHighlighting(true);
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(true);
    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      'SetHighlightingEnabled',
      { enabled: true }
    );
  });

  it('should allow setting mouse highlighting to false even when simulator is active', () => {
    const { result } = renderHook(() => useInspectionManager());

    // Enable simulator first
    act(() => {
      result.current.enableSimulatorInspection();
    });

    // Setting mouse highlighting to false should work
    act(() => {
      result.current.setMouseHighlighting(false);
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(false);
    expect(result.current.currentMode).toBe('simulator');
  });

  it('should maintain separate state for mouse and simulator highlighting', () => {
    const { result } = renderHook(() => useInspectionManager());

    // Enable mouse inspection
    act(() => {
      result.current.enableMouseInspection();
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(true);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(false);

    // Switch to simulator inspection
    act(() => {
      result.current.enableSimulatorInspection();
    });

    expect(result.current.isMouseHighlightingEnabled).toBe(false);
    expect(result.current.isSimulatorHighlightingEnabled).toBe(true);
  });

  it('should send WebSocket messages for all state changes', () => {
    const { result } = renderHook(() => useInspectionManager());

    // Enable mouse inspection
    act(() => {
      result.current.enableMouseInspection();
    });

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      'SetHighlightingEnabled',
      { enabled: true }
    );

    // Disable all inspection
    act(() => {
      result.current.disableAllInspection();
    });

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      'SetHighlightingEnabled',
      { enabled: false }
    );

    // Set mouse highlighting directly
    act(() => {
      result.current.setMouseHighlighting(true);
    });

    expect(mockSendMessageToServer).toHaveBeenCalledWith(
      'SetHighlightingEnabled',
      { enabled: true }
    );
  });
});
