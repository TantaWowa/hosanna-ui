import { render, screen, fireEvent, act } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import InstancePoolContent, {
  getSortedFilteredInstancePoolClassNames,
  matchesInstancePoolClassFilter,
} from './index';
import { useInstancePoolStore } from '../../store/instance-pool-store';
import * as socketUtils from '../../utils/socketUtils';
import * as highlighter from '../../utils/highlighter';

vi.mock('../../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
  isWebSocketConnected: vi.fn().mockReturnValue(true),
}));

vi.mock('../../utils/highlighter', () => ({
  highlightElementById: vi.fn(),
  stopHighlighting: vi.fn(),
}));

describe('InstancePoolContent', () => {
  const mockProperties = [
    { key: 'ButtonCell', value: '5 / 10' },
    { key: 'LabelCell', value: '3 / 8' },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    useInstancePoolStore.setState({
      properties: mockProperties,
      instancePool: null,
      nodePool: null,
      fragmentDangling: [],
      poolPanelMode: 'instance',
      showDanglingOnly: false,
      expandedGroupKeys: {},
      fragmentSectionOpen: true,
      autoUpdate: false,
      propertySheetKind: null,
      propertySheetSelectedId: null,
      propertySheetPoolRow: null,
    });
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders instance pool properties (legacy flat list)', () => {
    render(<InstancePoolContent />);

    expect(screen.getByText('ButtonCell')).toBeInTheDocument();
    expect(screen.getByText('5 / 10')).toBeInTheDocument();
    expect(screen.getByText('LabelCell')).toBeInTheDocument();
    expect(screen.getByText('3 / 8')).toBeInTheDocument();
  });

  it('fetches data on mount', () => {
    render(<InstancePoolContent />);

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledWith('GetInstancePool');
  });

  it('shows loading state when properties is null and no rich data', () => {
    useInstancePoolStore.setState({
      properties: null,
      instancePool: null,
      nodePool: null,
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('shows empty state when no properties and no rich data', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: null,
      nodePool: null,
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    expect(screen.getByText('No instance pool data available')).toBeInTheDocument();
  });

  it('has manual refresh button that fetches data', () => {
    render(<InstancePoolContent />);

    const refreshButton = screen.getByText('↻ Refresh');
    expect(refreshButton).toBeInTheDocument();

    vi.clearAllMocks();

    fireEvent.click(refreshButton);

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledWith('GetInstancePool');
  });

  it('has auto-update toggle', () => {
    render(<InstancePoolContent />);

    const autoCb = screen.getByLabelText(/Auto-update/i);
    expect(autoCb).toBeInTheDocument();
    expect(autoCb).not.toBeChecked();
  });

  it('enables auto-update and fetches data periodically', () => {
    render(<InstancePoolContent />);

    const autoCb = screen.getByLabelText(/Auto-update/i);

    vi.clearAllMocks();

    fireEvent.click(autoCb);
    expect(autoCb).toBeChecked();

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(socketUtils.sendMessageToServer).toHaveBeenCalledWith('GetInstancePool');
  });

  it('stops auto-update when toggle is turned off', () => {
    render(<InstancePoolContent />);

    const autoCb = screen.getByLabelText(/Auto-update/i);

    fireEvent.click(autoCb);
    expect(autoCb).toBeChecked();

    fireEvent.click(autoCb);
    expect(autoCb).not.toBeChecked();

    vi.clearAllMocks();
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(socketUtils.sendMessageToServer).not.toHaveBeenCalled();
  });

  it('renders rich instance pool data and pool mode toggle', () => {
    useInstancePoolStore.setState({
      properties: [{ key: 'X', value: 'y' }],
      instancePool: {
        counts: { ButtonCell: { free: 2, total: 5 } },
        inUseSnapshot: {
          ButtonCell: [
            {
              key: 'k1',
              className: 'ButtonCell',
              _hid: 'hs-1',
              isDangling: false,
            },
          ],
        },
        danglingInstances: [],
      },
      nodePool: {
        counts: {
          total: 10,
          availableNodesById: { Group: 3 },
          createdNodesById: { Group: 5 },
        },
        inUseSnapshot: {},
        danglingNodes: [],
      },
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    expect(screen.getByText('Instance pool')).toBeInTheDocument();
    expect(screen.getByText('Node pool')).toBeInTheDocument();
    expect(screen.getByTestId('instance-pool-sort')).toBeInTheDocument();
    expect(screen.getByTestId('instance-pool-filter')).toBeInTheDocument();
    expect(screen.getByText('ButtonCell')).toBeInTheDocument();
  });

  it('filters instance pool classes by name', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: {
        counts: {
          Alpha: { free: 0, total: 1 },
          Beta: { free: 0, total: 1 },
        },
        inUseSnapshot: {},
        danglingInstances: [],
      },
      nodePool: null,
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('instance-pool-filter'), { target: { value: 'alp' } });

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
  });

  it('filters instance pool classes with * wildcard (case-insensitive)', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: {
        counts: {
          ButtonViewStruct: { free: 0, total: 1 },
          LabelView: { free: 0, total: 1 },
        },
        inUseSnapshot: {},
        danglingInstances: [],
      },
      nodePool: null,
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    fireEvent.change(screen.getByTestId('instance-pool-filter'), { target: { value: 'B*struct' } });

    expect(screen.getByText('ButtonViewStruct')).toBeInTheDocument();
    expect(screen.queryByText('LabelView')).not.toBeInTheDocument();
  });

  it('calls highlight on instance row hover when _hid present', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: {
        counts: { ButtonCell: { free: 0, total: 1 } },
        inUseSnapshot: {
          ButtonCell: [
            {
              key: 'k1',
              className: 'ButtonCell',
              _hid: 'hs-hover',
              isDangling: false,
            },
          ],
        },
        danglingInstances: [],
      },
      nodePool: null,
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    fireEvent.click(screen.getAllByText('ButtonCell')[0]);
    const row = screen.getByTestId('instance-pool-row');
    fireEvent.mouseEnter(row);
    expect(highlighter.highlightElementById).toHaveBeenCalledWith('hs-hover', 'HS', 100, { force: true });
    fireEvent.mouseLeave(row);
    expect(highlighter.stopHighlighting).toHaveBeenCalledWith({ force: true });
  });

  it('renders fragment checkout groups with SG row hover highlight', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: {
        counts: { X: { free: 0, total: 0 } },
        inUseSnapshot: {},
        danglingInstances: [],
      },
      nodePool: null,
      fragmentDangling: [
        {
          id: 'frag-root-id',
          styleKey: 'cells.hero',
          _hid: 'sg-frag-1',
          parentId: 'fragmentHolder',
          parentSubtype: 'Group',
          parentIsHolder: true,
          isDangling: true,
          danglingReason: 'Fragment view still under fragmentHolder (not attached to row container)',
        },
      ],
      fragmentSectionOpen: true,
    });

    render(<InstancePoolContent />);

    expect(screen.getByText(/Fragments \(checked out\)/)).toBeInTheDocument();
    expect(screen.getByText('cells.hero')).toBeInTheDocument();

    fireEvent.click(screen.getByText('cells.hero'));
    const fragRow = screen.getByTestId('fragment-pool-row');
    fireEvent.mouseEnter(fragRow);
    expect(highlighter.highlightElementById).toHaveBeenCalledWith('sg-frag-1', 'SG', 100, {
      force: true,
    });
    fireEvent.mouseLeave(fragRow);
    expect(highlighter.stopHighlighting).toHaveBeenCalledWith({ force: true });
  });

  it('calls highlight on node pool row hover with force (matches instance pool)', () => {
    useInstancePoolStore.setState({
      properties: [],
      instancePool: {
        counts: { X: { free: 0, total: 0 } },
        inUseSnapshot: {},
        danglingInstances: [],
      },
      nodePool: {
        counts: {
          total: 1,
          availableNodesById: { Group: 0 },
          createdNodesById: { Group: 1 },
        },
        inUseSnapshot: {
          Group: [
            {
              key: 'nk1',
              subtype: 'Group',
              id: 'sg-node-id',
              _hid: 'sg-hid-key',
              isDangling: false,
            },
          ],
        },
        danglingNodes: [],
      },
      poolPanelMode: 'node',
      fragmentDangling: [],
    });

    render(<InstancePoolContent />);

    fireEvent.click(screen.getByText('Group'));
    const row = screen.getByTestId('node-pool-row');
    fireEvent.mouseEnter(row);
    expect(highlighter.highlightElementById).toHaveBeenCalledWith('sg-hid-key', 'SG', 100, {
      force: true,
    });
    fireEvent.mouseLeave(row);
    expect(highlighter.stopHighlighting).toHaveBeenCalledWith({ force: true });
  });
});

describe('matchesInstancePoolClassFilter', () => {
  it('matches B*struct to ButtonViewStruct (case-insensitive)', () => {
    expect(matchesInstancePoolClassFilter('ButtonViewStruct', 'B*struct')).toBe(true);
    expect(matchesInstancePoolClassFilter('buttonviewstruct', 'b*STRUCT')).toBe(true);
  });

  it('rejects when ordered segments do not occur in the name', () => {
    expect(matchesInstancePoolClassFilter('StructButton', 'B*struct')).toBe(false);
  });

  it('treats *-only pattern as match-all', () => {
    expect(matchesInstancePoolClassFilter('Foo', '*')).toBe(true);
    expect(matchesInstancePoolClassFilter('Foo', '**')).toBe(true);
  });
});

describe('getSortedFilteredInstancePoolClassNames (used sort)', () => {
  const counts = {
    LowUsed: { free: 5, total: 10 },
    HighUsed: { free: 0, total: 20 },
  };

  it('orders by in-use count descending', () => {
    const names = getSortedFilteredInstancePoolClassNames(counts, 'used-desc', '');
    expect(names).toEqual(['HighUsed', 'LowUsed']);
  });

  it('orders by in-use count ascending', () => {
    const names = getSortedFilteredInstancePoolClassNames(counts, 'used-asc', '');
    expect(names).toEqual(['LowUsed', 'HighUsed']);
  });
});
