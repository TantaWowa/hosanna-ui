import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import CollectionViewTreeComponent from './CollectionViewTreeComponent';
import { useCollectionViewsStore } from '../../store/collectionViews-store';
import { useLoadingStore } from '../../store/loading-store';
import * as socketUtils from '../../utils/socketUtils';

// Mock the stores
vi.mock('../../store/collectionViews-store', () => ({
  useCollectionViewsStore: vi.fn(),
}));

vi.mock('../../store/loading-store', () => ({
  useLoadingStore: vi.fn(),
}));

// Mock socket utils
vi.mock('../../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
  isWebSocketConnected: vi.fn(),
}));

// Mock hooks
vi.mock('../../hooks/useTreeAutoScroll', () => ({
  useTreeAutoScroll: vi.fn(),
}));

vi.mock('../../hooks/useSearchNavigation', () => ({
  useSearchNavigation: vi.fn(() => ({
    totalResults: 0,
    currentResultIndex: 0,
    onNavigate: vi.fn(),
  })),
}));

// Mock child components
vi.mock('./CVElementTree', () => ({
  default: () => <div data-testid="cv-element-tree">CV Element Tree</div>,
}));

vi.mock('../../components/shared/SearchInput', () => ({
  default: ({ onChange }: { onChange: (v: string) => void }) => (
    <input data-testid="search-input" onChange={(e) => onChange(e.target.value)} />
  ),
}));

describe('CollectionViewTreeComponent', () => {
  const mockSetIsLoading = vi.fn();
  const mockSetSelectedId = vi.fn();
  const mockSetSelectedHid = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    
    (useCollectionViewsStore as unknown as ReturnType<typeof vi.fn>).mockImplementation((selector) => {
      const state = {
        collectionViews: [{ id: 'cv1' }],
        selectedId: null,
        selectedHid: null,
        setSelectedId: mockSetSelectedId,
        setSelectedHid: mockSetSelectedHid,
      };
      return selector(state);
    });
    
    (useLoadingStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      isLoading: false,
      setIsLoading: mockSetIsLoading,
    });
    
    (socketUtils.isWebSocketConnected as ReturnType<typeof vi.fn>).mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('renders the component', () => {
    render(<CollectionViewTreeComponent />);

    expect(screen.getByTestId('cv-element-tree')).toBeInTheDocument();
  });

  it('fetches data on mount', () => {
    render(<CollectionViewTreeComponent />);

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledWith('GetCollectionView');
  });

  it('has auto-update toggle', () => {
    render(<CollectionViewTreeComponent />);

    const toggle = screen.getByTestId('auto-refresh-toggle');
    expect(toggle).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  it('enables auto-update and fetches data periodically', () => {
    render(<CollectionViewTreeComponent />);

    const toggle = screen.getByTestId('auto-refresh-toggle');
    
    // Clear the initial fetch call
    vi.clearAllMocks();

    // Enable auto-update
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    // Advance timer by 1 second
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledWith('GetCollectionView');

    // Advance timer by another second
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledTimes(2);
  });

  it('has update tree button', () => {
    render(<CollectionViewTreeComponent />);

    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('↻')).toBeInTheDocument();
  });

  it('renders CV element tree', () => {
    render(<CollectionViewTreeComponent />);

    expect(screen.getByTestId('cv-element-tree')).toBeInTheDocument();
  });
});
