import { describe, it, expect } from 'vitest';
import { getAppStructure, getReferenceWarnings } from './remote-debug-context';
import type { BaseView } from '../../views/lib/BaseView';
import type { ViewState } from '../../views/lib/view-api';

describe('getAppStructure', () => {
  it('prefers TabController containing focused view over outer springboard root', () => {
    const springboardRoot = {
      viewData: [{ title: 'Sample Apps', buttons: [{ label: 'Hosanna Channel' }] }],
      selectedSectionIndex: 0,
      parent: undefined as BaseView<ViewState> | undefined,
    } as unknown as BaseView<ViewState>;

    const tabController = {
      selectTab: () => {},
      currentView: null,
      tabs: [
        { id: 'movies', label: 'Movies' },
        { id: 'tv', label: 'TV Shows' },
      ],
      selectedTab: 'movies',
      parent: springboardRoot,
    } as unknown as BaseView<ViewState>;

    const focusedLeaf = {
      id: 'collectionCell',
      parent: tabController,
    } as unknown as BaseView<ViewState>;

    const result = getAppStructure({ rootView: springboardRoot }, { focusedView: focusedLeaf });

    expect(result.appType).toBe('tabController');
    expect(result.tabs?.length).toBe(2);
    expect(result.tabs?.find(t => t.id === 'movies')?.isSelected).toBe(true);
    expect(result.springboard).toBeUndefined();
  });

  it('still returns springboard when focus is not under a TabController', () => {
    const springboardRoot = {
      viewData: [{ title: 'Sample Apps', buttons: [{ label: 'Hosanna Channel' }] }],
      selectedSectionIndex: 0,
      parent: undefined,
    } as unknown as BaseView<ViewState>;

    const focusedOnRig = {
      id: 'rigButton',
      state: { text: 'Hosanna Channel' },
      parent: springboardRoot,
    } as unknown as BaseView<ViewState>;

    const result = getAppStructure({ rootView: springboardRoot }, { focusedView: focusedOnRig });

    expect(result.appType).toBe('springboard');
    expect(result.springboard?.sections[0]?.buttons[0]?.label).toBe('Hosanna Channel');
  });
});

describe('getReferenceWarnings', () => {
  function collectionViewWithRows(rows: Array<{
    container?: { _hid?: string };
    isSticky?: boolean;
    rowIndex?: number;
  }>): BaseView<ViewState> {
    return {
      id: 'collectionView',
      _hid: 'collection-view-hid',
      container: { _hid: 'scrolling-container-hid' },
      stickyRowsContainer: { _hid: 'sticky-container-hid' },
      rows,
      children: [],
    } as unknown as BaseView<ViewState>;
  }

  it('accepts sticky rows that are correctly reparented to the sticky container', () => {
    const collectionView = collectionViewWithRows([
      {
        container: { _hid: 'scrolling-container-hid' },
        isSticky: false,
        rowIndex: 0,
      },
      {
        container: { _hid: 'sticky-container-hid' },
        isSticky: true,
        rowIndex: 1,
      },
    ]);

    expect(getReferenceWarnings({ rootView: collectionView })).toEqual({
      hasIssues: false,
      viewIssues: [],
      cvIssues: [],
      summary: 'No reference issues detected',
    });
  });

  it('reports a sticky row that still points at the scrolling container', () => {
    const collectionView = collectionViewWithRows([
      {
        container: { _hid: 'scrolling-container-hid' },
        isSticky: true,
        rowIndex: 7,
      },
    ]);

    const warnings = getReferenceWarnings({ rootView: collectionView });

    expect(warnings.hasIssues).toBe(true);
    expect(warnings.cvIssues).toHaveLength(1);
    expect(warnings.cvIssues[0]).toMatchObject({
      _hid: 'collection-view-hid',
      id: 'collectionView',
      staleRowCount: 1,
      staleRowIndices: [0],
    });
    expect(warnings.cvIssues[0].issues[0]).toContain(
      'actual scrolling-container-hid, expected sticky container sticky-container-hid',
    );
  });

  it('reports a non-sticky row that still points at the sticky container', () => {
    const collectionView = collectionViewWithRows([
      {
        container: { _hid: 'sticky-container-hid' },
        isSticky: false,
        rowIndex: 9,
      },
    ]);

    const warnings = getReferenceWarnings({ rootView: collectionView });

    expect(warnings.hasIssues).toBe(true);
    expect(warnings.cvIssues[0].staleRowIndices).toEqual([0]);
    expect(warnings.cvIssues[0].issues[0]).toContain(
      'actual sticky-container-hid, expected scrolling container scrolling-container-hid',
    );
  });
});
