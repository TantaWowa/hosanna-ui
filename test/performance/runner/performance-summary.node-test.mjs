import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPerformanceGitHubSummary } from './performance-summary.mjs';

test('formats scenario reports for the GitHub workflow summary', () => {
  const summary = formatPerformanceGitHubSummary(
    [
      [
        'Scenario: first',
        'Baseline valid trajectories: 15/15 attempts (0 discarded)',
        'Candidate valid trajectories: 15/15 attempts (0 discarded)',
        'Metric (median) | Baseline | Candidate | Difference | Meaning',
        '--------------- | -------- | --------- | ---------- | -------',
        'Elapsed time | 100 ms | 101 ms | +1.0% | Lower is better.',
        'Animation ticks | 70 | 72 | +2.9% | Interpret with elapsed time.',
      ].join('\n'),
      [
        'Scenario: second',
        'Baseline valid trajectories: 15/15 attempts (0 discarded)',
        'Candidate valid trajectories: 14/15 attempts (1 discarded)',
        'Metric (median) | Baseline | Candidate | Difference | Meaning',
        '--------------- | -------- | --------- | ---------- | -------',
        'Elapsed time | 100 ms | 98 ms | -2.0% | Lower is better.',
      ].join('\n'),
    ],
    [
      { id: 'first', description: 'First scenario' },
      { id: 'second', description: 'Second scenario' },
    ],
  );

  assert.match(summary, /## Scenario overview/);
  assert.match(summary, /\| \*\*first\*\* \| 100 ms \| 101 ms \| 🟢 \+1\.0%/);
  assert.match(summary, /Candidate: 14\/15 attempts \(1 discarded\)/);
  assert.match(summary, /🟡 \+2\.9%/);
  assert.match(summary, /## Detailed comparison reports/);
  assert.match(summary, /<details open>/);
  assert.match(summary, /<strong>first<\/strong> — First scenario — 🟢 \+1\.0%/);
  assert.match(summary, /\| Animation ticks \| 70 \| 72 \| 🟡 \+2\.9% \| Interpret with elapsed time\. \|/);
  assert.match(summary, /<details>\n<summary><strong>second<\/strong>/);
});

test('uses GitHub-visible severity indicators instead of terminal color codes', () => {
  const report = [
    'Metric (median) | Baseline | Candidate | Difference | Meaning',
    '--------------- | -------- | --------- | ---------- | -------',
    'Elapsed time | 100 ms | 112 ms | +12.0% | Lower is better.',
    'Maximum tick work | 10 ms | 10.7 ms | +7.0% | Lower is better.',
  ].join('\n');
  const summary = formatPerformanceGitHubSummary([report], [{ id: 'slow', description: 'Slow scenario' }]);

  assert.match(summary, /🔴 \+12\.0%/);
  assert.match(summary, /🟠 \+7\.0%/);
  assert.doesNotMatch(summary, /\u001b\[/);
});

test('rejects reports without matching scenario metadata', () => {
  assert.throws(
    () => formatPerformanceGitHubSummary(['report'], []),
    /Every performance report needs a matching scenario definition/,
  );
});

test('reports the scenario that stopped a partially completed suite', () => {
  const summary = formatPerformanceGitHubSummary(
    ['Scenario: first\nChange: +1.0%'],
    [{ id: 'first', description: 'First scenario' }],
    { id: 'second', description: 'Second scenario' },
  );

  assert.match(summary, /<strong>first<\/strong>/);
  assert.match(summary, /## Suite stopped before completion/);
  assert.match(summary, /failed while running \*\*second\*\*/);
});

test('reports a first-scenario failure without requiring a completed report', () => {
  const summary = formatPerformanceGitHubSummary(
    [],
    [],
    { id: 'first', description: 'First scenario' },
  );

  assert.doesNotMatch(summary, /Detailed comparison reports/);
  assert.match(summary, /failed while running \*\*first\*\*/);
});
