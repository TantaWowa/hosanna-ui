import { describe, expect, it } from 'vitest';
import {
  candidateApprovalInstruction,
  summarizeUnapprovedCandidate,
  validateUnapprovedCandidateArtifact,
} from './candidate-artifact';

const validCandidate = () => ({
  schemaVersion: 4,
  fixture: 'new-rig',
  scenarios: [{
    variant: 'default',
    strategy: 'fixed',
    scenario: 'initial',
    focusedIndices: [0, 0],
    targetIndices: [0, 0],
    virtualY: 0,
    targetVirtualY: 0,
    isAnimating: false,
    visibleRange: [0, 0],
    stickyRowIndices: [],
    rows: [{
      rowIndex: 0,
      rowLabel: 'row-0',
      isSticky: false,
      translation: [0, 0],
      cells: [{ cellIndex: 0, translation: [0, 0], size: [100, 50] }],
    }],
  }],
});

describe('unapproved CollectionView candidate validation', () => {
  it('accepts a complete settled schema-v4 candidate and summarizes it', () => {
    const artifact = validateUnapprovedCandidateArtifact(validCandidate());
    expect(summarizeUnapprovedCandidate(artifact)).toEqual({
      fixture: 'new-rig',
      scenarioCount: 1,
      scenarioKeys: ['default:fixed:initial'],
      strategies: ['fixed'],
      variants: ['default'],
    });
  });

  it('rejects duplicate scenario keys', () => {
    const candidate = validCandidate();
    candidate.scenarios.push(structuredClone(candidate.scenarios[0]));
    expect(() => validateUnapprovedCandidateArtifact(candidate))
      .toThrow('Duplicate candidate scenario key "default:fixed:initial"');
  });

  it('rejects an unsettled scenario', () => {
    const candidate = validCandidate();
    candidate.scenarios[0].targetVirtualY = 10;
    expect(() => validateUnapprovedCandidateArtifact(candidate))
      .toThrow('is not settled');
  });

  it('rejects duplicate row and cell indices', () => {
    const duplicateRowCandidate = validCandidate();
    duplicateRowCandidate.scenarios[0].rows.push(structuredClone(duplicateRowCandidate.scenarios[0].rows[0]));
    expect(() => validateUnapprovedCandidateArtifact(duplicateRowCandidate))
      .toThrow('duplicate rowIndex 0');

    const duplicateCellCandidate = validCandidate();
    duplicateCellCandidate.scenarios[0].rows[0].cells.push(
      structuredClone(duplicateCellCandidate.scenarios[0].rows[0].cells[0]),
    );
    expect(() => validateUnapprovedCandidateArtifact(duplicateCellCandidate))
      .toThrow('duplicate cellIndex 0');
  });

  it('provides an explicit, fixture-specific human approval instruction', () => {
    expect(candidateApprovalInstruction('new-rig')).toBe(
      'I reviewed the complete CollectionView candidate for "new-rig", including its documented fixture, full scenario matrix, and captured behavioral values. I approve it for promotion into checked-in baselines and approved comparator mappings.',
    );
  });
});
