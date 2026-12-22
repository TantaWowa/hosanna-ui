#!/usr/bin/env node

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MIN_VALID_SAMPLES = 3;

function assertFiniteSamples(result, label) {
  if (!Array.isArray(result.samples)) {
    throw new Error(`${label} result must contain a samples array`);
  }

  const samples = result.samples.filter((sample) => Number.isFinite(sample));
  if (samples.length < MIN_VALID_SAMPLES) {
    throw new Error(`${label} result needs at least ${MIN_VALID_SAMPLES} valid samples; received ${samples.length}`);
  }
  return samples;
}

export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];

  return {
    averageMs: samples.reduce((total, sample) => total + sample, 0) / samples.length,
    medianMs: median,
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
  };
}

export function assertStyleMeasurements(result, launches, expected = result.scenarioEvidenceSamples?.[0]) {
  const batches = launches * 4;
  assert.equal(result.resolutionsPerBatch, 350, 'Expected 350 resolutions per batch');
  assert.equal(result.warmupRuns, 2, 'Expected two style warmups');
  assert.equal(result.samples?.length, batches, `Missing uncached style timings (expected ${batches} batches)`);
  assert.equal(result.uncachedLookupSamples?.length, batches, 'Missing uncached lookup timings');
  assert.equal(result.cachedLookupSamples?.length, batches, 'Missing cached lookup timings');
  for (const series of [result.samples, result.uncachedLookupSamples, result.cachedLookupSamples]) {
    assert.ok(series.every(ms => Number.isInteger(ms) && ms > 0), 'Invalid style timings');
  }
  assert.equal(result.launchCycles ?? 1, launches, 'Unexpected style launch count');
  assert.equal(result.scenarioEvidenceSamples?.length, launches, 'Missing style launch evidence');
  assert.ok(expected?.card && expected.resolved && expected.callback && expected.observed, 'Missing style resolution evidence');
  assert.ok(expected.errors?.length === 3 && expected.errors.every(message => typeof message === 'string' && message.length > 0),
    'Missing constraint errors');
  for (const evidence of result.scenarioEvidenceSamples) {
    assert.deepStrictEqual(evidence, expected, 'Style resolution outputs or errors changed');
  }
}

export function compareResults(baseline, candidate) {
  if (baseline.timingProtocol !== candidate.timingProtocol) throw new Error('Benchmark timing protocol mismatch');
  if (baseline.scenario !== candidate.scenario) {
    throw new Error(`Scenario mismatch: ${String(baseline.scenario)} !== ${String(candidate.scenario)}`);
  }
  if (baseline.platform !== candidate.platform) {
    throw new Error(`Platform mismatch: ${String(baseline.platform)} !== ${String(candidate.platform)}`);
  }
  if (baseline.startIndex !== candidate.startIndex || baseline.targetIndex !== candidate.targetIndex) {
    throw new Error('Benchmark index range does not match');
  }

  const baselineSamples = assertFiniteSamples(baseline, 'Baseline');
  const candidateSamples = assertFiniteSamples(candidate, 'Candidate');
  const baselineSummary = summarize(baselineSamples);
  const candidateSummary = summarize(candidateSamples);
  const baselineValidMeasuredRuns = Number.isFinite(baseline.validMeasuredRuns)
    ? baseline.validMeasuredRuns
    : baselineSamples.length;
  const candidateValidMeasuredRuns = Number.isFinite(candidate.validMeasuredRuns)
    ? candidate.validMeasuredRuns
    : candidateSamples.length;
  const baselineInvalidMeasuredRuns = Number.isFinite(baseline.invalidMeasuredRuns)
    ? baseline.invalidMeasuredRuns
    : 0;
  const candidateInvalidMeasuredRuns = Number.isFinite(candidate.invalidMeasuredRuns)
    ? candidate.invalidMeasuredRuns
    : 0;
  const medianChangePercent = baselineSummary.medianMs === 0
    ? 0
    : ((candidateSummary.medianMs - baselineSummary.medianMs) / baselineSummary.medianMs) * 100;
  const styles = baseline.scenario === 'app-config-styles';
  if (styles) {
    assertStyleMeasurements(baseline, 3);
    assertStyleMeasurements(candidate, 3, baseline.scenarioEvidenceSamples[0]);
  }
  const metricNames = styles ? ['uncachedLookupSamples', 'cachedLookupSamples'] : [
    'tickCountSamples',
    'tickTotalDurationSamples',
    'tickMaxDurationSamples',
    'slowFrame16Samples',
    'slowFrame33Samples',
    'viewManagerTickCountSamples',
    'viewManagerTickTotalDurationSamples',
    'viewManagerTickMaxDurationSamples',
    'viewManagerDirtyStatePassCountSamples',
    'viewManagerLayoutPassCountSamples',
    'viewManagerCleanupPassCountSamples',
    'focusManagerTickCountSamples',
    'focusManagerTickTotalDurationSamples',
    'focusManagerTickMaxDurationSamples',
    'viewFragmentUpdateCountSamples',
    'sceneGraphNodeUpdateCountSamples',
    'sceneGraphDirectFieldWriteCountSamples',
    'sceneGraphDirectVisibleWriteCountSamples',
    'sceneGraphDirectTranslationWriteCountSamples',
    'sceneGraphAppendChildCountSamples',
    'sceneGraphAppendChildrenCountSamples',
    'sceneGraphCreateChildCountSamples',
    'sceneGraphCreateChildrenCountSamples',
    'sceneGraphInsertChildCountSamples',
    'sceneGraphInsertChildrenCountSamples',
    'sceneGraphRemoveChildCountSamples',
    'sceneGraphRemoveChildIndexCountSamples',
    'sceneGraphRemoveChildrenCountSamples',
    'sceneGraphRemoveChildrenIndexCountSamples',
    'sceneGraphReparentCountSamples',
    'sceneGraphReplaceChildCountSamples',
    'sceneGraphReplaceChildrenCountSamples',
    'createObjectCountSamples',
    'sceneGraphObserveFieldCountSamples',
    'sceneGraphObserveFieldScopedCountSamples',
    'sceneGraphUnobserveFieldCountSamples',
    'sceneGraphUnobserveFieldScopedCountSamples',
    'sceneGraphCallFuncCountSamples',
    'asyncTaskDispatchCountSamples',
    'asyncManagerCommandObserverCallbackCountSamples',
  ];
  for (const name of ['activeTickCountSamples', 'idleTickCountSamples', 'activeTickTotalDurationSamples', 'idleTickTotalDurationSamples']) {
    if (baseline.timingProtocol === 'cv-tick-v2' || baseline[name] !== undefined || candidate[name] !== undefined) {
      if (!Array.isArray(baseline[name]) || !Array.isArray(candidate[name]) || baseline[name].length !== baseline.samples.length || candidate[name].length !== candidate.samples.length) throw new Error(`Incomplete timing partition: ${name}`);
      metricNames.push(name);
    }
  }
  const metrics = {};
  for (const name of metricNames) {
    const baselineMetricSamples = assertMetricSamples(baseline, name, 'Baseline');
    const candidateMetricSamples = assertMetricSamples(candidate, name, 'Candidate');
    metrics[name] = {
      baselineSamples: baselineMetricSamples,
      candidateSamples: candidateMetricSamples,
      baselineSummary: summarize(baselineMetricSamples),
      candidateSummary: summarize(candidateMetricSamples),
    };
  }
  const sceneGraphDirectFields = compareFieldSamples(
    baseline.sceneGraphDirectFieldWritesByNameSamples,
    candidate.sceneGraphDirectFieldWritesByNameSamples,
  );

  return {
    scenario: baseline.scenario,
    platform: baseline.platform,
    startIndex: baseline.startIndex,
    targetIndex: baseline.targetIndex,
    baselineRevision: baseline.revision,
    candidateRevision: candidate.revision,
    baselineLaunchCycles: baseline.launchCycles,
    candidateLaunchCycles: candidate.launchCycles,
    baselineSamples,
    candidateSamples,
    baselineSummary,
    candidateSummary,
    baselineValidMeasuredRuns,
    candidateValidMeasuredRuns,
    baselineInvalidMeasuredRuns,
    candidateInvalidMeasuredRuns,
    medianChangePercent,
    metrics,
    sceneGraphDirectFields,
  };
}

function compareFieldSamples(baselineSamples, candidateSamples) {
  if (!Array.isArray(baselineSamples) || !Array.isArray(candidateSamples)) return {};
  const fieldNames = new Set();
  for (const sample of [...baselineSamples, ...candidateSamples]) {
    if (sample && typeof sample === 'object') Object.keys(sample).forEach(name => fieldNames.add(name));
  }
  const result = {};
  for (const name of [...fieldNames].sort()) {
    const baselineValues = baselineSamples.map(sample => Number(sample?.[name] ?? 0));
    const candidateValues = candidateSamples.map(sample => Number(sample?.[name] ?? 0));
    result[name] = {
      baselineSummary: summarize(baselineValues),
      candidateSummary: summarize(candidateValues),
    };
  }
  return result;
}

function assertMetricSamples(result, name, label) {
  const samples = result[name];
  if (!Array.isArray(samples) || samples.length < MIN_VALID_SAMPLES || samples.some(sample => !Number.isFinite(sample))) {
    throw new Error(`${label} result needs at least ${MIN_VALID_SAMPLES} valid ${name}`);
  }
  return samples;
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function calculateDifferencePercent(baseline, candidate) {
  if (baseline === 0) return candidate === 0 ? 0 : undefined;
  return ((candidate - baseline) / baseline) * 100;
}

function formatDifference(baseline, candidate) {
  const difference = calculateDifferencePercent(baseline, candidate);
  if (difference === undefined) return 'n/a';
  return `${difference > 0 ? '+' : ''}${difference.toFixed(1)}%`;
}

const ANSI = {
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  orange: '\u001b[38;5;208m',
  red: '\u001b[31m',
  reset: '\u001b[0m',
};

function colorDifference(text, difference, enabled) {
  if (!enabled) return text;
  const color = difference === undefined || difference > 10
    ? ANSI.red
    : difference > 5
      ? ANSI.orange
      : difference > 2
        ? ANSI.yellow
        : ANSI.green;
  return `${color}${text}${ANSI.reset}`;
}

function formatMetricRow(row, widths, colorEnabled) {
  const difference = row.difference.padStart(widths.difference);
  return `${row.metric.padEnd(widths.metric)} | ${row.baseline.padStart(widths.baseline)} | ${row.candidate.padStart(widths.candidate)} | ${colorDifference(difference, row.differencePercent, colorEnabled)} | ${row.meaning}`;
}

export function formatComparison(comparison, options = {}) {
  const colorEnabled = options.color ?? (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
  const sign = comparison.medianChangePercent > 0 ? '+' : '';
  const lines = [
    `Scenario: ${comparison.scenario}`,
    `Platform: ${comparison.platform}`,
    '',
    `Baseline: ${comparison.baselineRevision ?? 'unknown'}`,
    `Candidate: ${comparison.candidateRevision ?? 'unknown'}`,
    '',
    `Baseline samples:  [${comparison.baselineSamples.join(', ')}]`,
    `Candidate samples: [${comparison.candidateSamples.join(', ')}]`,
    `Baseline valid trajectories: ${comparison.baselineValidMeasuredRuns}/${comparison.baselineValidMeasuredRuns + comparison.baselineInvalidMeasuredRuns} attempts (${comparison.baselineInvalidMeasuredRuns} discarded)`,
    `Candidate valid trajectories: ${comparison.candidateValidMeasuredRuns}/${comparison.candidateValidMeasuredRuns + comparison.candidateInvalidMeasuredRuns} attempts (${comparison.candidateInvalidMeasuredRuns} discarded)`,
    '',
    `Elapsed-time change: ${colorDifference(`${sign}${comparison.medianChangePercent.toFixed(1)}%`, comparison.medianChangePercent, colorEnabled)}`,
    '',
    `Launch cycles per revision: ${comparison.baselineLaunchCycles ?? 1}`,
    '',
  ];
  const definitions = {
    uncachedLookupSamples: ['Uncached lookups', ' ms', '350 AppConfig.get calls with the cache disabled.'],
    cachedLookupSamples: ['Cached lookups', ' ms', '350 lookups with the resolved card already cached.'],
    tickCountSamples: ['Measured ticks', '', 'All CollectionView ticks until completion polling, including idle ticks.'],
    activeTickCountSamples: ['Active ticks', '', 'Ticks animating at entry or exit; includes the final settling tick.'],
    idleTickCountSamples: ['Idle ticks', '', 'Ticks not animating at entry or exit, including the completion-polling tail.'],
    activeTickTotalDurationSamples: ['Active tick work', ' ms', 'Work in active ticks; use the paired active tick count when normalizing.'],
    idleTickTotalDurationSamples: ['Idle tick work', ' ms', 'Work outside active ticks; retained in total tick work.'],
    tickTotalDurationSamples: ['Total tick work', ' ms', 'Cumulative CollectionView tick execution time; lower is better.'],
    tickMaxDurationSamples: ['Maximum tick work', ' ms', 'Slowest single CollectionView tick; lower is better.'],
    slowFrame16Samples: ['Tick gaps >16.7 ms', '', 'Reported tick intervals above 16.7 ms; this is not a confirmed dropped-frame count.'],
    slowFrame33Samples: ['Tick gaps >33.3 ms', '', 'Reported tick intervals above 33.3 ms; lower generally indicates fewer long scheduling gaps.'],
    viewManagerTickCountSamples: ['ViewManager ticks', '', 'ViewManager _tick() calls during the measured scroll.'],
    viewManagerTickTotalDurationSamples: ['ViewManager total work', ' ms', 'Cumulative ViewManager tick execution time; lower is better.'],
    viewManagerTickMaxDurationSamples: ['ViewManager max work', ' ms', 'Slowest single ViewManager tick; lower is better.'],
    viewManagerDirtyStatePassCountSamples: ['VM dirty-state passes', '', 'Ticks where ViewManager entered dirty-view state processing.'],
    viewManagerLayoutPassCountSamples: ['VM layout passes', '', 'Ticks where ViewManager entered invalidated-layout processing.'],
    viewManagerCleanupPassCountSamples: ['VM cleanup passes', '', 'Ticks where ViewManager entered pending-cleanup processing.'],
    focusManagerTickCountSamples: ['FocusManager ticks', '', 'FocusManager _tick() calls during the measured scroll.'],
    focusManagerTickTotalDurationSamples: ['FocusManager total work', ' ms', 'Cumulative FocusManager tick execution time; lower is better.'],
    focusManagerTickMaxDurationSamples: ['FocusManager max work', ' ms', 'Slowest single FocusManager tick; lower is better.'],
    viewFragmentUpdateCountSamples: ['ViewFragment updates', '', 'Logical fragment data/status update calls; lower is usually better for the same output.'],
    sceneGraphNodeUpdateCountSamples: ['SG node updates', '', 'SceneGraph node update() calls; Web is authoritative, Roku is supporting only.'],
    sceneGraphDirectFieldWriteCountSamples: ['SG direct field writes', '', 'Direct SceneGraph field assignments outside update()/setFields(); Web is authoritative.'],
    sceneGraphDirectVisibleWriteCountSamples: ['SG direct visible writes', '', 'Direct node.visible assignments; Web is authoritative, Roku may report zero.'],
    sceneGraphDirectTranslationWriteCountSamples: ['SG direct translation writes', '', 'Direct node.translation assignments; Web is authoritative, Roku may report zero.'],
    sceneGraphAppendChildCountSamples: ['SG appendChild calls', '', 'SceneGraph appendChild() calls; unexpected growth suggests extra materialization.'],
    sceneGraphAppendChildrenCountSamples: ['SG appendChildren calls', '', 'SceneGraph appendChildren() batch calls; inspect together with single-child calls.'],
    sceneGraphCreateChildCountSamples: ['SG createChild calls', '', 'SceneGraph createChild() calls that create and append one node.'],
    sceneGraphCreateChildrenCountSamples: ['SG createChildren calls', '', 'SceneGraph createChildren() batch calls that create and append nodes.'],
    sceneGraphInsertChildCountSamples: ['SG insertChild calls', '', 'SceneGraph insertChild() calls that place or move one child at an index.'],
    sceneGraphInsertChildrenCountSamples: ['SG insertChildren calls', '', 'SceneGraph insertChildren() batch calls; may also invoke insertChild() internally.'],
    sceneGraphRemoveChildCountSamples: ['SG removeChild calls', '', 'SceneGraph removeChild() calls; unexpected growth suggests extra recycling churn.'],
    sceneGraphRemoveChildIndexCountSamples: ['SG removeChildIndex calls', '', 'SceneGraph removeChildIndex() calls; may also invoke removeChild() internally.'],
    sceneGraphRemoveChildrenCountSamples: ['SG removeChildren calls', '', 'SceneGraph removeChildren() batch calls; may also invoke removeChild() internally.'],
    sceneGraphRemoveChildrenIndexCountSamples: ['SG removeChildrenIndex calls', '', 'SceneGraph indexed range-removal calls; may invoke other removal methods internally.'],
    sceneGraphReparentCountSamples: ['SG reparent calls', '', 'SceneGraph reparent() calls that move a node to another parent.'],
    sceneGraphReplaceChildCountSamples: ['SG replaceChild calls', '', 'SceneGraph replaceChild() calls that replace one indexed child.'],
    sceneGraphReplaceChildrenCountSamples: ['SG replaceChildren calls', '', 'SceneGraph replaceChildren() batch calls starting at an index.'],
    createObjectCountSamples: ['CreateObject calls', '', 'CreateObject() calls visible at the instrumented framework boundary; Web is authoritative.'],
    sceneGraphObserveFieldCountSamples: ['SG observeField calls', '', 'Unscoped SceneGraph field-observer registrations.'],
    sceneGraphObserveFieldScopedCountSamples: ['SG observeFieldScoped calls', '', 'Scoped SceneGraph field-observer registrations.'],
    sceneGraphUnobserveFieldCountSamples: ['SG unobserveField calls', '', 'Unscoped SceneGraph field-observer removals.'],
    sceneGraphUnobserveFieldScopedCountSamples: ['SG unobserveFieldScoped calls', '', 'Scoped SceneGraph field-observer removals.'],
    sceneGraphCallFuncCountSamples: ['SG callFunc calls', '', 'SceneGraph function calls visible at the framework abstraction boundary.'],
    asyncTaskDispatchCountSamples: ['Async task dispatches', '', 'Commands assigned to an AsyncManager task during the measured run.'],
    asyncManagerCommandObserverCallbackCountSamples: ['Async command callbacks', '', 'Entries into AsyncManager.onCommandChange() from the task command observer.'],
  };
  const rows = [{
    metric: 'Elapsed time',
    baseline: `${formatNumber(comparison.baselineSummary.medianMs)} ms`,
    candidate: `${formatNumber(comparison.candidateSummary.medianMs)} ms`,
    difference: formatDifference(comparison.baselineSummary.medianMs, comparison.candidateSummary.medianMs),
    differencePercent: calculateDifferencePercent(comparison.baselineSummary.medianMs, comparison.candidateSummary.medianMs),
    meaning: comparison.scenario === 'app-config-styles' ? '350 uncached recursive card resolutions.' : 'Full scroll completion time; lower is better.',
  }];
  for (const [name, metric] of Object.entries(comparison.metrics)) {
    if (
      name === 'sceneGraphDirectVisibleWriteCountSamples'
      || name === 'sceneGraphDirectTranslationWriteCountSamples'
    ) {
      continue;
    }
    const [label, unit, meaning] = definitions[name];
    rows.push({
      metric: label,
      baseline: `${formatNumber(metric.baselineSummary.medianMs)}${unit}`,
      candidate: `${formatNumber(metric.candidateSummary.medianMs)}${unit}`,
      difference: formatDifference(metric.baselineSummary.medianMs, metric.candidateSummary.medianMs),
      differencePercent: calculateDifferencePercent(metric.baselineSummary.medianMs, metric.candidateSummary.medianMs),
      meaning,
    });
    if (options.includeSceneGraphFields && name === 'sceneGraphDirectFieldWriteCountSamples') {
      for (const [fieldName, fieldMetric] of Object.entries(comparison.sceneGraphDirectFields ?? {})) {
        rows.push({
          metric: `  SG field: ${fieldName}`,
          baseline: formatNumber(fieldMetric.baselineSummary.medianMs),
          candidate: formatNumber(fieldMetric.candidateSummary.medianMs),
          difference: formatDifference(fieldMetric.baselineSummary.medianMs, fieldMetric.candidateSummary.medianMs),
          differencePercent: calculateDifferencePercent(fieldMetric.baselineSummary.medianMs, fieldMetric.candidateSummary.medianMs),
          meaning: 'Direct assignments to this SceneGraph field; Web is authoritative.',
        });
      }
    }
  }
  const headers = { metric: 'Metric (median)', baseline: 'Baseline', candidate: 'Candidate', difference: 'Difference' };
  const widths = {
    metric: Math.max(headers.metric.length, ...rows.map(row => row.metric.length)),
    baseline: Math.max(headers.baseline.length, ...rows.map(row => row.baseline.length)),
    candidate: Math.max(headers.candidate.length, ...rows.map(row => row.candidate.length)),
    difference: Math.max(headers.difference.length, ...rows.map(row => row.difference.length)),
  };
  lines.push(formatMetricRow({ ...headers, differencePercent: 0, meaning: 'Meaning' }, widths, false));
  lines.push(formatMetricRow({
    metric: '-'.repeat(widths.metric),
    baseline: '-'.repeat(widths.baseline),
    candidate: '-'.repeat(widths.candidate),
    difference: '-'.repeat(widths.difference),
    differencePercent: 0,
    meaning: '-'.repeat(56),
  }, widths, false));
  for (const row of rows) lines.push(formatMetricRow(row, widths, colorEnabled));
  lines.push('', 'Human review required.');
  return lines.join('\n');
}

function readResult(path) {
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function main() {
  const [, , baselinePath, candidatePath] = process.argv;
  if (!baselinePath || !candidatePath) {
    console.error('Usage: node test/performance/compare-results.mjs <baseline.json> <candidate.json>');
    process.exitCode = 1;
    return;
  }

  try {
    console.info(formatComparison(compareResults(readResult(baselinePath), readResult(candidatePath)), {
      includeSceneGraphFields: process.argv.includes('--sg-fields'),
    }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
