import { beforeAll, describe, expect, it } from 'vitest';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  captureRuntimeState,
  createRealCollection,
  prepareContractRuntime,
  settleCollectionView,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import { horizontalRows, horizontalSettings } from './horizontal-focus-strategies.fixture';

const candidate = readCandidateRigArtifact('horizontal-focus-strategies-rig');
beforeAll(prepareContractRuntime);

describe('HUMAN-MAINTAINED executable contract: HorizontalFocusStrategiesRig', () => {
  it('owns every source row, strategy and item count', () => {
    expect(horizontalRows).toHaveLength(9);
    expect(horizontalRows.map(([id, key, strategy, count]) => [id, key, strategy, count])).toEqual([
      ['row-1-fixed', 'rows.regular', 'fixed', 10],
      ['row-2-floating', 'rows.floatingWithDefaultHeight', 'floating', 10],
      ['row-3-hybrid', 'rows.hybrid', 'hybrid', 10],
      ['row-4-hybrid-variable-width', 'rows.hybridVariableWidth', 'hybrid', 10],
      ['row-5-hybrid', 'rows.hybrid', 'hybrid', 4],
      ['row-6-hybrid-variable-width', 'rows.hybridVariableWidth', 'hybrid', 2],
      ['row-7-fixed', 'rows.regular', 'fixed', 10],
      ['row-8-floating', 'rows.floatingWithDefaultHeight', 'floating', 10],
      ['row-9-fixed', 'rows.regular', 'fixed', 10],
    ]);
  });

  it('owns 151 unique settled browser checkpoints', () => {
    expect(candidate.scenarios).toHaveLength(151);
    expect(new Set(candidate.scenarios.map((scenario) =>
      `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`)).size).toBe(151);
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    expect(candidate.scenarios.filter((scenario) => scenario.scenario.startsWith('horizontal-'))).toHaveLength(134);
  });

  it('traverses every real production row to its horizontal boundary and back', () => {
    const definitions = horizontalRows.map(([id, _key, strategy, count]) => ({
      id, itemCount: count,
      settings: {
        ...horizontalSettings,
        isVariableWidth: id.includes('variable-width'),
        focusSettings: { ...horizontalSettings.focusSettings, horizAnimSettings: strategy },
      },
      ...(id.includes('variable-width') ? {
        variableWidths: Array.from({ length: count }, (_, index) => index % 3 === 0 ? 500 : 320),
        variablePositions: Array.from({ length: count }, (_, index) => index * 515),
      } : {}),
    }));
    const { collectionView, rows } = createRealCollection('floating', definitions);
    for (let rowIndex = 0; rowIndex < definitions.length; rowIndex++) {
      if (!definitions[rowIndex].id.includes('variable-width')) continue;
      expect(rows[rowIndex].isVariableWidth).toBe(true);
      expect(rows[rowIndex].layout.getHorizontalVirtualPositionForIndex(1)).toBe(515);
      expect(rows[rowIndex].getCellWidthForIndex(0)).toBe(500);
      expect(rows[rowIndex].getCellWidthForIndex(1)).toBe(320);
    }
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      collectionView.jumpToRow(rowIndex, 0);
      const count = horizontalRows[rowIndex][3];
      for (let index = 1; index < count; index++) {
        expect(collectionView.onKeyPressRight(false, false)).toBe(true);
        settleCollectionView(collectionView);
      }
      expect(collectionView.focusedIndices).toEqual([rowIndex, count - 1]);
      for (let index = count - 2; index >= 0; index--) {
        expect(collectionView.onKeyPressLeft(false, false)).toBe(true);
        settleCollectionView(collectionView);
      }
      expect(collectionView.focusedIndices).toEqual([rowIndex, 0]);
    }
  });

  it('preserves every executable horizontal transition and rendered-cell geometry', () => {
    const definitions = horizontalRows.map(([id, _key, strategy, count]) => ({
      id,
      itemCount: count,
      settings: {
        ...horizontalSettings,
        isVariableWidth: id.includes('variable-width'),
        focusSettings: { ...horizontalSettings.focusSettings, horizAnimSettings: strategy },
      },
      ...(id.includes('variable-width') ? {
        variableWidths: Array.from({ length: count }, (_, index) => index % 3 === 0 ? 500 : 320),
        variablePositions: Array.from({ length: count }, (_, index) => index * 515),
      } : {}),
    }));
    const { collectionView, rows, renderedCellPositions } = createRealCollection('floating', definitions);
    const signatures: Record<string, unknown> = {};

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      collectionView.jumpToRow(rowIndex, 0);
      const transitions: unknown[] = [{ event: 'initial', state: captureRuntimeState(collectionView) }];
      const count = horizontalRows[rowIndex][3];
      for (let itemIndex = 1; itemIndex < count; itemIndex++) {
        expect(collectionView.onKeyPressRight(false, false)).toBe(true);
        transitions.push({
          event: 'right',
          frames: settleCollectionViewWithTrace(collectionView),
          renderedCells: [...renderedCellPositions[rowIndex]].sort(([left], [right]) => left - right),
        });
      }
      for (let itemIndex = count - 2; itemIndex >= 0; itemIndex--) {
        expect(collectionView.onKeyPressLeft(false, false)).toBe(true);
        transitions.push({
          event: 'left',
          frames: settleCollectionViewWithTrace(collectionView),
          renderedCells: [...renderedCellPositions[rowIndex]].sort(([left], [right]) => left - right),
        });
      }
      signatures[horizontalRows[rowIndex][0]] = transitions;
    }

    expect(signatures).toMatchSnapshot();
  });
});
