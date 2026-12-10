import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebounce } from './useDebounce';

describe('useDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('should return initial value immediately', () => {
    const { result } = renderHook(() => useDebounce('initial', 500));
    expect(result.current).toBe('initial');
  });

  it('should debounce value changes', () => {
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebounce(value, delay),
      { initialProps: { value: 'initial', delay: 500 } }
    );

    // Initial value
    expect(result.current).toBe('initial');

    // Change value immediately
    rerender({ value: 'changed', delay: 500 });
    expect(result.current).toBe('initial'); // Should still be old value

    // Advance timer
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(result.current).toBe('changed'); // Should now be updated
  });

  it('should reset timer when value changes before delay expires', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 'first' } }
    );

    expect(result.current).toBe('first');

    // Change value after 300ms
    act(() => {
      vi.advanceTimersByTime(300);
    });
    rerender({ value: 'second' });

    // Advance another 300ms (total 600ms, but timer was reset)
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current).toBe('first'); // Should still be first value

    // Advance another 200ms to complete the delay from the reset
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('second'); // Should now be second value
  });

  it('should handle different delay values', () => {
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebounce(value, delay),
      { initialProps: { value: 'initial', delay: 1000 } }
    );

    rerender({ value: 'changed', delay: 1000 });

    // Advance 500ms - should not update yet
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('initial');

    // Advance another 500ms - should update now
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('changed');
  });

  it('should handle zero delay', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 0),
      { initialProps: { value: 'initial' } }
    );

    rerender({ value: 'changed' });

    // With zero delay, should update immediately
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe('changed');
  });

  it('should handle rapid successive changes', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 200),
      { initialProps: { value: 'first' } }
    );

    // Make multiple rapid changes
    rerender({ value: 'second' });
    act(() => vi.advanceTimersByTime(50));

    rerender({ value: 'third' });
    act(() => vi.advanceTimersByTime(50));

    rerender({ value: 'fourth' });
    act(() => vi.advanceTimersByTime(50));

    // Should still be initial value
    expect(result.current).toBe('first');

    // Wait for the final delay to complete
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe('fourth');
  });

  it('should handle object values', () => {
    const obj1 = { name: 'John' };
    const obj2 = { name: 'Jane' };

    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 300),
      { initialProps: { value: obj1 } }
    );

    expect(result.current).toBe(obj1);

    rerender({ value: obj2 });
    act(() => vi.advanceTimersByTime(300));

    expect(result.current).toBe(obj2);
  });

  it('should handle number values', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 100),
      { initialProps: { value: 42 } }
    );

    expect(result.current).toBe(42);

    rerender({ value: 100 });
    act(() => vi.advanceTimersByTime(100));

    expect(result.current).toBe(100);
  });

  it('should handle boolean values', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 200),
      { initialProps: { value: true } }
    );

    expect(result.current).toBe(true);

    rerender({ value: false });
    act(() => vi.advanceTimersByTime(200));

    expect(result.current).toBe(false);
  });

  it('should handle array values', () => {
    const arr1 = [1, 2, 3];
    const arr2 = [4, 5, 6];

    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 150),
      { initialProps: { value: arr1 } }
    );

    expect(result.current).toBe(arr1);

    rerender({ value: arr2 });
    act(() => vi.advanceTimersByTime(150));

    expect(result.current).toBe(arr2);
  });
});
