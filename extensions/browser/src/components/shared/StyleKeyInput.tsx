import { useState, useRef, useEffect, useMemo, useCallback, type FC, type KeyboardEvent } from 'react';
import { useStylesStore, fetchStylesIfNeeded, type StyleKey } from '../../store/styles-store';
import { HorizScrollMonospace } from './HorizScrollMonospace';

const FIELD_PREFIX_MAP: Record<string, string> = {
  fontKey: 'theme.fonts',
  fontStyleKey: 'theme.fonts',
  titleFontKey: 'theme.fonts',
  letterFontStyleKey: 'theme.fonts',
  numberFontStyleKey: 'theme.fonts',
  settingsKey: 'rows',
  cellSettingsKey: 'cells',
  loadingCellStyleKey: 'cells',
};

type StyleKeyInputProps = {
  value: string;
  field: string;
  onChange: (field: string, value: unknown) => void;
};

const MAX_VISIBLE_ITEMS = 80;

const TYPE_COLORS: Record<string, string> = {
  string: 'text-green-400',
  number: 'text-yellow-400',
  object: 'text-blue-400',
  array: 'text-purple-400',
};

const StyleKeyInput: FC<StyleKeyInputProps> = ({ value, field, onChange }) => {
  const [inputValue, setInputValue] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const styleKeys = useStylesStore((s) => s.styleKeys);
  const isLoading = useStylesStore((s) => s.isLoading);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const commitRef = useRef(value);

  useEffect(() => {
    if (value !== commitRef.current) {
      setInputValue(value);
      commitRef.current = value;
    }
  }, [value]);

  const prefix = FIELD_PREFIX_MAP[field];

  const filtered = useMemo(() => {
    if (!styleKeys) return [];
    const query = inputValue.toLowerCase();

    let matches: StyleKey[];
    if (prefix) {
      const prefixed = styleKeys.filter((k) => k.path.startsWith(prefix));
      const rest = styleKeys.filter((k) => !k.path.startsWith(prefix));
      matches = [...prefixed, ...rest];
    } else {
      matches = styleKeys;
    }

    if (query) {
      matches = matches.filter((k) => k.path.toLowerCase().includes(query));
    }

    return matches.slice(0, MAX_VISIBLE_ITEMS);
  }, [styleKeys, inputValue, prefix]);

  const commitValue = useCallback(
    (val: string) => {
      commitRef.current = val;
      onChange(field, val);
    },
    [field, onChange],
  );

  const handleFocus = () => {
    fetchStylesIfNeeded();
    setIsOpen(true);
    setHighlightIndex(-1);
  };

  const handleBlur = (e: React.FocusEvent) => {
    if (containerRef.current?.contains(e.relatedTarget as Node)) return;
    setIsOpen(false);
    if (inputValue !== commitRef.current) {
      commitValue(inputValue);
    }
  };

  const handleSelect = (path: string) => {
    setInputValue(path);
    commitValue(path);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || filtered.length === 0) {
      if (e.key === 'ArrowDown' && filtered.length > 0) {
        setIsOpen(true);
        setHighlightIndex(0);
        e.preventDefault();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightIndex((i) => Math.min(i + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightIndex((i) => Math.max(i - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightIndex >= 0 && highlightIndex < filtered.length) {
          handleSelect(filtered[highlightIndex].path);
        } else {
          setIsOpen(false);
          if (inputValue !== commitRef.current) {
            commitValue(inputValue);
          }
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        break;
    }
  };

  useEffect(() => {
    if (highlightIndex >= 0 && listRef.current) {
      const el = listRef.current.children[highlightIndex] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIndex]);

  return (
    <div ref={containerRef} className="relative w-full min-w-0 max-w-full">
      <input
        ref={inputRef}
        type="text"
        className="w-full min-w-0 max-w-full p-1 text-left text-gray-100 bg-transparent outline-none focus:bg-gray-700 cursor-text"
        value={inputValue}
        aria-label={`Style key for ${field}`}
        onChange={(e) => {
          setInputValue(e.target.value);
          setIsOpen(true);
          setHighlightIndex(-1);
        }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        autoComplete="off"
      />
      {isOpen && (
        <div
          className="absolute left-0 top-full z-50 max-h-60 w-full max-w-[min(100%,42rem)] min-w-[min(100%,280px)] overflow-x-auto overflow-y-auto rounded border border-gray-600 bg-gray-800 shadow-lg [scrollbar-width:thin]"
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul ref={listRef} className="w-max min-w-full">
            {isLoading && (
              <li className="px-2 py-1 text-sm text-gray-500 italic">Loading styles...</li>
            )}
            {!isLoading && filtered.length === 0 && (
              <li className="px-2 py-1 text-sm text-gray-500 italic">No matching keys</li>
            )}
            {filtered.map((item, idx) => (
              <li
                key={item.path}
                className={`flex items-center gap-2 px-2 py-0.5 text-sm cursor-pointer whitespace-nowrap ${
                  idx === highlightIndex ? 'bg-cyan-700 text-white' : 'text-gray-200 hover:bg-gray-700'
                }`}
                onMouseDown={() => handleSelect(item.path)}
                onMouseEnter={() => setHighlightIndex(idx)}
              >
                <HorizScrollMonospace
                  layout="inline"
                  text={item.path}
                  className={idx === highlightIndex ? 'text-white' : undefined}
                  tooltipExtra={
                    <span className="mt-1 block text-gray-400 text-[11px]">Type: {item.type}</span>
                  }
                />
                <span
                  className={`flex-shrink-0 text-xs opacity-90 ${TYPE_COLORS[item.type] ?? 'text-gray-400'} ${
                    idx === highlightIndex ? 'text-white' : ''
                  }`}
                >
                  {item.type}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default StyleKeyInput;
