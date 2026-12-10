import { useCallback, useEffect, useRef, useState } from 'react';
import { useDebounce } from '../../hooks/useDebounce';
import { cn } from '../../utils';

interface NumberInputComponentProps {
  value: number;
  onChange: (key: string, value: number) => void;
  field: string;
  min?: number;
  max?: number;
  step?: number;
  /** Multiplier for drag: pixels moved = delta * sensitivity. Omit for auto (0.5 for floats, 1 for ints). */
  dragSensitivity?: number;
}

const DEFAULT_DRAG_SENSITIVITY = 0.5;

const NumberInputComponent = ({
  value,
  onChange,
  field,
  step = 1,
  dragSensitivity,
  min = -Infinity,
  max = Infinity,
}: NumberInputComponentProps) => {
  const [numberValue, setNumberValue] = useState(() => value);
  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedValue = useDebounce(numberValue, 300);
  const isSyncingFromPropRef = useRef(false);
  const hasEmittedUserChangeRef = useRef(false);
  const dragStartRef = useRef<{ x: number; value: number } | null>(null);
  const DRAG_THRESHOLD_PX = 3;

  const sensitivity =
    dragSensitivity ??
    (Number.isInteger(value) ? 1 : DEFAULT_DRAG_SENSITIVITY);

  // Keep local state in sync when external value changes
  useEffect(() => {
    if (value !== numberValue) {
      isSyncingFromPropRef.current = true;
      hasEmittedUserChangeRef.current = false;
      setNumberValue(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (isSyncingFromPropRef.current) {
      isSyncingFromPropRef.current = false;
      return;
    }
    // Skip initial mount: only emit onChange after user has actually edited (avoids
    // spurious SetHSFields/SetSGFields that corrupt layout when selecting views)
    if (!hasEmittedUserChangeRef.current) return;
    onChange(field, debouncedValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = parseFloat(e.target.value) || 0;
    hasEmittedUserChangeRef.current = true;
    setNumberValue(newValue);
  };

  const [isDragging, setIsDragging] = useState(false);
  const hasDragStartedRef = useRef(false);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      hasDragStartedRef.current = false;
      dragStartRef.current = { x: e.clientX, value: numberValue };
      setIsDragging(true);
    },
    [numberValue]
  );

  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const deltaX = e.clientX - start.x;
      if (!hasDragStartedRef.current && Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
      hasDragStartedRef.current = true;
      const deltaValue = deltaX * sensitivity;
      const newValue = Math.max(min, Math.min(max, start.value + deltaValue));
      // Use appropriate precision: 2 decimals for 0-1 range (e.g. opacity), else 1 decimal for floats, int for integers
      const isZeroToOne = min === 0 && max === 1;
      const rounded = isZeroToOne
        ? Math.round(newValue * 100) / 100
        : Number.isInteger(value)
          ? Math.round(newValue)
          : Math.round(newValue * 10) / 10;
      hasEmittedUserChangeRef.current = true;
      setNumberValue(rounded);
      dragStartRef.current = { x: e.clientX, value: rounded };
    };

    const handleUp = () => {
      dragStartRef.current = null;
      setIsDragging(false);
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging, value, sensitivity, min, max]);

  const formatValue = (val: number) => {
    return Number.isInteger(val) ? val.toString() : val.toFixed(2);
  };

  return (
    <div className="number-input w-full">
      <input
        ref={inputRef}
        type="number"
        id={field}
        value={formatValue(numberValue)}
        onChange={handleInputChange}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        {...(Number.isFinite(min) && { min })}
        {...(Number.isFinite(max) && { max })}
        inputMode="decimal"
        step={step}
        className={cn(
          'w-full p-1 text-left text-gray-100 bg-transparent outline-none focus:bg-gray-700 cursor-ew-resize',
          '[&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none [-moz-appearance:textfield]'
        )}
        title={`${numberValue} — drag to adjust, double-click to edit`}
      />
    </div>
  );
};

export default NumberInputComponent;
