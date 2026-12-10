import { useCallback, useEffect, useState } from 'react';

/**
 * Custom hook for managing toggle states with consistent behavior
 * Handles state reset on component mount and provides unified interface
 */
export const useToggleManager = (
  initialValue: boolean = false,
  onToggle?: (newValue: boolean) => void,
  resetOnMount: boolean = true
) => {
  const [value, setValue] = useState(initialValue);

  // Reset state on component mount (after extension reload)
  useEffect(() => {
    if (resetOnMount) {
      setValue(false);
      onToggle?.(false);
    } else {
      onToggle?.(initialValue);
    }
  }, [resetOnMount, onToggle, initialValue]);

  const toggle = useCallback(() => {
    const newValue = !value;
    setValue(newValue);
    onToggle?.(newValue);
  }, [value, onToggle]);

  const setToggleValue = useCallback((newValue: boolean) => {
    setValue(newValue);
    onToggle?.(newValue);
  }, [onToggle]);

  return {
    value,
    toggle,
    setValue: setToggleValue,
    isEnabled: value,
    enable: () => setToggleValue(true),
    disable: () => setToggleValue(false),
  };
};
