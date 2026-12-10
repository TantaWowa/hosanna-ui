import { beforeAll, describe, expect, it } from 'vitest';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  captureRuntimeState,
  createRealCollection,
  prepareContractRuntime,
  settleCollectionView,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import { createVerticalRows, verticalRowCounts, verticalRowSettings, verticalStrategies } from './vertical-focus-strategies.fixture';

const candidate = readCandidateRigArtifact('vertical-focus-strategies-rig');
beforeAll(prepareContractRuntime);

describe('HUMAN-MAINTAINED executable contract: VerticalFocusStrategiesRig', () => {
  it('owns independent deterministic 1, 2 and 10-row fixtures', () => {
    for (const count of verticalRowCounts) {
      expect(createVerticalRows(count).map((row) => [row.id, row.settingsKey, row.items.length])).toEqual(
        Array.from({ length: count }, (_, index) => [`row${index}`, 'rows.verticalFloatingWithDefaultHeight', 10]),
      );
    }
  });

  it('owns the complete unique settled browser candidate matrix', () => {
    expect(candidate.schemaVersion).toBe(4);
    expect(candidate.fixture).toBe('vertical-focus-strategies');
    expect(candidate.scenarios).toHaveLength(861);
    expect(new Set(candidate.scenarios.map((scenario) =>
      `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`)).size).toBe(861);
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    expect(Object.fromEntries(verticalRowCounts.map((count) => [
      count,
      candidate.scenarios.filter((scenario) => scenario.variant === `rows-${count}`).length,
    ]))).toEqual({ 1: 87, 2: 147, 10: 627 });
  });

  it.each(verticalStrategies)('%s traverses real production rows for every source size', (strategy) => {
    for (const count of verticalRowCounts) {
      const { collectionView } = createRealCollection(strategy, createVerticalRows(count).map((row) => ({
        id: row.id, itemCount: row.items.length, settings: verticalRowSettings,
      })));
      collectionView.rowSpacing = 20;
      collectionView.floatingFocusAreaHeight = 990;
      collectionView.viewportHeight = 990;
      collectionView.invalidateRowLayout(0, true);
      const down: number[] = [];
      while (collectionView.onKeyPressDown(false, false)) {
        settleCollectionView(collectionView);
        down.push(collectionView.focusedIndices[0]);
      }
      expect(down).toEqual(Array.from({ length: Math.max(0, count - 1) }, (_, index) => index + 1));
      while (collectionView.onKeyPressUp(false, false)) settleCollectionView(collectionView);
      expect(collectionView.focusedIndices).toEqual([0, 0]);
    }
  });

  it.each(verticalStrategies)('%s long-presses a real ten-row CollectionView to the candidate boundary', (strategy) => {
    const { collectionView } = createRealCollection(strategy, createVerticalRows(10).map((row) => ({
      id: row.id, itemCount: row.items.length, settings: verticalRowSettings,
    })));
    collectionView.rowSpacing = 20;
    collectionView.floatingFocusAreaHeight = 990;
    collectionView.viewportHeight = 990;
    collectionView.invalidateRowLayout(0, true);
    expect(collectionView.onKeyPressDown(true, false)).toBe(true);
    settleCollectionView(collectionView);
    const expected = candidate.scenarios.find((scenario) =>
      scenario.variant === 'rows-10' && scenario.strategy === strategy && scenario.scenario === 'long-press-down');
    expect(collectionView.focusedIndices).toEqual(expected?.focusedIndices);
    expect(Math.round(collectionView.virtualY)).toBe(expected?.virtualY);
  });

  it.each(verticalStrategies)('%s preserves executable runtime signatures for every source size', (strategy) => {
    for (const count of verticalRowCounts) {
      const makeCollection = () => {
        const result = createRealCollection(strategy, createVerticalRows(count).map((row) => ({
          id: row.id,
          itemCount: row.items.length,
          settings: verticalRowSettings,
        })));
        result.collectionView.rowSpacing = 20;
        result.collectionView.floatingFocusAreaHeight = 990;
        result.collectionView.viewportHeight = 990;
        result.collectionView.invalidateRowLayout(0, true);
        return result.collectionView;
      };

      const collectionView = makeCollection();
      const traversal = [{ event: 'initial', state: captureRuntimeState(collectionView) }];
      while (collectionView.onKeyPressDown(false, false)) {
        traversal.push({ event: 'down', frames: settleCollectionViewWithTrace(collectionView) });
      }
      while (collectionView.onKeyPressUp(false, false)) {
        traversal.push({ event: 'up', frames: settleCollectionViewWithTrace(collectionView) });
      }
      expect(traversal).toMatchSnapshot(`${strategy}-rows-${count}-single-runtime`);

      const longPressCollection = makeCollection();
      expect(longPressCollection.onKeyPressDown(true, false)).toBe(count > 1);
      const longPress = count > 1
        ? settleCollectionViewWithTrace(longPressCollection)
        : [captureRuntimeState(longPressCollection)];
      expect(longPress).toMatchSnapshot(`${strategy}-rows-${count}-long-runtime`);

      const lastRow = count - 1;
      const actions = [
        { type: 'jump', row: 0, item: 8 },
        { type: 'scroll', row: 0, item: 8 },
        { type: 'jump', row: lastRow, item: 8 },
        { type: 'jump', row: Math.min(2, lastRow), item: 5 },
        { type: 'jump', row: Math.min(1, lastRow), item: 7 },
        { type: 'scroll', row: Math.min(4, lastRow), item: 2 },
        { type: 'scroll', row: Math.min(1, lastRow), item: 0 },
        { type: 'scroll', row: 0, item: 0 },
      ] as const;
      const programmatic = actions.map((action) => {
        // The rig exposes these as independent controls. Start from the same
        // clean state so one control's interaction guard cannot suppress the
        // next scenario.
        const programmaticCollection = makeCollection();
        if (action.type === 'jump') {
          programmaticCollection.jumpToRow(action.row, action.item);
          expect(programmaticCollection.focusedIndices).toEqual([action.row, action.item]);
          return { action, frames: [captureRuntimeState(programmaticCollection)] };
        }
        programmaticCollection.scrollToRow(action.row, action.item);
        const frames = settleCollectionViewWithTrace(programmaticCollection);
        expect(programmaticCollection.focusedIndices[0]).toBe(action.row);
        expect(programmaticCollection.targetIndices).toEqual([action.row, action.item]);
        return { action, frames };
      });
      expect(programmatic).toMatchSnapshot(`${strategy}-rows-${count}-programmatic-runtime`);
    }
  });
});
