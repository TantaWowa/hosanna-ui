import fs from 'fs';
import os from 'os';
import path from 'path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  buildBaselineEntry,
  compareToBaseline,
  createEmptyBaselineFile,
  findBaseline,
  getMachineProfile,
  loadBaselines,
  normalizeBaselines,
  saveBaselines,
  upsertBaseline,
} from './perf-baseline.mjs';

function createTempFilePath(name: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-ui-perf-'));
  onTestFinished(() => fs.rmSync(root, { recursive: true, force: true }));
  return path.join(root, name);
}

describe('perf-baseline helper', () => {
  it('returns a deterministic machine fingerprint', () => {
    const first = getMachineProfile();
    const second = getMachineProfile();

    expect(first.fingerprint).toHaveLength(16);
    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.cpu).toBe(second.cpu);
  });

  it('returns an empty baseline file for a missing path', () => {
    const baselines = loadBaselines(createTempFilePath('missing.json'));

    expect(baselines).toEqual(createEmptyBaselineFile());
  });

  it('returns an empty baseline file for malformed json', () => {
    const malformedPath = createTempFilePath('malformed.json');
    fs.writeFileSync(malformedPath, '{not-json', 'utf-8');

    const baselines = loadBaselines(malformedPath);
    expect(baselines).toEqual(createEmptyBaselineFile());
  });

  it('returns an empty baseline file for valid json with invalid shape', () => {
    const malformedPath = createTempFilePath('invalid-shape.json');
    fs.writeFileSync(malformedPath, JSON.stringify({ baselines: {} }), 'utf-8');

    const baselines = loadBaselines(malformedPath);
    expect(baselines).toEqual(createEmptyBaselineFile());
  });

  it('normalizes baseline payloads and keeps valid entries', () => {
    const normalized = normalizeBaselines({
      _comment: 'custom',
      baselines: [{ fingerprint: 'f1', sanityDurationMs: 1000 }, null, { no: 'fingerprint' }],
    });

    expect(normalized._comment).toBe('custom');
    expect(normalized.baselines).toHaveLength(1);
    expect(normalized.baselines[0].fingerprint).toBe('f1');
    expect(normalized.baselines[0].suiteDurationMs).toBe(1000);
  });

  it('saves and reloads baselines from an explicit path', () => {
    const filePath = createTempFilePath('baselines.json');
    const baselines = createEmptyBaselineFile();
    const entry = buildBaselineEntry(
      {
        fingerprint: 'save-load',
        cpu: 'Test CPU',
        cpuCores: 8,
        totalMemoryGB: 32,
        platform: 'darwin',
        arch: 'arm64',
      },
      12345,
      25,
    );

    upsertBaseline(baselines, entry);
    saveBaselines(baselines, filePath);

    expect(loadBaselines(filePath)).toEqual(baselines);
  });

  it('finds the matching baseline entry', () => {
    const baselines = {
      _comment: 'test',
      baselines: [
        buildBaselineEntry(
          {
            fingerprint: 'aaa',
            cpu: 'CPU A',
            cpuCores: 4,
            totalMemoryGB: 16,
            platform: 'linux',
            arch: 'x64',
          },
          5000,
        ),
        buildBaselineEntry(
          {
            fingerprint: 'bbb',
            cpu: 'CPU B',
            cpuCores: 12,
            totalMemoryGB: 64,
            platform: 'darwin',
            arch: 'arm64',
          },
          7000,
        ),
      ],
    };

    expect(findBaseline(baselines, 'bbb')?.cpu).toBe('CPU B');
    expect(findBaseline(baselines, 'missing')).toBeUndefined();
  });

  it('upserts new and existing baselines', () => {
    const baselines = createEmptyBaselineFile();
    const firstEntry = buildBaselineEntry(
      {
        fingerprint: 'same-machine',
        cpu: 'CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      5000,
    );

    upsertBaseline(baselines, firstEntry);
    expect(baselines.baselines).toHaveLength(1);

    const updatedEntry = buildBaselineEntry(
      {
        fingerprint: 'same-machine',
        cpu: 'CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      6500,
    );

    upsertBaseline(baselines, updatedEntry);
    expect(baselines.baselines).toHaveLength(1);
    expect(baselines.baselines[0].sanityDurationMs).toBe(6500);
    expect(baselines.baselines[0].suiteDurationMs).toBe(6500);
  });

  it('warns when no baseline exists', () => {
    const result = compareToBaseline(undefined, 5000, {
      fingerprint: 'abc123',
      cpu: 'Test CPU',
      cpuCores: 4,
      totalMemoryGB: 16,
      platform: 'linux',
      arch: 'x64',
    });

    expect(result.status).toBe('warn_no_baseline');
    expect(result.message).toContain('No performance baseline found');
  });

  it('passes when runtime is within tolerance', () => {
    const baseline = buildBaselineEntry(
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      10000,
      30,
    );

    const result = compareToBaseline(
      baseline,
      13000,
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      {},
    );

    expect(result.status).toBe('pass');
  });

  it('fails when runtime exceeds tolerance', () => {
    const baseline = buildBaselineEntry(
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      10000,
      30,
    );

    const result = compareToBaseline(
      baseline,
      13001,
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      {},
    );

    expect(result.status).toBe('fail_regression');
    expect(result.overagePercent).toBeCloseTo(30.01, 2);
  });

  it('fails when an individual test exceeds tolerance even if whole suite is within tolerance', () => {
    const baseline = buildBaselineEntry(
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      10000,
      30,
      {
        'suite a test 1': 100,
      },
    );

    const result = compareToBaseline(
      baseline,
      10500,
      {
        fingerprint: 'abc123',
        cpu: 'Test CPU',
        cpuCores: 4,
        totalMemoryGB: 16,
        platform: 'linux',
        arch: 'x64',
      },
      {
        'suite a test 1': 131,
      },
    );

    expect(result.status).toBe('fail_regression');
    expect(result.perTestComparisons?.[0].testName).toBe('suite a test 1');
  });
});
