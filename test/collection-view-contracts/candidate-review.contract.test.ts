import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  candidateApprovalInstruction,
  readExternalCandidateArtifact,
  summarizeUnapprovedCandidate,
} from './candidate-artifact';

const capturePath = process.env.HOSANNA_CV_CAPTURE_FILE;
const requireCandidate = process.env.HOSANNA_REQUIRE_CV_CANDIDATE_REVIEW === '1';
const captureSchemaVersion = capturePath === undefined
  ? undefined
  : (JSON.parse(readFileSync(capturePath, 'utf8')) as { schemaVersion?: unknown }).schemaVersion;
const isUnapprovedCandidate = captureSchemaVersion === 4;

describe('CollectionView unapproved schema-v4 candidate review', () => {
  it.runIf(isUnapprovedCandidate)('is structurally complete, uniquely keyed and settled', () => {
    const artifact = readExternalCandidateArtifact(capturePath as string);
    const summary = summarizeUnapprovedCandidate(artifact);

    expect(summary.fixture).toBe(artifact.fixture);
    expect(summary.scenarioCount).toBe(artifact.scenarios.length);
    expect(summary.scenarioKeys).toHaveLength(artifact.scenarios.length);

    console.info([
      'UNAPPROVED CollectionView candidate passed structural review.',
      `Fixture: ${summary.fixture}`,
      `Scenarios: ${summary.scenarioCount}`,
      `Strategies: ${summary.strategies.join(', ')}`,
      `Variants: ${summary.variants.filter(Boolean).join(', ') || '(none)'}`,
      'No behavioral values were approved or promoted.',
      '',
      'CANDIDATE — HUMAN APPROVAL REQUIRED',
      'Agent action: STOP before adding approved baselines, gzip candidates or comparator mappings.',
      'Structural review does not prove that the captured scenarios form the intended full matrix.',
      'Any still-active row animation or unexpected focus/target mismatch must be marked',
      'UNRESOLVED TECHNICAL OBSERVATION — EXCLUDED FROM APPROVAL.',
      'After reviewing the complete matrix and values, the human may give this separate instruction:',
      candidateApprovalInstruction(summary.fixture),
    ].join('\n'));
  });

  it.runIf(requireCandidate && capturePath === undefined)('requires HOSANNA_CV_CAPTURE_FILE', () => {
    throw new Error('Set HOSANNA_CV_CAPTURE_FILE to an unapproved schema-v4 CollectionView candidate artifact');
  });
});
