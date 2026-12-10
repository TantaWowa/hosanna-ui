import { useEffect, useState, useRef, type FC } from 'react';
import { useDebounce } from '../../hooks/useDebounce';
import { cn } from '../../utils';

type CustomInputProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

const CustomInput: FC<CustomInputProps> = ({ value, onChange, className }) => {
  const [inputValue, setInputValue] = useState(value);
  const debouncedValue = useDebounce(inputValue, 1000);
  const lastSentValueRef = useRef(value);
  const isSyncingFromPropRef = useRef(false);

  // Keep local state in sync when external value changes
  useEffect(() => {
    if (value !== lastSentValueRef.current) {
      isSyncingFromPropRef.current = true;
      setInputValue(value);
      lastSentValueRef.current = value;
    }
  }, [value]);

  // Fire onChange only for user-initiated updates
  useEffect(() => {
    if (isSyncingFromPropRef.current) {
      isSyncingFromPropRef.current = false;
      return;
    }
    if (debouncedValue !== lastSentValueRef.current) {
      onChange(debouncedValue);
      lastSentValueRef.current = debouncedValue;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue]);

  return (
    <input
      type="text"
      className={cn(
        'w-full min-w-0 max-w-full p-1 text-left text-gray-100 bg-transparent outline-none focus:bg-gray-700 cursor-text',
        className
      )}
      value={inputValue}
      onChange={(e) => setInputValue(e.target.value)}
    />
  );
};

export default CustomInput;
