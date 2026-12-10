import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FocusedView from './FocusedView';
import { NavTab } from '../../types/store';

// Simple test to verify the component renders without errors
describe('FocusedView', () => {
  it('should render without crashing', () => {
    // Mock the stores with basic implementations
    vi.mock('../../store/focusManger-store', () => ({
      useFocusManagerStore: () => ({
        focusedView: {
          id: 'test-id',
          hid: 'test-hid',
          name: 'Test Element',
        },
      }),
    }));

    vi.mock('../../store/nav-store', () => ({
      useNavStore: () => ({
        activeTab: NavTab.Hosanna,
      }),
    }));

    vi.mock('../../store/hosanna-store', () => ({
      useHosannaStore: () => ({
        setSelectedId: vi.fn(),
      }),
    }));

    vi.mock('../../store/sgnode-store', () => ({
      useSGNodeStore: () => ({
        setSelectedId: vi.fn(),
      }),
    }));

    const { container } = render(<FocusedView />);
    expect(container).toBeDefined();
  });
});
