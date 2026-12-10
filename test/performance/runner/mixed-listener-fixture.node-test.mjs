import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { combinePerformanceLaunches, PERFORMANCE_SCENARIO_DEFINITIONS } from './performance-framework-source.mjs';

const appRoot = new URL('../app/', import.meta.url);
const fixtureSource = await readFile(new URL('app-src/performance/scenarios/MixedListenerFixture.ts', appRoot), 'utf8');
// The fixture only imports types, so execute its actual data/counter/acceptance
// functions without mounting a second app or stubbing framework internals.
const compiled = ts.transpileModule(fixtureSource, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const fixture = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString('base64')}`);
const config = JSON.parse(await readFile(new URL('assets/meta/app.config.json', appRoot), 'utf8'));

test('mixed fixtures each have exactly one listening cell and one listening row header', () => {
  for (const vertical of [false, true]) {
    const rows = fixture.createMixedListenerRows(vertical);
    const listenerRowIndex = vertical ? 0 : 1;
    assert.equal(rows.length, vertical ? 10 : 2);
    assert.deepEqual(rows.flatMap((row, rowIndex) => row.items
      .filter(item => item.cellSettingsKey === 'cells.performanceListener')
      .map(item => [rowIndex, item.id])), [[listenerRowIndex, `mixed-${listenerRowIndex}-0`]]);
    assert.deepEqual(rows.filter(row => row.settingsKey === 'rows.performanceMixedListener')
      .map(row => row.id), [`mixed-row-${listenerRowIndex}`]);
    if (!vertical) {
      assert.equal(rows[0].items.length, 200);
      assert.equal(rows[0].items[fixture.MIXED_LISTENER_HORIZONTAL_TARGET].cellSettingsKey, 'cells.performance');
    }
  }
});

test('mixed listeners opt in through fragment configuration and preserve ordinary fragments', () => {
  assert.equal(config.rows.performanceMixed.$extends, 'rows.performanceHorizontal');
  assert.equal(config.rows.performanceMixed.useMixedCellStyleKeys, true);
  assert.equal(config.rows.performanceMixedListener.headerSettings.headerComponent, 'headerComponents.performanceListener');
  assert.deepEqual(config.cells.performanceListener.callbacks, {
    onFocusPercentChanged: ['performanceMixedCellFocus'],
    onRowFocusPercentChanged: ['performanceMixedCellRowFocus'],
  });
  assert.deepEqual(config.headerComponents.performanceListener.callbacks, {
    onRowFocusPercentChanged: ['performanceMixedHeaderRowFocus'],
  });
  assert.equal(config.cells.performance.callbacks, undefined);
  assert.equal(config.headerComponents.performance.callbacks, undefined);
});

test('mixed scenarios are independently selectable in one dedicated group', () => {
  assert.deepEqual(PERFORMANCE_SCENARIO_DEFINITIONS.filter(scenario => scenario.group === 'mixed-listeners')
    .map(scenario => scenario.id), [
    'cv-horizontal-scroll-mixed-listeners',
    'cv-vertical-longpress-mixed-listeners',
  ]);
});

test('horizontal validity rejects missing initialization and offscreen or non-animating listeners', () => {
  const evidence = fixture.resetMixedListenerEvidence();
  fixture.observeMixedListenerOverlap(evidence, true, true);
  fixture.observeMixedListenerOverlap(evidence, true, true);
  assert.equal(fixture.isMixedListenerEvidenceValid(evidence, false), false);
  evidence.listenerReadyAtStart = true;
  assert.equal(fixture.isMixedListenerEvidenceValid(evidence, false), true);

  const offscreen = fixture.resetMixedListenerEvidence();
  offscreen.listenerReadyAtStart = true;
  fixture.observeMixedListenerOverlap(offscreen, false, true);
  fixture.observeMixedListenerOverlap(offscreen, true, false);
  assert.equal(offscreen.listenerOverlapPolls, 0);
  assert.equal(fixture.isMixedListenerEvidenceValid(offscreen, false), false);
  fixture.observeMixedListenerOverlap(offscreen, true, true);
  assert.equal(fixture.isMixedListenerEvidenceValid(offscreen, false), false);
});

test('vertical validity requires real overlap, callback delivery through zero, and listener exit', () => {
  const evidence = fixture.resetMixedListenerEvidence();
  evidence.listenerReadyAtStart = true;
  fixture.observeMixedListenerOverlap(evidence, true, true);
  fixture.observeMixedListenerOverlap(evidence, true, true);
  fixture.countMixedCellFocus({}, 0.5);
  fixture.countMixedCellRowFocus({}, 0.5);
  fixture.countMixedHeaderRowFocus({}, 0.5);
  assert.equal(fixture.isMixedListenerEvidenceValid(evidence, true), false);
  fixture.countMixedCellFocus({}, 0);
  fixture.countMixedCellRowFocus({}, 0);
  fixture.countMixedHeaderRowFocus({}, 0);
  assert.equal(fixture.isMixedListenerEvidenceValid(evidence, true), false);
  fixture.observeMixedListenerOverlap(evidence, false, true);
  assert.equal(fixture.isMixedListenerEvidenceValid(evidence, true), true);
  assert.equal(evidence.cellFocusChanges, 2);
  assert.equal(evidence.cellRowFocusChanges, 2);
  assert.equal(evidence.headerRowFocusChanges, 2);
});

test('horizontal validity rejects any unrelated item, row, or header callback', () => {
  for (const deliver of [fixture.countMixedCellFocus, fixture.countMixedCellRowFocus, fixture.countMixedHeaderRowFocus]) {
    const evidence = fixture.resetMixedListenerEvidence();
    evidence.listenerReadyAtStart = true;
    fixture.observeMixedListenerOverlap(evidence, true, true);
    fixture.observeMixedListenerOverlap(evidence, true, true);
    assert.equal(fixture.isMixedListenerEvidenceValid(evidence, false), true);

    deliver({}, 0.5);

    assert.equal(fixture.isMixedListenerEvidenceValid(evidence, false), false);
  }
});

test('a new run cannot inherit the prior run callback or overlap evidence', () => {
  const prior = fixture.resetMixedListenerEvidence();
  fixture.countMixedCellFocus({}, 0);
  fixture.observeMixedListenerOverlap(prior, true, true);
  const next = fixture.resetMixedListenerEvidence();
  assert.equal(next.cellFocusChanges, 0);
  assert.equal(next.listenerOverlapPolls, 0);
  fixture.countMixedCellFocus({}, 0.5);
  assert.equal(prior.cellFocusChanges, 1);
  assert.equal(next.cellFocusChanges, 1);
  assert.equal(next.cellFocusReachedZero, false);
});

test('combining launches preserves the per-run mixed evidence from both launches', () => {
  const first = { ...fixture.resetMixedListenerEvidence(), listenerOverlapPolls: 2 };
  const second = { ...fixture.resetMixedListenerEvidence(), listenerOverlapPolls: 4 };
  const launch = { requestedMeasuredRuns: 1, validMeasuredRuns: 1, invalidMeasuredRuns: 0 };
  const combined = combinePerformanceLaunches([
    { ...launch, scenarioEvidenceSamples: [first] },
    { ...launch, scenarioEvidenceSamples: [second] },
  ]);
  assert.deepEqual(combined.scenarioEvidenceSamples, [first, second]);
});
