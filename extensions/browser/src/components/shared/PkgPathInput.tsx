import { useState, useRef, useEffect, useMemo, useCallback, type FC, type KeyboardEvent } from 'react';
import { usePkgAssetsStore, fetchPkgAssetsIfNeeded } from '../../store/pkg-assets-store';
import CustomInput from './CustomInput';

type PkgPathInputProps = {
  value: string;
  field: string;
  onChange: (field: string, value: unknown) => void;
  /** Origin for fetching /__hosanna-pkg-assets.json (Vite dev); no completions if null */
  baseOrigin: string | null;
};

const MAX_VISIBLE_ITEMS = 80;

const PkgPathInput: FC<PkgPathInputProps> = ({ value, field, onChange, baseOrigin }) => {
  const [inputValue, setInputValue] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const manifest = usePkgAssetsStore((s) =>
    s.cachedOrigin === baseOrigin ? s.manifest : null,
  );
  const isLoading = usePkgAssetsStore((s) =>
    s.cachedOrigin === baseOrigin ? s.isLoading : false,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const commitRef = useRef(value);

  const commitValue = useCallback(
    (val: string) => {
      commitRef.current = val;
      onChange(field, val);
    },
    [field, onChange],
  );

  useEffect(() => {
    if (value !== commitRef.current) {
      setInputValue(value);
      commitRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    if (baseOrigin) {
      fetchPkgAssetsIfNeeded(baseOrigin);
    }
  }, [baseOrigin]);

  const paths = useMemo(() => manifest?.paths ?? [], [manifest]);

  const filtered = useMemo(() => {
    if (!baseOrigin || paths.length === 0) return [];
    const q = inputValue.trim().toLowerCase();
    if (!q) return paths.slice(0, MAX_VISIBLE_ITEMS);
    return paths.filter((p) => p.toLowerCase().includes(q)).slice(0, MAX_VISIBLE_ITEMS);
  }, [paths, inputValue, baseOrigin]);

  const handleFocus = () => {
    if (baseOrigin) {
      fetchPkgAssetsIfNeeded(baseOrigin);
    }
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
      if (e.key === 'ArrowDown' && baseOrigin && filtered.length > 0) {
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
          handleSelect(filtered[highlightIndex]);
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
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [highlightIndex]);

  /** One shared horizontal scroll for the whole list; keep the right (filename) edge in view when results change */
  useEffect(() => {
    const sc = listScrollRef.current;
    if (!sc || !isOpen) return;
    requestAnimationFrame(() => {
      sc.scrollLeft = Math.max(0, sc.scrollWidth - sc.clientWidth);
    });
  }, [isOpen, filtered]);

  if (!baseOrigin) {
    return (
      <CustomInput
        key={`${field}-${value}`}
        value={String(value)}
        onChange={(v) => onChange(field, v)}
      />
    );
  }

  const showLoading = isLoading || (manifest && !manifest.ready && paths.length === 0);

  return (
    <div ref={containerRef} className="relative w-full min-w-0 max-w-full">
      <input
        ref={inputRef}
        type="text"
        className="w-full min-w-0 max-w-full overflow-x-auto p-1 text-left text-gray-100 bg-transparent outline-none focus:bg-gray-700 cursor-text [scrollbar-width:thin]"
        value={inputValue}
        aria-label={`pkg path for ${field}`}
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
          ref={listScrollRef}
          className="absolute left-0 top-full z-[200] max-h-60 w-full max-w-[min(100%,42rem)] min-w-[min(100%,280px)] overflow-x-auto overflow-y-auto rounded border border-gray-600 bg-gray-800 shadow-lg [scrollbar-width:thin]"
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul ref={listRef} className="w-max min-w-full">
            {showLoading && (
              <li className="px-2 py-1 text-sm text-gray-500 italic">Loading asset list…</li>
            )}
            {!showLoading && filtered.length === 0 && (
              <li className="px-2 py-1 text-sm text-gray-500 italic">No matching pkg paths</li>
            )}
            {filtered.map((item, idx) => (
              <li
                key={item}
                title={item}
                className={`min-h-[1.5rem] cursor-pointer whitespace-nowrap px-2 py-1 text-left font-mono text-sm ${
                  idx === highlightIndex ? 'bg-cyan-700 text-white' : 'text-gray-200 hover:bg-gray-700'
                }`}
                onMouseDown={() => handleSelect(item)}
                onMouseEnter={() => setHighlightIndex(idx)}
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default PkgPathInput;
