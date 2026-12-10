import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  captureRuntimeState,
  createBareCollectionView,
  createRealCollection,
  GridRow,
  HorizontalRow,
  prepareContractRuntime,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import { createHybridStickyRows, hybridStickyStrategies, hybridStickyTabs } from './sticky-rows-hybrid-long-press.fixture';

const candidate = readCandidateRigArtifact('sticky-rows-hybrid-long-press-rig');
beforeAll(prepareContractRuntime);

const hybridHeaderSettings = {
  cellSize: [320, 180], spacing: 40, viewportWidth: 1920, floatingFocusAreaWidth: 1920,
  contentOffset: [208, 0], height: 203, screenPosition: [0, 99],
  headerSettings: { headerAppearance: 'none' },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'floating' },
} as const;
const hybridContentSettings = {
  cellSize: [320, 180], spacing: 40, viewportWidth: 1920, floatingFocusAreaWidth: 1920,
  contentOffset: [208, 0], height: 900, screenPosition: [0, 99],
  headerSettings: { headerAppearance: 'none' },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'floating' },
} as const;

function createExecutableHybridRig(
  strategy: (typeof hybridStickyStrategies)[number],
  selectedTabIndex: number,
) {
  const fixture = createHybridStickyRows();
  const { collectionView, rows } = createRealCollection(strategy, fixture.map((row, index) => ({
    id: row.id,
    itemCount: row.items.length,
    rowClass: index > 0 && index % 2 === 1 ? GridRow : HorizontalRow,
    settings: index === 0
      ? hybridHeaderSettings
      : {
        ...hybridContentSettings,
        height: index % 2 === 1 ? 900 : 350,
      },
  })));
  collectionView.rowSpacing = 21;
  collectionView.floatingFocusAreaHeight = 1020;
  collectionView.viewportHeight = 1020;
  rows.forEach((row, index) => {
    row.isHidden = index > 0 && index !== selectedTabIndex + 1;
    row.isFocusable = !row.isHidden;
  });
  const header = rows[0];
  header.sectionHeader = true;
  collectionView.hasStickyRows = true;
  header.isSticky = true;
  header.focusedIndex = selectedTabIndex;
  header.layout.focusedIndex = selectedTabIndex;
  collectionView.stickyRows = [header];
  collectionView.getStickyRows = () => [header];
  collectionView.buildExpectedHeaderChain = (row: { index: number }) =>
    row.index === selectedTabIndex + 1 ? [header] : [];
  collectionView.focusedIndices = [0, selectedTabIndex];
  collectionView.targetIndices = [0, selectedTabIndex];
  collectionView.invalidateRowLayout(0, true);
  return { collectionView, rows };
}

describe('HUMAN-MAINTAINED executable contract: CollectionViewStickyRowsHybridLongPressRig', () => {
  it('owns the source five-row fixture with stable 50-item content IDs', () => {
    const rows = createHybridStickyRows();
    expect(rows.map((row) => [row.id, row.settingsKey, row.items.length])).toEqual([
      ['1-header', 'rows.tabsHeaderStickyRowsRig', 4],
      ['supplements', 'rows.gridTabsContentStickyRowsRig', 50],
      ['collections', 'rows.horizontalTabsContentStickyRowsRig', 50],
      ['categories', 'rows.gridTabsContentStickyRowsRig', 50],
      ['related', 'rows.horizontalTabsContentStickyRowsRig', 50],
    ]);
  });

  it('owns every tab and vertical-strategy candidate with settled trajectories', () => {
    expect(candidate.schemaVersion).toBe(4);
    expect(candidate.fixture).toBe('sticky-rows-hybrid-long-press');
    expect(candidate.scenarios).toHaveLength(579);
    const keys = candidate.scenarios.map((scenario) =>
      `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    expect(Object.fromEntries(hybridStickyStrategies.map((strategy) => [
      strategy,
      candidate.scenarios.filter((scenario) => scenario.strategy === strategy).length,
    ]))).toEqual({ floating: 193, fixed: 193, hybrid: 193 });
    for (const strategy of hybridStickyStrategies) {
      for (const tab of hybridStickyTabs) {
        const scenarios = candidate.scenarios.filter((scenario) =>
          scenario.strategy === strategy && scenario.variant === tab);
        expect(scenarios.some((scenario) => scenario.scenario === 'initial')).toBe(true);
        expect(scenarios.find((scenario) => scenario.scenario === 'long-press-down')?.trajectory?.length)
          .toBeGreaterThan(1);
        expect(scenarios.some((scenario) => scenario.scenario.startsWith('single-down-'))).toBe(true);
        expect(scenarios.some((scenario) => scenario.scenario.startsWith('horizontal-'))).toBe(true);
      }
    }
  });

  it.each(hybridStickyStrategies)('%s reconciles the real sticky-header state', (strategy) => {
    const collectionView = createBareCollectionView(strategy);
    const scrolling = { appendChild: vi.fn() };
    const sticky = { appendChild: vi.fn() };
    collectionView.container = scrolling;
    collectionView.stickyRowsContainer = sticky;
    const row = {
      id: '1-header', isSticky: false, isOnScreen: true, container: scrolling,
      screenYPosition: 0, renderedListPosition: 0, render: vi.fn(),
      layout: {
        headerFragment: { view: { id: 'header' } },
        renderedCells: [{ viewFragment: { view: { id: 'cell' } } }],
      },
    };
    collectionView.reconcileStickyRows([row]);
    expect(collectionView.stickyRows).toEqual([row]);
    expect(row.isSticky).toBe(true);
    collectionView.reconcileStickyRows([]);
    expect(row.isSticky).toBe(false);
  });

  it.each(hybridStickyStrategies)(
    '%s restores the dependent row origin when moving upward into its already-sticky header',
    (strategy) => {
      const collectionView = createBareCollectionView(strategy);
      const stickyHeader = {
        _hid: 100,
        index: 0,
        isHidden: false,
        isSticky: true,
        sectionHeader: true,
        screenYPosition: 99,
        layout: {
          getVerticalCorrectedPositionForItemIndex: () => 99,
        },
      };
      const dependentRow = {
        _hid: 200,
        index: 1,
        isHidden: false,
        isSticky: false,
        sectionHeader: false,
        screenYPosition: 0,
        layout: {
          getVerticalCorrectedPositionForItemIndex: (itemIndex: number) =>
            itemIndex === 0 ? 417 : 900 + itemIndex * 100,
        },
      };
      collectionView.rows = [stickyHeader, dependentRow];
      collectionView.numberOfItems = 2;
      collectionView.startIndices = [1, 4];
      collectionView.focusedIndices = [1, 4];
      collectionView.targetIndices = [0, 0];
      collectionView.virtualY = 900;
      collectionView.targetVirtualY = 900;
      collectionView.stickyRows = [stickyHeader];
      collectionView.hasStickyRows = true;
      collectionView.getStickyRows = () => [stickyHeader];
      collectionView.getRowForIndex = (index: number) => collectionView.rows[index];
      collectionView.buildExpectedHeaderChain = (row: { _hid: number }) =>
        row._hid === dependentRow._hid ? [stickyHeader] : [];

      const targetVirtualY =
        collectionView.verticalFocusAnimationStrategy.getTargetVirtualYPosition(
          stickyHeader,
          0,
          0,
          -1,
        );

      expect(targetVirtualY).toBe(417);
      expect(targetVirtualY).not.toBe(collectionView.virtualY);
    },
  );

  it.each(hybridStickyStrategies)(
    '%s replays every tab-specific vertical and long-press journey with production rows',
    (strategy) => {
      const signatures: Record<string, unknown> = {};
      for (let tabIndex = 0; tabIndex < hybridStickyTabs.length; tabIndex++) {
        const { collectionView } = createExecutableHybridRig(strategy, tabIndex);
        const traversal: unknown[] = [{ event: 'initial', state: captureRuntimeState(collectionView) }];
        while (collectionView.onKeyPressDown(false, false)) {
          traversal.push({ event: 'down', frames: settleCollectionViewWithTrace(collectionView) });
        }
        while (collectionView.onKeyPressUp(false, false)) {
          traversal.push({ event: 'up', frames: settleCollectionViewWithTrace(collectionView) });
        }

        const { collectionView: longPressCollection } = createExecutableHybridRig(strategy, tabIndex);
        expect(longPressCollection.onKeyPressDown(true, false)).toBe(true);
        const longPress = settleCollectionViewWithTrace(longPressCollection);
        signatures[hybridStickyTabs[tabIndex]] = { traversal, longPress };
      }
      expect(signatures).toMatchSnapshot();
    },
  );
});
