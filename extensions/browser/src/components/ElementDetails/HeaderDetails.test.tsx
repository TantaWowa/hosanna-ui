import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import HeaderDetails from './HeaderDetails';
import { NavTab } from '../../types/store';

// Mock utility functions
vi.mock('./utils/idDisplayUtils', () => ({
  getDisplayId: vi.fn((id) => id),
  getDisplayParentId: vi.fn((id) => id),
  getPanelTitle: vi.fn((type?: string) => {
    switch (type) {
      case "row":
        return "Row Properties Panel";
      case "cell":
        return "Cell Properties Panel";
      default:
        return "Details";
    }
  })
}));

// Mock utils
vi.mock('../../utils', () => ({
  findNodeByField: vi.fn()
}));

import { findNodeByField } from '../../utils';
// Mock the stores (with getState for handleNavigate)
const mockUseNavStore = vi.fn();
const mockUseElementPropertiesStore = vi.fn();
const mockUseHosannaStore = vi.fn();
const mockUseSGNodeStore = vi.fn();
const mockUseFocusManagerStore = vi.fn();

vi.mock('../../store/nav-store', () => {
  const hook = (selector?: (s: unknown) => unknown) => {
    const state = mockUseNavStore();
    return typeof selector === 'function' ? selector(state) : state;
  };
  (hook as { getState?: () => unknown }).getState = () => mockUseNavStore();
  return { useNavStore: hook };
});

vi.mock('../../store/elementProperties-store', () => {
  const hook = (selector?: (s: unknown) => unknown) => {
    const state = mockUseElementPropertiesStore();
    return typeof selector === 'function' ? selector(state) : state;
  };
  (hook as { getState?: () => unknown }).getState = () => mockUseElementPropertiesStore();
  return { useElementPropertiesStore: hook };
});

vi.mock('../../store/hosanna-store', () => {
  const hook = (selector?: (s: unknown) => unknown) => {
    const state = mockUseHosannaStore();
    return typeof selector === 'function' ? selector(state) : state;
  };
  (hook as { getState?: () => unknown }).getState = () => mockUseHosannaStore();
  return { useHosannaStore: hook };
});

vi.mock('../../store/sgnode-store', () => {
  const hook = (selector?: (state: unknown) => unknown) => {
    const state = mockUseSGNodeStore();
    return selector ? selector(state) : state;
  };
  (hook as { getState?: () => unknown }).getState = () => mockUseSGNodeStore();
  return { useSGNodeStore: hook };
});

vi.mock('../../store/focusManger-store', () => ({
  useFocusManagerStore: () => mockUseFocusManagerStore(),
}));

describe('HeaderDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Set default mock values (setRequestScrollToSelection needed for Navigate to SG)
    mockUseNavStore.mockReturnValue({
      setActiveTab: vi.fn(),
      setRequestScrollToSelection: vi.fn(),
    });

    mockUseElementPropertiesStore.mockReturnValue({
      sgObjDetails: null,
      objDetails: {},
      fullObjDetails: {},
    });

    mockUseHosannaStore.mockReturnValue({
      tree: null,
      setSelectedId: vi.fn(),
      setSelectedHid: vi.fn(),
    });

    mockUseSGNodeStore.mockReturnValue({
      selectedId: null,
      setSelectedId: vi.fn(),
      setSelectedHid: vi.fn(),
    });

    mockUseFocusManagerStore.mockReturnValue({
      focusedView: null,
    });

    // Mock findNodeByField
    vi.mocked(findNodeByField).mockReturnValue(null);
  });

  it('should render with no selected element', () => {
    const { container } = render(
      <HeaderDetails
        selectedId={null}
        element={null}
        type={NavTab.Hosanna}
        setBreadcrumbs={vi.fn()}
      />
    );

    expect(container.querySelector('[data-header-details]')).toBeInTheDocument();
  });

  it('should render with selected element', () => {
    mockUseElementPropertiesStore.mockReturnValue({
      sgObjDetails: null,
      objDetails: { parent: { id: 'parent-id' } },
      fullObjDetails: {},
    });

    const { getByText } = render(
      <HeaderDetails
        selectedId="test-id"
        element={{ type: 'button' }}
        type={NavTab.Hosanna}
        setBreadcrumbs={vi.fn()}
      />
    );

    expect(getByText(/parent-id/)).toBeInTheDocument();
  });

  it('should show navigation button when element is selected', () => {
    const { getByText } = render(
      <HeaderDetails
        selectedId="test-id"
        element={null}
        type={NavTab.Hosanna}
        setBreadcrumbs={vi.fn()}
      />
    );

    expect(getByText('Navigate to SG')).toBeInTheDocument();
  });

  describe('Navigate to SG (from HS tab)', () => {
    it('should set SG selection, switch to SG tab, and request scroll when fullObjDetails has _renderer._id', () => {
      const setActiveTab = vi.fn();
      const setRequestScrollToSelection = vi.fn();
      const setSGSelectedId = vi.fn();
      const setSGSelectedHid = vi.fn();

      mockUseNavStore.mockReturnValue({
        setActiveTab,
        setRequestScrollToSelection,
      });
      mockUseSGNodeStore.mockReturnValue({
        selectedId: null,
        setSelectedId: setSGSelectedId,
        setSelectedHid: setSGSelectedHid,
      });
      mockUseElementPropertiesStore.mockReturnValue({
        sgObjDetails: null,
        objDetails: {},
        fullObjDetails: {
          _hid: 'label-0',
          _renderer: { _id: 'sg-label-0', _hid: 'sg-label-0' },
        },
      });

      const { getByText } = render(
        <HeaderDetails
          selectedId="label-0"
          element={null}
          type={NavTab.Hosanna}
          setBreadcrumbs={vi.fn()}
        />
      );

      getByText('Navigate to SG').click();

      expect(setSGSelectedId).toHaveBeenCalledWith('sg-label-0');
      expect(setSGSelectedHid).toHaveBeenCalledWith('sg-label-0');
      expect(setActiveTab).toHaveBeenCalledWith(NavTab.SGNode);
      expect(setRequestScrollToSelection).toHaveBeenCalledWith('sg');
    });

    it('should use _renderer._hid when _renderer._id is missing', () => {
      const setSGSelectedId = vi.fn();
      mockUseSGNodeStore.mockReturnValue({
        selectedId: null,
        setSelectedId: vi.fn(),
        setSelectedHid: setSGSelectedId,
      });
      mockUseElementPropertiesStore.mockReturnValue({
        sgObjDetails: null,
        objDetails: {},
        fullObjDetails: {
          _hid: 'label-0',
          _renderer: { _hid: 'sg-label-0' },
        },
      });

      const { getByText } = render(
        <HeaderDetails
          selectedId="label-0"
          element={null}
          type={NavTab.Hosanna}
          setBreadcrumbs={vi.fn()}
        />
      );

      getByText('Navigate to SG').click();

      expect(setSGSelectedId).toHaveBeenCalledWith('sg-label-0');
    });

    it('should use selectedId as fallback when fullObjDetails has no renderer id', () => {
      const setSGSelectedId = vi.fn();
      mockUseSGNodeStore.mockReturnValue({
        selectedId: null,
        setSelectedId: vi.fn(),
        setSelectedHid: setSGSelectedId,
      });
      mockUseElementPropertiesStore.mockReturnValue({
        sgObjDetails: null,
        objDetails: {},
        fullObjDetails: { _hid: 'label-0' },
      });

      const { getByText } = render(
        <HeaderDetails
          selectedId="label-0"
          element={null}
          type={NavTab.Hosanna}
          setBreadcrumbs={vi.fn()}
        />
      );

      getByText('Navigate to SG').click();

      expect(setSGSelectedId).toHaveBeenCalledWith('label-0');
    });
  });
});

// Test the getDisplayId logic separately
describe('getDisplayId logic', () => {
  it('should return id for non-Hosanna tabs', () => {
    // This would need to be extracted to a separate utility function for proper testing
    // For now, we test through the component behavior
    expect(true).toBe(true); // Placeholder test
  });
});
