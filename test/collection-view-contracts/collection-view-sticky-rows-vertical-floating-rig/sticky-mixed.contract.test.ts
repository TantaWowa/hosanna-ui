import { describe, expect, it } from 'vitest';
import { stickyMixedRows } from './sticky-mixed.fixture';
import { normalizeGeometryCapture } from '../geometry-contract';
import {
  fixedLongPressDownContract,
  fixedInitialContract,
  fixedSingleDownContract,
  floatingInitialContract,
  floatingLongPressDownContract,
  floatingSingleDownContract,
  hybridLongPressDownContract,
  hybridInitialContract,
  hybridSingleDownContract,
} from './sticky-mixed.geometry';
import singleTraversalArtifact from './sticky-mixed.single-traversal.json';
import type { RuntimeGeometryCapture } from '../geometry-contract';
import { programmaticNavigationContracts, scrollToRowTrajectoryContracts } from './sticky-mixed.programmatic-navigation';

describe('HUMAN-MAINTAINED CollectionView contract: sticky mixed rows', () => {
  it('normalizes focus-indicator geometry retained in animation frames', () => {
    const [frame] = normalizeGeometryCapture({
      strategy: 'floating',
      scenario: 'long-press-down',
      focusedIndices: [0, 0],
      virtualY: 0,
      targetVirtualY: 10,
      isAnimating: true,
      visibleRange: [0, 0],
      stickyRowIndices: [],
      trajectory: [{
        elapsed: 50,
        focusedIndices: [0, 0],
        targetIndices: [1, 0],
        virtualY: 4.6,
        targetVirtualY: 10.4,
        isAnimating: true,
        stickyRowIndices: [],
        focusIndicator: { translation: [10.4, 20.6], size: [99.5, 80.4], visible: true },
        rows: [],
      }],
      rows: [],
    }).trajectory!;

    expect(frame.focusIndicator).toEqual({
      translation: [10, 21],
      size: [100, 80],
      visible: true,
    });
  });

  it('owns scrollToRow intermediate animation frames for every vertical strategy', () => {
    expect(Object.keys(scrollToRowTrajectoryContracts)).toEqual(['floating', 'fixed', 'hybrid']);
    for (const trajectory of Object.values(scrollToRowTrajectoryContracts)) {
      expect(trajectory).toHaveLength(8);
      expect(trajectory.map((frame) => [frame[0], frame[1]])).toEqual([
        ['forward', 50], ['forward', 100], ['forward', 150], ['forward', 200],
        ['backward', 50], ['backward', 100], ['backward', 150], ['backward', 200],
      ]);
      expect(trajectory[trajectory.length - 1]).toEqual(['backward', 200, 0, 0, 0, 0, 7, [], 891, 1104, false]);
    }
  });

  it('preserves direct jumpToRow and animated scrollToRow layout baselines', () => {
    expect(programmaticNavigationContracts.map((contract) => [
      contract.strategy,
      contract.method,
      contract.target,
      contract.focusedIndices,
      contract.virtualY,
      contract.visibleRange,
      contract.stickyRowIndices,
      contract.targetRowRenderY,
    ])).toEqual([
      ['floating', 'jumpToRow', [2, 8], [2, 8], 412, [0, 5], [1], 692],
      ['fixed', 'jumpToRow', [2, 8], [2, 8], 1104, [1, 9], [1], 0],
      ['hybrid', 'jumpToRow', [2, 8], [2, 8], 1104, [1, 9], [1], 0],
      ['floating', 'scrollToRow', [2, 0], [2, 0], 412, [0, 5], [1], 692],
      ['fixed', 'scrollToRow', [2, 0], [2, 0], 1104, [1, 9], [1], 0],
      ['hybrid', 'scrollToRow', [2, 0], [2, 0], 1104, [1, 9], [1], 0],
    ]);
  });

  it('owns every single-step Down and Up traversal checkpoint for all strategies', () => {
    const scenarios = singleTraversalArtifact.scenarios as RuntimeGeometryCapture[];
    const expectedFocusPath = [
      [1, 0], [2, 0], [2, 4], [2, 8], [2, 12], [6, 0], [7, 0],
      [7, 1], [7, 2], [8, 0], [9, 0], [9, 4], [9, 8],
      [9, 4], [9, 0], [8, 0], [7, 2], [7, 1], [7, 0], [6, 0],
      [2, 12], [2, 8], [2, 4], [2, 0], [1, 0], [0, 0],
    ];
    const expectedStickyPath = [
      [1], [1], [1], [1], [1], [], [], [], [], [], [], [], [],
      [], [], [], [], [], [], [], [1], [1], [1], [1], [1], [],
    ];

    for (const strategy of ['floating', 'fixed', 'hybrid']) {
      const strategyScenarios = scenarios.filter((scenario) => scenario.strategy === strategy);
      expect(strategyScenarios).toHaveLength(26);
      expect(strategyScenarios.map((scenario) => scenario.focusedIndices)).toEqual(expectedFocusPath);
      expect(strategyScenarios.map((scenario) => scenario.stickyRowIndices)).toEqual(expectedStickyPath);
      expect(strategyScenarios.every((scenario) => !scenario.isAnimating)).toBe(true);
      expect(strategyScenarios.every((scenario) => scenario.virtualY === scenario.targetVirtualY)).toBe(true);
      expect(strategyScenarios.every((scenario) => scenario.rows.length > 0)).toBe(true);
    }
  });

  it.each([
    ['floating', floatingLongPressDownContract],
    ['fixed', fixedLongPressDownContract],
    ['hybrid', hybridLongPressDownContract],
  ])('preserves the %s long-press sticky lifecycle', (_strategy, contract) => {
    expect(contract.stickyRowIndices).toEqual([]);
    expect(contract.stickyLifecycle).toEqual([[], [1], []]);
  });

  it('preserves the initial unscrolled geometry', () => {
    expect(normalizeGeometryCapture({ ...floatingInitialContract })).toEqual(floatingInitialContract);
  });

  it('owns a deterministic ten-row fixture independent of sample rigs', () => {
    const contract = stickyMixedRows.map((row) => ({
      id: row.id,
      settingsKey: row.settingsKey,
      itemIds: row.items.map((item) => item.id),
    }));

    expect(contract.map(({ id, settingsKey, itemIds }) => [id, settingsKey, itemIds.length])).toEqual([
      ['0-horz', 'rows.heroStickyRowsRig', 0],
      ['1-header', 'rows.tabsHeaderStickyRowsRig', 4],
      ['supplements', 'rows.gridTabsContentStickyRowsRig', 15],
      ['collections', 'rows.horizontalTabsContentStickyRowsRig', 15],
      ['categories', 'rows.gridTabsContentStickyRowsRig', 15],
      ['related', 'rows.horizontalTabsContentStickyRowsRig', 15],
      ['3-horz', 'rows.regular', 12],
      ['4-list', 'rows.list', 3],
      ['5-horz', 'rows.regular', 12],
      ['6-grid', 'rows.grid', 12],
    ]);
    expect(contract[1].itemIds).toEqual(['supplementsTab', 'collectionsTab', 'categoriesTab', 'relatedTab']);
    expect(contract.slice(2).flatMap((row) => row.itemIds)).toEqual(
      contract.slice(2).flatMap((row) => row.itemIds.map((_id, index) => `${row.id}-item-${index}`))
    );
  });

  it('preserves the settled Floating single-down geometry', () => {
    expect(normalizeGeometryCapture({
      strategy: 'floating',
      scenario: 'single-down',
      focusedIndices: [1, 0],
      virtualY: 791,
      targetVirtualY: 791,
      isAnimating: false,
      visibleRange: [0, 4],
      stickyRowIndices: [1],
      focusIndicator: { translation: [259, 155], size: [376, 82], visible: true },
      rows: [
        {
          rowIndex: 1,
          rowLabel: '1-header',
          isSticky: true,
          translation: [0, 100],
          cells: [
            { cellIndex: 0, translation: [255, 151] },
            { cellIndex: 1, translation: [654, 151] },
            { cellIndex: 2, translation: [1053, 151] },
            { cellIndex: 3, translation: [1452, 151] },
          ],
        },
        {
          rowIndex: 2,
          rowLabel: 'supplements',
          isSticky: false,
          translation: [0, 313.2226565504112],
          cells: [
            { cellIndex: 0, translation: [208, 363.2226565504112] },
            { cellIndex: 1, translation: [622, 363.2226565504112] },
            { cellIndex: 2, translation: [1036, 363.2226565504112] },
            { cellIndex: 3, translation: [1450, 363.2226565504112] },
            { cellIndex: 4, translation: [208, 609.2226565504112] },
            { cellIndex: 5, translation: [622, 609.2226565504112] },
            { cellIndex: 6, translation: [1036, 609.2226565504112] },
            { cellIndex: 7, translation: [1450, 609.2226565504112] },
            { cellIndex: 8, translation: [208, 855.2226565504112] },
            { cellIndex: 9, translation: [622, 855.2226565504112] },
            { cellIndex: 10, translation: [1036, 855.2226565504112] },
            { cellIndex: 11, translation: [1450, 855.2226565504112] },
            { cellIndex: 12, translation: [208, 1101.22265655] },
            { cellIndex: 13, translation: [622, 1101.22265655] },
            { cellIndex: 14, translation: [1036, 1101.22265655] },
          ],
        },
      ],
    })).toEqual(floatingSingleDownContract);
  });

  it('preserves the genuine Floating long-press boundary checkpoint', () => {
    expect(normalizeGeometryCapture({
      strategy: 'floating',
      scenario: 'long-press-down',
      focusedIndices: [9, 8],
      virtualY: 2422,
      targetVirtualY: 2422,
      isAnimating: false,
      visibleRange: [7, 9],
      stickyRowIndices: [],
      stickyLifecycle: [[], [1], []],
      focusIndicator: { translation: [212, 718], size: [376, 208], visible: true },
      rows: [{
        rowIndex: 9,
        rowLabel: '6-grid',
        isSticky: false,
        translation: [0, 132],
        cells: [
          { cellIndex: 0, translation: [208, 222] },
          { cellIndex: 1, translation: [622, 222] },
          { cellIndex: 2, translation: [1036, 222] },
          { cellIndex: 3, translation: [1450, 222] },
          { cellIndex: 4, translation: [208, 468] },
          { cellIndex: 5, translation: [622, 468] },
          { cellIndex: 6, translation: [1036, 468] },
          { cellIndex: 7, translation: [1450, 468] },
          { cellIndex: 8, translation: [208, 714] },
          { cellIndex: 9, translation: [622, 714] },
          { cellIndex: 10, translation: [1036, 714] },
          { cellIndex: 11, translation: [1450, 714] },
        ],
      }],
    })).toEqual(floatingLongPressDownContract);
  });

  it('preserves the genuine Fixed long-press boundary checkpoint', () => {
    expect(normalizeGeometryCapture({
      strategy: 'fixed',
      scenario: 'long-press-down',
      focusedIndices: [9, 8],
      virtualY: 2785,
      targetVirtualY: 2785,
      isAnimating: false,
      visibleRange: [8, 9],
      stickyRowIndices: [],
      stickyLifecycle: [[], [1], []],
      focusIndicator: { translation: [212, 355], size: [376, 208], visible: true },
      rows: [{
        rowIndex: 9,
        rowLabel: '6-grid',
        isSticky: false,
        translation: [0, -231],
        cells: [
      { cellIndex: 0, translation: [208, -141] },
      { cellIndex: 1, translation: [622, -141] },
      { cellIndex: 2, translation: [1036, -141] },
      { cellIndex: 3, translation: [1450, -141] },
      { cellIndex: 4, translation: [208, 105] },
      { cellIndex: 5, translation: [622, 105] },
      { cellIndex: 6, translation: [1036, 105] },
      { cellIndex: 7, translation: [1450, 105] },
      { cellIndex: 8, translation: [208, 351] },
      { cellIndex: 9, translation: [622, 351] },
      { cellIndex: 10, translation: [1036, 351] },
      { cellIndex: 11, translation: [1450, 351] },
    ],
      }],
    })).toEqual(fixedLongPressDownContract);
  });

  it('preserves the genuine Hybrid long-press boundary checkpoint', () => {
    expect(normalizeGeometryCapture({
      ...floatingLongPressDownContract,
      strategy: 'hybrid',
    })).toEqual(hybridLongPressDownContract);
  });

  it.each([
    ['fixed initial', fixedInitialContract, { ...floatingInitialContract, strategy: 'fixed' }],
    ['fixed single-down', fixedSingleDownContract, fixedSingleDownContract],
    ['hybrid initial', hybridInitialContract, { ...floatingInitialContract, strategy: 'hybrid' }],
    ['hybrid single-down', hybridSingleDownContract, { ...fixedSingleDownContract, strategy: 'hybrid' }],
  ])('preserves the %s checkpoint', (_label, contract, expected) => {
    expect(normalizeGeometryCapture(contract)).toEqual(expected);
  });
});
