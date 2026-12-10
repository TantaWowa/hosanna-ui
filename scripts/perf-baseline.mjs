import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

export const DEFAULT_TOLERANCE_PERCENT = 30;
export const BASELINES_FILENAME = 'perf-baselines.json';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getRepoRoot() {
  return path.resolve(__dirname, '..');
}

export function getBaselineFilePath(rootDir = getRepoRoot()) {
  return path.resolve(rootDir, BASELINES_FILENAME);
}

export function createEmptyBaselineFile() {
  return {
    _comment:
      'Performance baselines for sanity timing tests. Keyed by machine hardware fingerprint. Editable by humans. ' +
      'Each entry represents a known machine profile with expected whole-suite and per-test durations and acceptable tolerance. ' +
      'When a new machine runs the sanity suite for the first time, it auto-records a baseline here. ' +
      'Humans can then review and adjust suiteDurationMs, testDurationsMs, and tolerancePercent values.',
    baselines: [],
  };
}

export function getMachineProfile() {
  const cpus = os.cpus();
  const cpuModel = cpus.length > 0 ? cpus[0].model.trim() : 'unknown';
  const cpuCores = cpus.length;
  const totalMemoryGB = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const platform = os.platform();
  const arch = os.arch();

  const fingerprintData = `${cpuModel}|${cpuCores}|${totalMemoryGB}|${platform}|${arch}`;
  const fingerprint = crypto.createHash('sha256').update(fingerprintData).digest('hex').slice(0, 16);

  return { fingerprint, cpu: cpuModel, cpuCores, totalMemoryGB, platform, arch };
}

export function loadBaselines(filePath = getBaselineFilePath()) {
  if (!fs.existsSync(filePath)) {
    return createEmptyBaselineFile();
  }

  try {
    return normalizeBaselines(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
  } catch {
    return createEmptyBaselineFile();
  }
}

export function normalizeBaselines(rawBaselines) {
  if (!rawBaselines || typeof rawBaselines !== 'object') {
    return createEmptyBaselineFile();
  }

  if (!Array.isArray(rawBaselines.baselines)) {
    return createEmptyBaselineFile();
  }

  const normalized = createEmptyBaselineFile();
  if (typeof rawBaselines._comment === 'string') {
    normalized._comment = rawBaselines._comment;
  }

  normalized.baselines = rawBaselines.baselines
    .filter((baseline) => baseline && typeof baseline === 'object' && typeof baseline.fingerprint === 'string')
    .map((baseline) => normalizeBaselineEntry(baseline));
  return normalized;
}

function normalizeBaselineEntry(baseline) {
  const normalized = { ...baseline };
  const suiteDurationMs = Number.isFinite(normalized.suiteDurationMs)
    ? normalized.suiteDurationMs
    : Number.isFinite(normalized.sanityDurationMs)
      ? normalized.sanityDurationMs
      : undefined;

  if (Number.isFinite(suiteDurationMs)) {
    normalized.suiteDurationMs = Math.round(suiteDurationMs);
    normalized.sanityDurationMs = Math.round(suiteDurationMs); // Backward compatibility for older tooling.
  }

  if (!normalized.testDurationsMs || typeof normalized.testDurationsMs !== 'object') {
    normalized.testDurationsMs = {};
  }

  normalized.testDurationsMs = Object.fromEntries(
    Object.entries(normalized.testDurationsMs).filter(([key, value]) => {
      return typeof key === 'string' && Number.isFinite(value);
    }).map(([key, value]) => [key, Math.round(value)]),
  );

  return normalized;
}

export function saveBaselines(baselines, filePath = getBaselineFilePath()) {
  fs.writeFileSync(filePath, JSON.stringify(baselines, null, 2) + '\n', 'utf-8');
}

export function findBaseline(baselines, fingerprint) {
  return baselines.baselines.find((baseline) => baseline.fingerprint === fingerprint);
}

export function upsertBaseline(baselines, entry) {
  const existingIndex = baselines.baselines.findIndex((baseline) => baseline.fingerprint === entry.fingerprint);
  if (existingIndex >= 0) {
    baselines.baselines[existingIndex] = entry;
  } else {
    baselines.baselines.push(entry);
  }
}

export function buildBaselineEntry(profile, durationMs, tolerancePercent = DEFAULT_TOLERANCE_PERCENT, testDurationsMs = {}) {
  const normalizedSuiteDuration = Math.round(durationMs);
  const normalizedTestDurations = Object.fromEntries(
    Object.entries(testDurationsMs)
      .filter(([key, value]) => typeof key === 'string' && Number.isFinite(value))
      .map(([key, value]) => [key, Math.round(value)]),
  );

  return {
    fingerprint: profile.fingerprint,
    label: `${profile.cpu} (${profile.cpuCores} cores, ${profile.totalMemoryGB}GB)`,
    cpu: profile.cpu,
    cpuCores: profile.cpuCores,
    totalMemoryGB: profile.totalMemoryGB,
    platform: profile.platform,
    arch: profile.arch,
    suiteDurationMs: normalizedSuiteDuration,
    sanityDurationMs: normalizedSuiteDuration,
    testDurationsMs: normalizedTestDurations,
    tolerancePercent,
    updatedAt: new Date().toISOString(),
  };
}

export function compareToBaseline(baseline, actualDurationMs, profile, actualTestDurationsMs = {}) {
  if (!baseline) {
    return {
      status: 'warn_no_baseline',
      message:
        `⚠️  No performance baseline found for this machine (${profile.cpu}, ${profile.cpuCores} cores, ${profile.totalMemoryGB}GB RAM, ${profile.platform}/${profile.arch}).\n` +
        `   Fingerprint: ${profile.fingerprint}\n` +
        `   Assuming baseline is safe for this run.\n` +
        `   To manually set a baseline, edit ${BASELINES_FILENAME}.`,
      actualDurationMs,
      actualTestDurationsMs,
    };
  }

  const baselineSuiteDuration = baseline.suiteDurationMs ?? baseline.sanityDurationMs;
  const tolerancePercent = baseline.tolerancePercent ?? DEFAULT_TOLERANCE_PERCENT;
  const threshold = baselineSuiteDuration * (1 + tolerancePercent / 100);
  const perTestComparisons = comparePerTestDurations(baseline.testDurationsMs ?? {}, actualTestDurationsMs, tolerancePercent);
  const hasPerTestRegression = perTestComparisons.some((comparison) => comparison.status === 'fail_regression');

  if (actualDurationMs <= threshold && !hasPerTestRegression) {
    const perTestSummary = summarizePerTestComparisons(perTestComparisons);
    return {
      status: 'pass',
      message:
        `✅ Sanity test duration ${fmtMs(actualDurationMs)} is within tolerance ` +
        `(baseline: ${fmtMs(baselineSuiteDuration)}, tolerance: ${tolerancePercent}%, ` +
        `threshold: ${fmtMs(threshold)}).${perTestSummary}`,
      baselineDurationMs: baselineSuiteDuration,
      actualDurationMs,
      tolerancePercent,
      perTestComparisons,
    };
  }

  const overagePercent = ((actualDurationMs - baselineSuiteDuration) / baselineSuiteDuration) * 100;
  const perTestFailures = perTestComparisons
    .filter((comparison) => comparison.status === 'fail_regression')
    .map((comparison) => {
      return `   - ${comparison.testName}: ${fmtMs(comparison.actualDurationMs)} vs ${fmtMs(comparison.baselineDurationMs)} ` +
        `(+${comparison.overagePercent.toFixed(1)}%, threshold ${fmtMs(comparison.thresholdMs)})`;
    });

  return {
    status: 'fail_regression',
    message:
      `❌ PERFORMANCE REGRESSION DETECTED\n` +
      `   Sanity test duration: ${fmtMs(actualDurationMs)}\n` +
      `   Baseline:             ${fmtMs(baselineSuiteDuration)}\n` +
      `   Tolerance:            ${tolerancePercent}%\n` +
      `   Threshold:            ${fmtMs(threshold)}\n` +
      `   Overage:              +${overagePercent.toFixed(1)}%\n` +
      `   Machine:              ${baseline.label} (${baseline.fingerprint})\n` +
      (perTestFailures.length > 0 ? `\n   Per-test regressions:\n${perTestFailures.join('\n')}\n` : '\n') +
      `   If this increase is expected, update the baseline in ${BASELINES_FILENAME}\n` +
      `   or increase the tolerancePercent for this machine.`,
    baselineDurationMs: baselineSuiteDuration,
    actualDurationMs,
    tolerancePercent,
    overagePercent,
    perTestComparisons,
  };
}

function comparePerTestDurations(baselineDurations, actualDurations, tolerancePercent) {
  const comparisons = [];
  for (const [testName, actualDuration] of Object.entries(actualDurations)) {
    if (!Number.isFinite(actualDuration)) {
      continue;
    }

    const baselineDuration = baselineDurations[testName];
    if (!Number.isFinite(baselineDuration)) {
      comparisons.push({
        testName,
        status: 'new_test',
        actualDurationMs: actualDuration,
      });
      continue;
    }

    const thresholdMs = baselineDuration * (1 + tolerancePercent / 100);
    if (actualDuration <= thresholdMs) {
      comparisons.push({
        testName,
        status: 'pass',
        baselineDurationMs: baselineDuration,
        actualDurationMs: actualDuration,
        thresholdMs,
      });
      continue;
    }

    comparisons.push({
      testName,
      status: 'fail_regression',
      baselineDurationMs: baselineDuration,
      actualDurationMs: actualDuration,
      thresholdMs,
      overagePercent: ((actualDuration - baselineDuration) / baselineDuration) * 100,
    });
  }

  return comparisons.sort((a, b) => {
    const overA = a.overagePercent ?? -Infinity;
    const overB = b.overagePercent ?? -Infinity;
    return overB - overA;
  });
}

function summarizePerTestComparisons(comparisons) {
  if (!Array.isArray(comparisons) || comparisons.length === 0) {
    return '';
  }

  const failedCount = comparisons.filter((comparison) => comparison.status === 'fail_regression').length;
  const newCount = comparisons.filter((comparison) => comparison.status === 'new_test').length;
  return ` Per-test: ${comparisons.length} measured, ${failedCount} regressions, ${newCount} new tests.`;
}

export function fmtMs(ms) {
  if (ms < 1000) {
    return `${Math.round(ms)}ms`;
  }

  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(2)}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds - minutes * 60;
  return `${minutes}m ${remainingSeconds.toFixed(1)}s`;
}
