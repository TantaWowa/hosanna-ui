import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RuntimeGeometryCapture } from './geometry-contract';
import { normalizeGeometryCapture } from './geometry-contract';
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
} from './collection-view-sticky-rows-vertical-floating-rig/sticky-mixed.geometry';
import singleTraversalArtifact from './collection-view-sticky-rows-vertical-floating-rig/sticky-mixed.single-traversal.json';
import horizontalArtifact from './collection-view-sticky-rows-vertical-floating-rig/sticky-mixed.horizontal.json';
import {
  stickyMixedTabContracts,
  type StickyMixedTabId,
} from './collection-view-sticky-rows-vertical-floating-rig/sticky-mixed.tabs';

interface RuntimeCaptureArtifact {
  schemaVersion: 1 | 2 | 3;
  fixture: 'sticky-mixed';
  scenarios: RuntimeGeometryCapture[];
}

const approvedContracts: RuntimeGeometryCapture[] = [
  floatingInitialContract,
  floatingSingleDownContract,
  floatingLongPressDownContract,
  fixedInitialContract,
  fixedSingleDownContract,
  fixedLongPressDownContract,
  hybridInitialContract,
  hybridSingleDownContract,
  hybridLongPressDownContract,
  ...(singleTraversalArtifact.scenarios as RuntimeGeometryCapture[]),
];
const approvedScenarioKeys = approvedContracts
  .map((contract) => `${contract.strategy}:${contract.scenario}`)
  .concat(stickyMixedTabContracts.map((contract) => `${contract.strategy}:tab-${contract.tab}`))
  .concat(horizontalArtifact.scenarios.map((contract) => `fixed:${contract[0]}`))
  .sort();

const horizontalSignatures = new Map(horizontalArtifact.scenarios.map((contract) => [contract[0], contract]));

const capturePath = process.env.HOSANNA_CV_CAPTURE_FILE;
const requireCapture = process.env.HOSANNA_REQUIRE_CV_CAPTURE === '1';
const captureSchemaVersion = capturePath === undefined
  ? undefined
  : (JSON.parse(readFileSync(capturePath, 'utf8')) as { schemaVersion?: unknown }).schemaVersion;
const isLegacyCapture = capturePath !== undefined && captureSchemaVersion !== 4;

describe('HUMAN-MAINTAINED CollectionView runtime capture', () => {
  it.runIf(isLegacyCapture)('matches the approved behavioral contracts', () => {
    const artifact = JSON.parse(readFileSync(capturePath as string, 'utf8')) as RuntimeCaptureArtifact;
    expect(artifact.schemaVersion).toBe(3);
    expect(artifact.fixture).toBe('sticky-mixed');
    const normalized = artifact.scenarios.map(normalizeGeometryCapture);
    const capturedScenarioKeys = normalized
      .map((scenario) => `${scenario.strategy}:${scenario.scenario}`);
    expect(new Set(capturedScenarioKeys).size).toBe(normalized.length);
    const isHorizontalOnlyArtifact = normalized.length > 0 &&
      normalized.every((scenario) => scenario.scenario.startsWith('horizontal-'));
    const expectedKeys = isHorizontalOnlyArtifact
      ? horizontalArtifact.scenarios.map((contract) => `fixed:${contract[0]}`).sort()
      : approvedScenarioKeys;
    expect([...capturedScenarioKeys].sort()).toEqual(expectedKeys);
    for (const scenario of normalized) {
      if (scenario.scenario.startsWith('horizontal-')) {
        const rowId = scenario.horizontalTraversal?.rowId;
        const row = scenario.rows.find((candidate) => candidate.rowLabel === rowId);
        const signature = [
          scenario.scenario,
          scenario.focusedIndices,
          scenario.virtualY,
          scenario.visibleRange,
          scenario.stickyRowIndices,
          scenario.focusIndicator ? [scenario.focusIndicator.translation, scenario.focusIndicator.size] : null,
          row ? [
            row.rowIndex,
            row.translation,
            row.cells.map((cell) => [cell.cellIndex, ...cell.translation]),
          ] : null,
        ];
        expect(signature).toEqual(horizontalSignatures.get(scenario.scenario));
        continue;
      }
      if (scenario.scenario.startsWith('tab-')) {
        const tab = scenario.scenario.slice(4) as StickyMixedTabId;
        const approved = stickyMixedTabContracts.find((contract) =>
          contract.strategy === scenario.strategy && contract.tab === tab
        );
        expect(approved, `No approved tab contract for ${scenario.strategy}:${tab}`).toBeDefined();
        const selectedRow = scenario.rows.find((row) => row.rowLabel === tab);
        const followingRow = scenario.rows.find((row) => row.rowIndex === 6);
        expect({
          strategy: scenario.strategy,
          tab,
          focusedIndices: scenario.focusedIndices,
          virtualY: scenario.virtualY,
          visibleRange: scenario.visibleRange,
          stickyRowIndices: scenario.stickyRowIndices,
          hiddenContentRows: scenario.rows.slice(2, 6).map((row) => row.isHidden ?? false),
          rowYPositions: scenario.rows.map((row) => row.translation[1]),
          selectedCells: selectedRow?.cells.map((cell) => [cell.cellIndex, ...cell.translation]),
          followingRowCells: followingRow?.cells.map((cell) => [cell.cellIndex, ...cell.translation]),
        }).toEqual(approved);
        continue;
      }
      const approved = approvedContracts.find((contract) =>
        contract.strategy === scenario.strategy && contract.scenario === scenario.scenario
      );
      expect(approved, `No approved contract for ${scenario.strategy}:${scenario.scenario}`).toBeDefined();
      expect(scenario).toEqual(approved);
    }
  });

  it.runIf(requireCapture && capturePath === undefined)('requires HOSANNA_CV_CAPTURE_FILE', () => {
    throw new Error('Set HOSANNA_CV_CAPTURE_FILE to a live CollectionView runtime capture artifact');
  });
});
