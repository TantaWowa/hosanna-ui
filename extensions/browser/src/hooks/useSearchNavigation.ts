import { useCallback, useMemo, useState } from 'react';

export interface SearchResult {
  id: string;
  hid?: string;
  key?: string;
}

export interface SearchOptions {
  matchWholeWord?: boolean;
}

export interface UseSearchNavigationProps<T> {
  searchQuery: string;
  data: T | null;
  findMatches: (data: T, query: string, options?: SearchOptions) => SearchResult[];
  onNavigate: (result: SearchResult) => void;
  matchWholeWord?: boolean;
}

export interface UseSearchNavigationResult {
  totalResults: number;
  currentResultIndex: number;
  onNavigate: (direction: 'prev' | 'next') => void;
}

export const useSearchNavigation = <T>({
  searchQuery,
  data,
  findMatches,
  onNavigate,
  matchWholeWord = false,
}: UseSearchNavigationProps<T>): UseSearchNavigationResult => {
  const [currentResultIndex, setCurrentResultIndex] = useState(0);

  const matches = useMemo(() => {
    return data && searchQuery
      ? findMatches(data, searchQuery, { matchWholeWord })
      : [];
  }, [data, searchQuery, findMatches, matchWholeWord]);

  const totalResults = matches.length;

  const handleNavigate = useCallback(
    (direction: 'prev' | 'next') => {
      if (totalResults === 0) return;

      let newIndex;
      if (direction === 'next') {
        newIndex = (currentResultIndex + 1) % totalResults;
      } else {
        newIndex = currentResultIndex === 0 ? totalResults - 1 : currentResultIndex - 1;
      }

      setCurrentResultIndex(newIndex);
      onNavigate(matches[newIndex]);
    },
    [currentResultIndex, totalResults, matches, onNavigate]
  );

  return {
    totalResults,
    currentResultIndex,
    onNavigate: handleNavigate,
  };
};
