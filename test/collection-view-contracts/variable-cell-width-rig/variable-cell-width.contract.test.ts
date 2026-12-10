import { beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readCandidateRigArtifact } from '../candidate-artifact';
import {
  createRealCollection,
  prepareContractRuntime,
  settleCollectionView,
  settleCollectionViewWithTrace,
} from '../runtime-harness';
import { createVariableRows, deterministicWidths, positionsForWidths, variableRows, variableRowSettings } from './variable-cell-width.fixture';

const candidate = readCandidateRigArtifact('variable-cell-width-rig');
beforeAll(prepareContractRuntime);

describe('HUMAN-MAINTAINED executable contract: VariableCellWidthRig', () => {
  it('owns all eight deterministic source-equivalent rows', () => {
    expect(createVariableRows().map((row) => [row.id, row.settingsKey, row.items.length])).toEqual(
      variableRows.map(([id, focusStyle, count]) => [
        id,
        focusStyle === 'fixed' ? 'rows.textDataSourceVariableWidth' : 'rows.textDataSourceVariableWidthFloating',
        count,
      ]),
    );
  });

  it('owns unique settled geometry with measured cell sizes', () => {
    expect(candidate.schemaVersion).toBe(4);
    expect(candidate.fixture).toBe('variable-cell-width');
    expect(candidate.scenarios).toHaveLength(859);
    const keys = candidate.scenarios.map((scenario) =>
      `${scenario.variant}:${scenario.strategy}:${scenario.scenario}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(candidate.scenarios.every((scenario) =>
      !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    expect(candidate.scenarios.some((scenario) =>
      scenario.rows.some((row) => row.cells.some((cell) => (cell.size?.[0] ?? 0) > 0)))).toBe(true);
    expect(Object.fromEntries(variableRows.map(([id]) => [
      id,
      candidate.scenarios.filter((scenario) => scenario.scenario.startsWith(`horizontal-${id}-`)).length,
    ]))).toEqual(Object.fromEntries(variableRows.map(([id, , count]) => [
      id,
      (count - 1) * 2,
    ])));
  });

  it('traverses all cells of every real variable-width production row', () => {
    const definitions = variableRows.map(([id, focusStyle, count]) => {
      const widths = deterministicWidths(count);
      return {
        id, itemCount: count, variableWidths: widths, variablePositions: positionsForWidths(widths),
        settings: {
          ...variableRowSettings,
          floatingFocusAreaWidth: focusStyle === 'floating' ? 1600 : 1920,
          focusSettings: { ...variableRowSettings.focusSettings, horizAnimSettings: focusStyle },
        },
      };
    });
    const { collectionView, rows } = createRealCollection('floating', definitions);
    for (let rowIndex = 0; rowIndex < definitions.length; rowIndex++) {
      const expectedPositions = definitions[rowIndex].variablePositions;
      expect(rows[rowIndex].layout.getHorizontalVirtualPositionForIndex(0)).toBe(expectedPositions[0]);
      expect(rows[rowIndex].layout.getHorizontalVirtualPositionForIndex(1)).toBe(expectedPositions[1]);
      expect(rows[rowIndex].getCellWidthForIndex(0)).toBe(definitions[rowIndex].variableWidths[0]);
      expect(rows[rowIndex].getCellWidthForIndex(1)).toBe(definitions[rowIndex].variableWidths[1]);
    }
    for (let rowIndex = 0; rowIndex < definitions.length; rowIndex++) {
      collectionView.jumpToRow(rowIndex, 0);
      const count = definitions[rowIndex].itemCount;
      for (let itemIndex = 1; itemIndex < count; itemIndex++) {
        expect(collectionView.onKeyPressRight(false, false)).toBe(true);
        settleCollectionView(collectionView);
      }
      expect(collectionView.focusedIndices).toEqual([rowIndex, count - 1]);
      for (let itemIndex = count - 2; itemIndex >= 0; itemIndex--) {
        expect(collectionView.onKeyPressLeft(false, false)).toBe(true);
        settleCollectionView(collectionView);
      }
      expect(collectionView.focusedIndices).toEqual([rowIndex, 0]);
    }
  });

  it('preserves every variable-width transition, virtual position and rendered cell coordinate', () => {
    const definitions = variableRows.map(([id, focusStyle, count]) => {
      const widths = deterministicWidths(count);
      return {
        id,
        itemCount: count,
        variableWidths: widths,
        variablePositions: positionsForWidths(widths),
        settings: {
          ...variableRowSettings,
          floatingFocusAreaWidth: focusStyle === 'floating' ? 1600 : 1920,
          focusSettings: { ...variableRowSettings.focusSettings, horizAnimSettings: focusStyle },
        },
      };
    });
    const { collectionView, rows, renderedCellPositions } = createRealCollection('floating', definitions);
    const signatures: Record<string, unknown> = {};
    const compactFrames = (rowIndex: number) => settleCollectionViewWithTrace(collectionView).map((frame) => ({
      f: frame.focus,
      t: frame.target,
      y: frame.virtualY,
      x: frame.rows[rowIndex].virtualX,
    }));
    const geometryHash = (rowIndex: number) => createHash('sha256')
      .update(JSON.stringify([...renderedCellPositions[rowIndex]].sort(([left], [right]) => left - right)))
      .digest('hex')
      .slice(0, 16);

    for (let rowIndex = 0; rowIndex < definitions.length; rowIndex++) {
      collectionView.jumpToRow(rowIndex, 0);
      const transitions: unknown[] = [];
      const count = definitions[rowIndex].itemCount;
      for (let itemIndex = 1; itemIndex < count; itemIndex++) {
        expect(collectionView.onKeyPressRight(false, false)).toBe(true);
        transitions.push({
          e: 'r',
          f: compactFrames(rowIndex),
          g: geometryHash(rowIndex),
        });
      }
      for (let itemIndex = count - 2; itemIndex >= 0; itemIndex--) {
        expect(collectionView.onKeyPressLeft(false, false)).toBe(true);
        transitions.push({
          e: 'l',
          f: compactFrames(rowIndex),
          g: geometryHash(rowIndex),
        });
      }
      signatures[definitions[rowIndex].id] = transitions;
    }

    expect(signatures).toMatchSnapshot();
  });
});
