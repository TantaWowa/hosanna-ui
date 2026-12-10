import { useEffect, useState, type FC } from 'react';
import { useDebounce } from '../../hooks/useDebounce';

type SearchInputProps = {
  onChange: (value: string) => void;
  totalResults?: number;
  currentResultIndex?: number;
  onNavigate?: (direction: 'prev' | 'next') => void;
  matchWholeWord?: boolean;
  onMatchWholeWordChange?: (checked: boolean) => void;
};

const SearchInput: FC<SearchInputProps> = ({
  onChange,
  totalResults,
  currentResultIndex,
  onNavigate,
  matchWholeWord = false,
  onMatchWholeWordChange,
}) => {
  const [searchValue, setSearchValue] = useState('');
  const debouncedValue = useDebounce(searchValue, 500);

  useEffect(() => {
    onChange(debouncedValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue]);

  const showNavigation = totalResults !== undefined && currentResultIndex !== undefined && onNavigate;

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between">
        <div className="relative w-full">
          <input
            type="text"
            placeholder="Search"
            value={searchValue}
            className="p-1 pr-8 text-gray-100 focus:bg-gray-700 focus:text-gray-100 border border-gray-400 rounded-md w-full focus:outline-2 focus:outline-gray-500 text-md"
            onChange={(e) => setSearchValue(e.target.value)}
          />
          {searchValue && (
            <button
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 cursor-pointer text-md"
              onClick={() => setSearchValue('')}
            >
              ✕
            </button>
          )}
        </div>
      </div>
      {onMatchWholeWordChange && (
        <label className="flex items-center gap-2 mt-2 text-sm text-gray-300 cursor-pointer">
          <input
            type="checkbox"
            checked={matchWholeWord}
            onChange={(e) => onMatchWholeWordChange(e.target.checked)}
            className="rounded border-gray-500 bg-gray-700 text-cyan-500 focus:ring-cyan-500"
          />
          Match whole word
        </label>
      )}
      {showNavigation && totalResults > 0 && (
        <div className="flex items-center justify-between mt-2">
          <span className="text-sm text-gray-300 bg-cyan-500/10 border border-gray-400 rounded-md px-2 py-1">
            {currentResultIndex + 1} / {totalResults}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => onNavigate('prev')}
              className="bg-gray-800/65 px-2 py-1 text-gray-100 border border-gray-400 hover:bg-cyan-500/10 hover:text-cyan-200 rounded-md cursor-pointer text-sm transition-all duration-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              disabled={totalResults === 0}
              title="Previous result"
            >
              ↑
            </button>
            <button
              onClick={() => onNavigate('next')}
               className="bg-gray-800/65 px-2 py-1 text-gray-100 border border-gray-400 hover:bg-cyan-500/10 hover:text-cyan-200 rounded-md cursor-pointer text-sm transition-all duration-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              disabled={totalResults === 0}
              title="Next result"
            >
              ↓
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchInput;
