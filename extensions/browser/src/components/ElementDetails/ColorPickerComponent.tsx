import { useEffect, useRef, useState } from 'react';
import { useDebounce } from '../../hooks/useDebounce';

const ColorPicker = ({
  value,
  onChange,
  field,
}: {
  value: string;
  onChange: (key: string, value: string) => void;
  field: string;
}) => {
  const [color, setColor] = useState(() => value);
  const debouncedValue = useDebounce(color, 500);
  const isSyncingFromPropRef = useRef(false);

  // Sync local state when external value changes
  useEffect(() => {
    if (value !== color) {
      isSyncingFromPropRef.current = true;
      setColor(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Only emit onChange for user-initiated changes
  useEffect(() => {
    if (isSyncingFromPropRef.current) {
      isSyncingFromPropRef.current = false;
      return;
    }
    if (debouncedValue === value) return;
    onChange(field, debouncedValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue]);

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={color}
        id={field}
        onChange={(e) => setColor(e.target.value)}
        className="w-12 h-8  rounded cursor-pointer bg-transparent"
        title={`Pick color for ${field}`}
      />
      <span className="text-white">{debouncedValue}</span>
    </div>
  );
};

export default ColorPicker;
