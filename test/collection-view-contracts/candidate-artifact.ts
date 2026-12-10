import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { RuntimeFocusSlot, RuntimeGeometryCapture } from './geometry-contract';

export interface CandidateRigArtifact {
  schemaVersion: 4;
  fixture: string;
  scenarios: RuntimeGeometryCapture[];
}

export interface CandidateReviewSummary {
  fixture: string;
  scenarioCount: number;
  scenarioKeys: string[];
  strategies: string[];
  variants: string[];
}

export function readCandidateRigArtifact(directory: string): CandidateRigArtifact {
  const path = resolve(import.meta.dirname, directory, 'candidate.capture.json.gz');
  return JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as CandidateRigArtifact;
}

export function candidateScenarioKey(scenario: RuntimeGeometryCapture): string {
  return [scenario.variant ?? '', scenario.strategy, scenario.scenario].join(':');
}

export function readExternalCandidateArtifact(path: string): CandidateRigArtifact {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read CollectionView candidate artifact "${path}": ${error instanceof Error ? error.message : String(error)}`);
  }
  return validateUnapprovedCandidateArtifact(parsed);
}

export function validateUnapprovedCandidateArtifact(value: unknown): CandidateRigArtifact {
  assertRecord(value, 'artifact');
  if (value.schemaVersion !== 4) {
    throw new Error(`Candidate review requires schemaVersion 4; received ${String(value.schemaVersion)}`);
  }
  assertNonEmptyString(value.fixture, 'artifact.fixture');
  if (!Array.isArray(value.scenarios) || value.scenarios.length === 0) {
    throw new Error('artifact.scenarios must be a non-empty array');
  }

  const keys = new Set<string>();
  for (let index = 0; index < value.scenarios.length; index++) {
    const scenario = value.scenarios[index];
    const label = `artifact.scenarios[${index}]`;
    validateScenario(scenario, label);
    const key = candidateScenarioKey(scenario);
    if (keys.has(key)) {
      throw new Error(`Duplicate candidate scenario key "${key}"`);
    }
    keys.add(key);
  }
  return value as unknown as CandidateRigArtifact;
}

export function summarizeUnapprovedCandidate(artifact: CandidateRigArtifact): CandidateReviewSummary {
  return {
    fixture: artifact.fixture,
    scenarioCount: artifact.scenarios.length,
    scenarioKeys: artifact.scenarios.map(candidateScenarioKey),
    strategies: [...new Set(artifact.scenarios.map((scenario) => scenario.strategy))].sort(),
    variants: [...new Set(artifact.scenarios.map((scenario) => scenario.variant ?? ''))].sort(),
  };
}

export function candidateApprovalInstruction(fixture: string): string {
  return `I reviewed the complete CollectionView candidate for "${fixture}", including its documented fixture, full scenario matrix, and captured behavioral values. I approve it for promotion into checked-in baselines and approved comparator mappings.`;
}

function validateScenario(value: unknown, label: string): asserts value is RuntimeGeometryCapture {
  assertRecord(value, label);
  assertNonEmptyString(value.strategy, `${label}.strategy`);
  assertNonEmptyString(value.scenario, `${label}.scenario`);
  if (value.variant !== undefined) {
    assertNonEmptyString(value.variant, `${label}.variant`);
  }
  assertPoint(value.focusedIndices, `${label}.focusedIndices`);
  if (value.targetIndices !== undefined) {
    assertPoint(value.targetIndices, `${label}.targetIndices`);
  }
  assertFiniteNumber(value.virtualY, `${label}.virtualY`);
  assertFiniteNumber(value.targetVirtualY, `${label}.targetVirtualY`);
  if (value.isAnimating !== false) {
    throw new Error(`${label}.isAnimating must be false for candidate review`);
  }
  if (value.virtualY !== value.targetVirtualY) {
    throw new Error(`${label} is not settled: virtualY (${value.virtualY}) does not equal targetVirtualY (${value.targetVirtualY})`);
  }
  assertPoint(value.visibleRange, `${label}.visibleRange`);
  assertIntegerArray(value.stickyRowIndices, `${label}.stickyRowIndices`);
  if (value.focusSlot !== undefined) {
    validateFocusSlot(value.focusSlot, `${label}.focusSlot`);
  }
  if (value.supplementaryFocusTrajectory !== undefined) {
    if (!Array.isArray(value.supplementaryFocusTrajectory) || value.supplementaryFocusTrajectory.length === 0) {
      throw new Error(`${label}.supplementaryFocusTrajectory must be a non-empty array`);
    }
    for (let focusIndex = 0; focusIndex < value.supplementaryFocusTrajectory.length; focusIndex++) {
      validateFocusSlot(
        value.supplementaryFocusTrajectory[focusIndex],
        `${label}.supplementaryFocusTrajectory[${focusIndex}]`,
      );
    }
  }
  if (!Array.isArray(value.rows) || value.rows.length === 0) {
    throw new Error(`${label}.rows must be a non-empty array`);
  }

  const rowIndices = new Set<number>();
  for (let rowIndex = 0; rowIndex < value.rows.length; rowIndex++) {
    const row = value.rows[rowIndex];
    const rowLabel = `${label}.rows[${rowIndex}]`;
    assertRecord(row, rowLabel);
    assertInteger(row.rowIndex, `${rowLabel}.rowIndex`);
    if (rowIndices.has(row.rowIndex)) {
      throw new Error(`${label} contains duplicate rowIndex ${row.rowIndex}`);
    }
    rowIndices.add(row.rowIndex);
    assertNonEmptyString(row.rowLabel, `${rowLabel}.rowLabel`);
    if (typeof row.isSticky !== 'boolean') {
      throw new Error(`${rowLabel}.isSticky must be a boolean`);
    }
    assertPoint(row.translation, `${rowLabel}.translation`);
    if (!Array.isArray(row.cells)) {
      throw new Error(`${rowLabel}.cells must be an array`);
    }
    const cellIndices = new Set<number>();
    for (let cellIndex = 0; cellIndex < row.cells.length; cellIndex++) {
      const cell = row.cells[cellIndex];
      const cellLabel = `${rowLabel}.cells[${cellIndex}]`;
      assertRecord(cell, cellLabel);
      assertInteger(cell.cellIndex, `${cellLabel}.cellIndex`);
      if (cellIndices.has(cell.cellIndex)) {
        throw new Error(`${rowLabel} contains duplicate cellIndex ${cell.cellIndex}`);
      }
      cellIndices.add(cell.cellIndex);
      assertPoint(cell.translation, `${cellLabel}.translation`);
      if (cell.size !== undefined) {
        assertPoint(cell.size, `${cellLabel}.size`);
      }
    }
  }
}

function validateFocusSlot(value: unknown, label: string): asserts value is RuntimeFocusSlot {
  assertRecord(value, label);
  if (value.kind !== 'cell' && value.kind !== 'header' && value.kind !== 'footer') {
    throw new Error(`${label}.kind must be cell, header, or footer`);
  }
  assertInteger(value.rowIndex, `${label}.rowIndex`);
  if (value.kind === 'cell') {
    assertInteger(value.itemIndex, `${label}.itemIndex`);
  } else if (value.itemIndex !== undefined) {
    throw new Error(`${label}.itemIndex is only valid for cell focus`);
  }
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

function assertNonEmptyString(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
}

function assertFiniteNumber(value: unknown, label: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
}

function assertInteger(value: unknown, label: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer`);
  }
}

function assertPoint(value: unknown, label: string): asserts value is [number, number] {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error(`${label} must be a two-number tuple`);
  }
  assertFiniteNumber(value[0], `${label}[0]`);
  assertFiniteNumber(value[1], `${label}[1]`);
}

function assertIntegerArray(value: unknown, label: string): asserts value is number[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
  for (let index = 0; index < value.length; index++) {
    assertInteger(value[index], `${label}[${index}]`);
  }
}
