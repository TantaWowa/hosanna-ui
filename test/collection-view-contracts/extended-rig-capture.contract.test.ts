import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CandidateRigArtifact } from './candidate-artifact';
import { candidateScenarioKey, readCandidateRigArtifact } from './candidate-artifact';
import { normalizeGeometryCapture } from './geometry-contract';

const directories = {
  'vertical-focus-strategies': 'vertical-focus-strategies-rig',
  'horizontal-focus-strategies': 'horizontal-focus-strategies-rig',
  'season-list': 'season-list-rig',
  'variable-cell-width': 'variable-cell-width-rig',
  'sticky-rows-hybrid-long-press': 'sticky-rows-hybrid-long-press-rig',
  'vertical-sticky-focus-rect': 'vertical-sticky-focus-rect-rig',
} as const;
const capturePath = process.env.HOSANNA_CV_CAPTURE_FILE;
const requireCapture = process.env.HOSANNA_REQUIRE_CV_CAPTURE === '1';
const captureSchemaVersion = capturePath === undefined
  ? undefined
  : (JSON.parse(readFileSync(capturePath, 'utf8')) as { schemaVersion?: unknown }).schemaVersion;
const isExtendedCapture = capturePath !== undefined && captureSchemaVersion === 4;

describe('HUMAN-MAINTAINED extended CollectionView browser candidates', () => {
  for (const [fixture, directory] of Object.entries(directories)) {
    it(`${fixture} candidate has unique settled scenario keys`, () => {
      let artifact: CandidateRigArtifact;
      try {
        artifact = readCandidateRigArtifact(directory);
      } catch {
        return;
      }
      const keys = artifact.scenarios.map(candidateScenarioKey);
      expect(new Set(keys).size).toBe(keys.length);
      expect(artifact.scenarios.every((scenario) =>
        !scenario.isAnimating && scenario.virtualY === scenario.targetVirtualY)).toBe(true);
    });
  }

  it.runIf(isExtendedCapture)('matches the corresponding checked-in candidate exactly', () => {
    const capture = JSON.parse(readFileSync(capturePath as string, 'utf8')) as CandidateRigArtifact;
    const directory = directories[capture.fixture as keyof typeof directories];
    expect(directory, `No extended contract registered for ${capture.fixture}`).toBeDefined();
    const candidate = readCandidateRigArtifact(directory);
    expect(capture.schemaVersion).toBe(4);
    expect(capture.scenarios.map(normalizeGeometryCapture)).toEqual(
      candidate.scenarios.map(normalizeGeometryCapture),
    );
  });

  it.runIf(requireCapture && capturePath === undefined)('requires HOSANNA_CV_CAPTURE_FILE', () => {
    throw new Error('Set HOSANNA_CV_CAPTURE_FILE to a CollectionView browser artifact');
  });
});
