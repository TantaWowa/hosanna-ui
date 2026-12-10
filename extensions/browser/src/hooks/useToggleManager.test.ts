import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useToggleManager } from './useToggleManager';

describe('useToggleManager', () => {
  let mockOnToggle: Mock<(newValue: boolean) => void>;

  beforeEach(() => {
    mockOnToggle = vi.fn();
  });

  it('should initialize with provided value but reset on mount', () => {
    const { result } = renderHook(() => useToggleManager(true));
    expect(result.current.value).toBe(false); // Reset to false on mount
    expect(result.current.isEnabled).toBe(false);
  });

  it('should initialize with false by default', () => {
    const { result } = renderHook(() => useToggleManager());
    expect(result.current.value).toBe(false);
    expect(result.current.isEnabled).toBe(false);
  });

  it('should call onToggle callback with false when resetOnMount is true', () => {
    renderHook(() => useToggleManager(true, mockOnToggle));
    expect(mockOnToggle).toHaveBeenCalledWith(false); // Reset to false
  });

  it('should call onToggle callback with initial value when resetOnMount is false', () => {
    renderHook(() => useToggleManager(true, mockOnToggle, false));
    expect(mockOnToggle).toHaveBeenCalledWith(true);
  });

  it('should toggle value when toggle function is called', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle));

    act(() => {
      result.current.toggle();
    });

    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledWith(true);
  });

  it('should toggle from false to true', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle));

    act(() => {
      result.current.toggle();
    });

    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledWith(true);
  });

  it('should set value directly using setValue', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle));

    act(() => {
      result.current.setValue(true);
    });

    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledWith(true);
  });

  it('should enable using enable function', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle));

    act(() => {
      result.current.enable();
    });

    expect(result.current.value).toBe(true);
    expect(result.current.isEnabled).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledWith(true);
  });

  it('should disable using disable function', () => {
    const { result } = renderHook(() => useToggleManager(true, mockOnToggle));

    act(() => {
      result.current.disable();
    });

    expect(result.current.value).toBe(false);
    expect(result.current.isEnabled).toBe(false);
    expect(mockOnToggle).toHaveBeenCalledWith(false);
  });

  it('should reset to false on mount when resetOnMount is true', () => {
    const { result } = renderHook(() =>
      useToggleManager(true, mockOnToggle, true)
    );

    // Should be reset to false on mount
    expect(result.current.value).toBe(false);
    expect(mockOnToggle).toHaveBeenCalledWith(false);
  });

  it('should not reset on mount when resetOnMount is false', () => {
    const { result } = renderHook(() =>
      useToggleManager(true, mockOnToggle, false)
    );

    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledWith(true); // Called with initial value
  });

  it('should handle multiple toggle calls', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle, false));

    // Clear the initial call from mount
    mockOnToggle.mockClear();

    // First toggle: false -> true
    act(() => {
      result.current.toggle();
    });
    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenLastCalledWith(true);

    // Second toggle: true -> false
    act(() => {
      result.current.toggle();
    });
    expect(result.current.value).toBe(false);
    expect(mockOnToggle).toHaveBeenLastCalledWith(false);

    // Third toggle: false -> true
    act(() => {
      result.current.toggle();
    });
    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenLastCalledWith(true);

    expect(mockOnToggle).toHaveBeenCalledTimes(3);
  });

  it('should handle rapid successive calls', () => {
    const { result } = renderHook(() => useToggleManager(false, mockOnToggle, false));

    // Clear the initial call from mount
    mockOnToggle.mockClear();

    act(() => {
      result.current.enable();
      result.current.disable();
      result.current.enable();
    });

    expect(result.current.value).toBe(true);
    expect(mockOnToggle).toHaveBeenCalledTimes(3);
    expect(mockOnToggle).toHaveBeenLastCalledWith(true);
  });

  it('should work without onToggle callback', () => {
    const { result } = renderHook(() => useToggleManager(false));

    act(() => {
      result.current.toggle();
    });

    expect(result.current.value).toBe(true);
    expect(result.current.isEnabled).toBe(true);
  });

  it('should handle undefined onToggle callback gracefully', () => {
    const { result } = renderHook(() => useToggleManager(false, undefined));

    act(() => {
      result.current.toggle();
    });

    expect(result.current.value).toBe(true);
  });
});
