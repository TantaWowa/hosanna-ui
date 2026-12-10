import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { CollectionViewDSLManager } from '@hs-src/hosanna-list/CollectionViewDSLManager';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  captureRuntimeState,
  createBareCollectionView,
  createRealCollection,
  GridRow,
  HorizontalRow,
  ListRow,
  prepareContractRuntime,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import { createSeasonRows, seasonGroups, seasonStrategies, seasonVariants } from './season-list.fixture';

const candidate = readCandidateRigArtifact('season-list-rig');
beforeAll(prepareContractRuntime);

const seasonRowSettings = {
  cellSize: [320, 180], spacing: 40, viewportWidth: 1920, floatingFocusAreaWidth: 1920,
  contentOffset: [208, 0], height: 350, screenPosition: [0, 99],
  headerSettings: { headerAppearance: 'none' },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'floating' },
} as const;

function createExecutableSeasonRig(
  strategy: (typeof seasonStrategies)[number],
  variant: (typeof seasonVariants)[number][0],
) {
  const fixture = createSeasonRows();
  const gridRows = new Set([3, 5, 6]);
  const listRows = new Set([4, 7, 8, 9]);
  const heights = [120, 350, 203, 900, 203, 500, 500, 500, 500, 220];
  const { collectionView, rows } = createRealCollection(strategy, fixture.map((row, index) => ({
    id: row.id,
    itemCount: row.items.length,
    rowClass: gridRows.has(index) ? GridRow : listRows.has(index) ? ListRow : HorizontalRow,
    settings: { ...seasonRowSettings, height: heights[index] },
  })));
  const visible = new Set([0, 1, 2]);
  if (variant === 'films') visible.add(3);
  if (variant.startsWith('seasons-')) {
    visible.add(4);
    visible.add(variant === 'seasons-season-1' ? 7 : variant === 'seasons-season-2' ? 8 : 9);
  }
  if (variant === 'related') visible.add(5);
  if (variant === 'categories') visible.add(6);
  rows.forEach((row, index) => {
    row.isHidden = variant === 'empty' || !visible.has(index);
    row.isFocusable = !row.isHidden && fixture[index].items.length > 0;
  });
  const mainHeader = rows[2];
  const secondaryHeader = rows[4];
  mainHeader.sectionHeader = true;
  secondaryHeader.sectionHeader = true;
  collectionView.hasStickyRows = true;
  mainHeader.isSticky = variant !== 'empty';
  secondaryHeader.isSticky = variant.startsWith('seasons-');
  collectionView.stickyRows = variant === 'empty'
    ? []
    : variant.startsWith('seasons-') ? [mainHeader, secondaryHeader] : [mainHeader];
  collectionView.getStickyRows = () => collectionView.stickyRows;
  collectionView.buildExpectedHeaderChain = (row: { index: number }) => {
    if (row.index >= 7) return [mainHeader, secondaryHeader];
    if (row.index >= 3) return [mainHeader];
    return [];
  };
  const focus = seasonVariants.find(([name]) => name === variant)?.[1] ?? [0, 0];
  collectionView.focusedIndices = [...focus];
  collectionView.targetIndices = [...focus];
  if (rows[focus[0]]) {
    rows[focus[0]].focusedIndex = focus[1];
    rows[focus[0]].layout.focusedIndex = focus[1];
  }
  collectionView.rowSpacing = 12;
  collectionView.floatingFocusAreaHeight = 990;
  collectionView.viewportHeight = 990;
  collectionView.invalidateRowLayout(0, true);
  return collectionView;
}

describe('HUMAN-MAINTAINED executable contract: SeasonListRig', () => {
  it('owns the complete deterministic nested-tab fixture', () => {
    expect(createSeasonRows().map((row) => [row.id, row.settingsKey, row.items.length])).toEqual([
      ['hero', 'rows.hero', 0], ['row-featured-movies', 'rows.largeCard', 6],
      ['row-tabs', 'rows.tabsHeaderMain', 4], ['row-films', 'rows.tabsContentMain', 16],
      ['row-seasons', 'rows.tabsHeaderSecondary', 3],
      ['row-related-collections', 'rows.tabsContentMain', 4],
      ['row-categories-with-collection-is-in', 'rows.tabsContentMain', 4],
      ['row-season-1', 'rows.tabsContentSecondary', 4],
      ['row-season-2', 'rows.tabsContentSecondary', 4],
      ['row-season-3', 'rows.tabsContentSecondary', 1],
    ]);
  });

  it('owns every variant/strategy and only settled unique browser checkpoints', () => {
    expect(candidate.schemaVersion).toBe(4);
    expect(candidate.fixture).toBe('season-list');
    expect(candidate.scenarios).toHaveLength(264);
    const keys = candidate.scenarios.map((scenario) =>
      `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    expect(Object.fromEntries(seasonStrategies.map((strategy) => [
      strategy,
      candidate.scenarios.filter((scenario) => scenario.strategy === strategy).length,
    ]))).toEqual({ floating: 88, fixed: 88, hybrid: 88 });
    for (const strategy of seasonStrategies) {
      for (const [variant, focus] of seasonVariants) {
        const initial = candidate.scenarios.find((scenario) =>
          scenario.strategy === strategy && scenario.variant === variant && scenario.scenario === 'initial');
        expect(initial, `${strategy}/${variant}`).toBeDefined();
        expect(initial?.focusedIndices).toEqual(focus);
      }
    }
  });

  it.each(seasonStrategies)('%s switches all main and dependent tabs through production data-source logic and relayout', (strategy) => {
    const fixture = createSeasonRows();
    const collectionView = createBareCollectionView(strategy);
    const rows: any[] = fixture.map((content, index) => ({
      index, id: content.id, content, isHidden: index > 3, isFocusable: content.items.length > 0,
      isOnScreen: true, isSticky: false, canPeekInto: false, peekAheadHeight: 0,
      screenYPosition: 0, renderedListPosition: index * 171,
      getHeight: () => rows[index].isHidden ? 0 : 159,
      getFloatingFocusAreaHeight: () => 96,
      getFocusInfo: (itemIndex: number) => ({
        rowIndex: index, itemIndex, offset: [0, index * 171], size: [384, 96],
        imageUri: '', color: '#fff', feedbackOffsets: [0, 0, 0, 0], targetTranslation: [0, index * 171],
      }),
      getCellForIndex: () => ({
        focusable: true, applyViewStatus: vi.fn(), applyScale: vi.fn(), row: { selectedIndex: -1 },
      }),
      jumpToItemIndex: vi.fn(), onEnterScreen: vi.fn(), onExitScreen: vi.fn(), render: vi.fn(),
      layout: {
        focusedIndex: 0, numberOfItems: content.items.length,
        getVerticalCorrectedPositionForItemIndex: () => index * 171,
        getVerticalTopEdgePositionForItemIndex: () => index * 171,
      },
    }));
    const dataSource = new CollectionViewDataSource(fixture as any);
    dataSource.setCollectionView(collectionView);
    dataSource.onDataSourceChanged((changes) => collectionView.onDataSourceChanged(changes));
    collectionView._dataSource = dataSource;
    collectionView.rows = rows;
    collectionView.numberOfItems = rows.length;
    collectionView.firstVisibleRow = 0;
    collectionView.lastVisibleRow = rows.length - 1;
    collectionView.rowSpacing = 12;
    rows[2].tabGroupSelector = true;
    rows[2].tabGroupName = seasonGroups.main;
    rows[2].currentSelectedTab = 'row-films';
    rows[4].tabGroupSelector = true;
    rows[4].tabGroupName = seasonGroups.secondary;
    rows[4].currentSelectedTab = 'row-season-1';
    for (const index of [3, 4, 5, 6]) rows[index].parentTabGroupName = seasonGroups.main;
    for (const index of [7, 8, 9]) rows[index].parentTabGroupName = seasonGroups.secondary;

    const manager = new CollectionViewDSLManager() as any;
    const assertRelayout = () => {
      collectionView.invalidateRowLayout(0, true);
      const visible = rows.filter((row) => !row.isHidden);
      expect(visible.map((row) => row.renderedListPosition)).toEqual(
        visible.map((_: unknown, index: number) => index * 171),
      );
    };
    for (let tabIndex = 0; tabIndex < 4; tabIndex++) {
      manager.selectTabByItemId(collectionView, 2, tabIndex, seasonGroups.main);
      expect(rows.slice(3, 7).map((row) => row.isHidden)).toEqual(
        [0, 1, 2, 3].map((index) => index !== tabIndex),
      );
      assertRelayout();
    }
    manager.selectTabByItemId(collectionView, 2, 1, seasonGroups.main);
    for (let tabIndex = 0; tabIndex < 3; tabIndex++) {
      manager.selectTabByItemId(collectionView, 4, tabIndex, seasonGroups.secondary);
      expect(rows.slice(7, 10).map((row) => row.isHidden)).toEqual(
        [0, 1, 2].map((index) => index !== tabIndex),
      );
      assertRelayout();
    }
  });

  it.each(seasonStrategies)('%s reconciles two sticky headers as an ordered production stack', (strategy) => {
    const collectionView = createBareCollectionView(strategy);
    const scrolling = { appendChild: vi.fn() };
    const sticky = { appendChild: vi.fn() };
    collectionView.container = scrolling;
    collectionView.stickyRowsContainer = sticky;
    const makeRow = (id: string) => ({
      id, isSticky: false, isOnScreen: true, container: scrolling,
      screenYPosition: 0, renderedListPosition: 0, render: vi.fn(),
      layout: {
        headerFragment: { view: { id: `${id}-header` } },
        renderedCells: [{ viewFragment: { view: { id: `${id}-cell` } } }],
      },
    });
    const main = makeRow('row-tabs');
    const secondary = makeRow('row-seasons');
    collectionView.reconcileStickyRows([main, secondary]);
    expect(collectionView.stickyRows).toEqual([main, secondary]);
    expect([main.isSticky, secondary.isSticky]).toEqual([true, true]);
    collectionView.reconcileStickyRows([]);
    expect([main.isSticky, secondary.isSticky]).toEqual([false, false]);
  });

  it.each(seasonStrategies)(
    '%s restores nested dependent content when navigating upward through either sticky header',
    (strategy) => {
      const collectionView = createBareCollectionView(strategy);
      const mainHeader = {
        _hid: 10, index: 2, isHidden: false, isSticky: true, sectionHeader: true,
        layout: { getVerticalCorrectedPositionForItemIndex: () => 320 },
      };
      const secondaryHeader = {
        _hid: 20, index: 4, isHidden: false, isSticky: true, sectionHeader: true,
        layout: { getVerticalCorrectedPositionForItemIndex: () => 640 },
      };
      const dependentSeason = {
        _hid: 30, index: 8, isHidden: false, isSticky: false, sectionHeader: false,
        layout: {
          getVerticalCorrectedPositionForItemIndex: (itemIndex: number) =>
            itemIndex === 0 ? 1280 : 1280 + itemIndex * 180,
        },
      };
      collectionView.rows = Array.from({ length: 9 }, (_, index) =>
        index === 2 ? mainHeader : index === 4 ? secondaryHeader : index === 8 ? dependentSeason : {
          _hid: 100 + index,
          index,
          isHidden: true,
          isSticky: false,
          layout: { getVerticalCorrectedPositionForItemIndex: () => 0 },
        });
      collectionView.numberOfItems = collectionView.rows.length;
      collectionView.startIndices = [8, 3];
      collectionView.focusedIndices = [8, 3];
      collectionView.virtualY = 1820;
      collectionView.targetVirtualY = 1820;
      collectionView.stickyRows = [mainHeader, secondaryHeader];
      collectionView.hasStickyRows = true;
      collectionView.getStickyRows = () => [mainHeader, secondaryHeader];
      collectionView.getRowForIndex = (index: number) => collectionView.rows[index];
      collectionView.buildExpectedHeaderChain = (row: { _hid: number }) =>
        row._hid === dependentSeason._hid ? [mainHeader, secondaryHeader] : [];

      const secondaryTarget =
        collectionView.verticalFocusAnimationStrategy.getTargetVirtualYPosition(
          secondaryHeader,
          4,
          0,
          -1,
        );
      const mainTarget =
        collectionView.verticalFocusAnimationStrategy.getTargetVirtualYPosition(
          mainHeader,
          2,
          0,
          -1,
        );

      expect({ secondaryTarget, mainTarget }).toEqual({
        secondaryTarget: 1280,
        mainTarget: 1280,
      });
    },
  );

  it.each(seasonStrategies)(
    '%s replays every selected main/secondary tab journey with production row classes',
    (strategy) => {
      const signatures: Record<string, unknown> = {};
      for (const [variant] of seasonVariants) {
        const collectionView = createExecutableSeasonRig(strategy, variant);
        const traversal: unknown[] = [{ event: 'initial', state: captureRuntimeState(collectionView) }];
        while (collectionView.onKeyPressDown(false, false)) {
          traversal.push({ event: 'down', frames: settleCollectionViewWithTrace(collectionView) });
        }
        while (collectionView.onKeyPressUp(false, false)) {
          traversal.push({ event: 'up', frames: settleCollectionViewWithTrace(collectionView) });
        }
        if (variant === 'empty') {
          signatures[variant] = { traversal };
          continue;
        }
        const longPressCollection = createExecutableSeasonRig(strategy, variant);
        const handled = longPressCollection.onKeyPressDown(true, false);
        signatures[variant] = {
          traversal,
          longPress: handled ? settleCollectionViewWithTrace(longPressCollection) : [],
        };
      }
      expect(signatures).toMatchSnapshot();
    },
  );
});
