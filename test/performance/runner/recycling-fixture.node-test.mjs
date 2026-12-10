import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from './performance-framework-source.mjs';

const fixtureSource = await readFile(new URL('../app/app-src/performance/scenarios/RecyclingFixture.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(fixtureSource, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const fixture = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString('base64')}`);
const scenarioSource = await readFile(new URL('../app/app-src/performance/scenarios/CollectionViewRecyclingScenario.ts', import.meta.url), 'utf8');
let scheduledCallbacks = [];

function flushScheduledCallbacks() {
  const callbacks = scheduledCallbacks;
  scheduledCallbacks = [];
  callbacks.forEach(callback => callback());
}

function loadScenario() {
  // Exercise the real scenario state machine with controlled public settlement
  // events. Pooling and callback correctness still require the live Web run.
  const exports = {};
  scheduledCallbacks = [];
  const compiledScenario = ts.transpileModule(scenarioSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  });
  vm.runInNewContext(compiledScenario.outputText, {
    exports,
    CreateObject: () => ({ Mark() {}, TotalMilliseconds() { return 0; } }),
    setTimeout: callback => {
      scheduledCallbacks.push(callback);
      return scheduledCallbacks.length;
    },
    require: name => {
      if (name.endsWith('/RecyclingFixture')) return fixture;
      if (name.endsWith('/MixedListenerFixture')) return { resetMixedListenerEvidence: () => fixture.createRecyclingEvidence() };
      if (name.endsWith('/CollectionViewMixedListenersScenario')) return { configureMixedListenersScenario() {} };
      if (name.endsWith('/CollectionViewHorizontalScrollScenario')) return {
        COLLECTION_VIEW_ID: 'test', CollectionViewHorizontalScrollScenarioView: class {},
      };
      if (name.endsWith('/CollectionView')) return { CollectionView: config => ({ isInitialFocus: () => config }) };
      if (name.endsWith('/CollectionViewAPI')) return { VerticalFocusAnimationType: { Floating: 'floating' } };
      if (name.endsWith('/decorators')) return { view: () => value => value };
      if (name.includes('@hs-generated/')) return {};
      if (name.endsWith('/api')) return { Key: { Up: 'up', Down: 'down' } };
      if (name.endsWith('/IFocusManager')) return { KeyState: { Press: 'press' } };
      if (name === '../BenchmarkMetrics') return { snapshotFocusPercentLifecycle: () => ({}) };
      throw new Error(`Unexpected fixture dependency: ${name}`);
    },
  });
  return exports;
}

function controlledCollection() {
  const navigation = [];
  const collection = {
    isAnimating: false,
    focusedIndices: [0, 0],
    getRowForIndex: () => ({ isOnScreen: true, layout: { renderedCells: [], getRenderedCell: () => undefined } }),
    scrollToRow(row, item) {
      navigation.push([row, item]);
      this.isAnimating = true;
    },
  };
  return { navigation, collection };
}

test('recycling fixtures have disabled horizontal cells and one vertical listening cell/header', () => {
  const horizontal = fixture.createRecyclingRows(false);
  assert.equal(horizontal.length, 1);
  assert.equal(horizontal[0].items.length, 40);
  assert.equal(horizontal[0].items.every(item => item.cellSettingsKey === 'cells.performance'), true);
  assert.equal(horizontal[0].settingsKey, 'rows.performanceMixed');
  const vertical = fixture.createRecyclingRows(true);
  assert.equal(vertical.length, 10);
  assert.deepEqual(vertical.filter(row => row.settingsKey === 'rows.performanceMixedListener').map(row => row.id), ['recycling-row-0-0']);
  assert.deepEqual(vertical.flatMap(row => row.items).filter(item => item.cellSettingsKey === 'cells.performanceListener').map(item => item.id), ['recycling-row-0-0-item-0']);
});

test('replacement rows preserve styles but change every logical identity', () => {
  const first = fixture.createRecyclingRow(0, 0, true);
  const second = fixture.createRecyclingRow(0, 1, true);
  assert.notEqual(first.id, second.id);
  assert.equal(first.settingsKey, second.settingsKey);
  for (let index = 0; index < first.items.length; index++) {
    assert.notEqual(first.items[index].id, second.items[index].id);
    assert.equal(first.items[index].cellSettingsKey, second.items[index].cellSettingsKey);
  }
});

test('same-item retention and rebinding without removal cannot masquerade as recycling', () => {
  const cell = { item: { id: 'first' }, index: 0 };
  const bindings = fixture.captureRecyclingCells([cell]);
  const evidence = fixture.createRecyclingEvidence();
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  cell.item = { id: 'second' };
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  assert.equal(evidence.cellRemovals, 0);
  assert.equal(evidence.cellRebindings, 0);
});

test('cell proof requires removal followed by the same object with a different item', () => {
  const cell = { item: { id: 'first' }, index: 0 };
  const bindings = fixture.captureRecyclingCells([cell]);
  const evidence = fixture.createRecyclingEvidence();
  fixture.observeRecyclingCells(bindings, [], evidence);
  assert.equal(evidence.cellRemovals, 1);
  assert.equal(evidence.cellResets, 0);
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  assert.equal(evidence.cellRebindings, 0);
  fixture.observeRecyclingCells(bindings, [{ item: { id: 'second' }, index: 1 }], evidence);
  assert.equal(evidence.cellRebindings, 0);
  cell.item = { id: 'second' };
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  assert.equal(evidence.cellRebindings, 1);
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  assert.equal(evidence.cellRebindings, 1);
});

test('update-driven cell release records actual reset before reacquisition', () => {
  const cell = { item: { id: 'old-row-item' }, index: 0 };
  const bindings = fixture.captureRecyclingCells([cell]);
  const evidence = fixture.createRecyclingEvidence();
  cell.item = undefined;
  cell.index = -1;
  fixture.observeRecyclingCells(bindings, [], evidence);
  assert.equal(evidence.cellResets, 1);
  cell.item = { id: 'new-row-item' };
  cell.index = 0;
  fixture.observeRecyclingCells(bindings, [cell], evidence);
  assert.equal(evidence.cellRebindings, 1);
});

function completeEvidence() {
  return {
    ...fixture.createRecyclingEvidence(),
    completedCycles: 2, settledTargets: 4, layoutSettlements: 6, visibleRangeChanges: 4,
    cellRemovals: 2, cellResets: 2, cellRebindings: 2,
    rowRemovals: 2, rowRebindings: 2, listenerInitializations: 3, listenerReinitializationCallbacks: 2, listenerOverlapPolls: 2,
    cellFocusChanges: 1, cellRowFocusChanges: 1, headerRowFocusChanges: 1,
    cellFocusReachedZero: true, cellRowFocusReachedZero: true, headerRowFocusReachedZero: true,
  };
}

test('validity rejects an unexercised navigation, visible-range, or cell recycling path', () => {
  assert.equal(fixture.isRecyclingEvidenceValid(completeEvidence(), false), true);
  for (const field of ['completedCycles', 'settledTargets', 'visibleRangeChanges', 'cellRemovals', 'cellRebindings']) {
    const evidence = completeEvidence();
    evidence[field]--;
    assert.equal(fixture.isRecyclingEvidenceValid(evidence, false), false, field);
  }
  assert.equal(fixture.isRecyclingEvidenceValid({ ...completeEvidence(), layoutSettlements: 3 }, false), false);
});

test('vertical validity additionally rejects retention-only rows and missing listener overlap or initialization', () => {
  assert.equal(fixture.isRecyclingEvidenceValid(completeEvidence(), true), true);
  for (const field of ['rowRemovals', 'rowRebindings', 'cellResets', 'listenerInitializations', 'listenerReinitializationCallbacks', 'listenerOverlapPolls', 'cellFocusChanges', 'cellRowFocusChanges', 'headerRowFocusChanges']) {
    const evidence = completeEvidence();
    evidence[field]--;
    assert.equal(fixture.isRecyclingEvidenceValid(evidence, true), false, field);
  }
  for (const field of ['cellFocusReachedZero', 'cellRowFocusReachedZero', 'headerRowFocusReachedZero']) {
    assert.equal(fixture.isRecyclingEvidenceValid({ ...completeEvidence(), [field]: false }, true), false, field);
  }
  assert.equal(fixture.isRecyclingEvidenceValid({ ...completeEvidence(), layoutSettlements: 5 }, true), false);
});

test('each sample starts with fresh evidence and both recycling scenarios are selectable', () => {
  const first = fixture.createRecyclingEvidence();
  first.completedCycles = 2;
  first.rowReplacementDurationMs = 5;
  const next = fixture.createRecyclingEvidence();
  assert.equal(next.completedCycles, 0);
  assert.equal(next.rowReplacementDurationMs, 0);
  assert.deepEqual(PERFORMANCE_SCENARIO_DEFINITIONS.filter(scenario => scenario.group === 'recycling').map(scenario => scenario.id), [
    'cv-horizontal-disabled-recycling', 'cv-vertical-mixed-recycling',
  ]);
});

test('isAnimating=false alone cannot start the next request before public layout settlement', () => {
  const scenarioModule = loadScenario();
  scenarioModule.configureRecyclingScenario(false);
  const scenario = new scenarioModule.CollectionViewRecyclingScenarioView();
  const config = scenario.getViews()[0];
  const { navigation, collection } = controlledCollection();
  scenario.startMeasuredScroll(collection);
  assert.equal(navigation.length, 0);
  flushScheduledCallbacks();
  assert.deepEqual(navigation, [[0, fixture.RECYCLING_HORIZONTAL_TARGET]]);
  collection.focusedIndices = [0, fixture.RECYCLING_HORIZONTAL_TARGET];
  collection.isAnimating = false;
  scenario.observeMeasuredScroll(collection);
  assert.equal(navigation.length, 1);
  assert.equal(scenario.getRunEvidence().settledTargets, 0);
  config.onLayoutSettled();
  scenario.observeMeasuredScroll(collection);
  assert.deepEqual(navigation, [[0, fixture.RECYCLING_HORIZONTAL_TARGET]]);
  flushScheduledCallbacks();
  assert.deepEqual(navigation, [[0, fixture.RECYCLING_HORIZONTAL_TARGET], [0, 0]]);
  assert.equal(scenario.getRunEvidence().settledTargets, 1);
});

test('row replacement waits for its own new public settlement before returning', () => {
  const scenarioModule = loadScenario();
  scenarioModule.configureRecyclingScenario(true);
  const scenario = new scenarioModule.CollectionViewRecyclingScenarioView();
  const config = scenario.getViews()[0];
  const { navigation, collection } = controlledCollection();
  let replacements = 0;
  scenario.replaceListenerRow = () => { replacements++; };
  scenario.startMeasuredScroll(collection);
  flushScheduledCallbacks();
  collection.focusedIndices = [fixture.RECYCLING_VERTICAL_TARGET, 0];
  collection.isAnimating = false;
  config.onLayoutSettled();
  scenario.observeMeasuredScroll(collection);
  assert.equal(replacements, 1);
  assert.equal(navigation.length, 1);
  scenario.observeMeasuredScroll(collection);
  assert.equal(replacements, 1);
  assert.equal(navigation.length, 1);
  config.onLayoutSettled();
  scenario.observeMeasuredScroll(collection);
  assert.equal(navigation.length, 1);
  flushScheduledCallbacks();
  assert.deepEqual(navigation, [[fixture.RECYCLING_VERTICAL_TARGET, 0], [0, 0]]);
  assert.equal(scenario.getRunEvidence().layoutSettlements, 2);
});

test('mixed grid interleaves all four capabilities across 400 unique items', () => {
  const rows = fixture.createMixedGridRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].settingsKey, 'rows.performanceMixedGrid');
  assert.equal(rows[0].items.length, 400);
  assert.equal(new Set(rows[0].items.map(item => item.id)).size, 400);
  const styles = ['cells.performance', 'cells.performanceItemListener', 'cells.performanceRowListener', 'cells.performanceListener'];
  rows[0].items.forEach((item, index) => assert.equal(item.cellSettingsKey, styles[index % 4]));
});


test('feature listener probe requires realized capabilities and fully initialized values', async () => {
  const source = await readFile(new URL('../app/app-src/performance/scenarios/FocusPercentRecyclingListenerProbe.ts', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const { FocusPercentRecyclingListenerProbe } = await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
  const probe = new FocusPercentRecyclingListenerProbe();
  const cell = { supportsFocusPercent: true, supportsRowFocusPercent: true, focusPercent: 1, rowFocusPercent: 1 };
  const header = { supportsRowFocusPercent: true, rowFocusPercent: 1, fragment: { view: { visible: true } } };
  const row = { isOnScreen: true, layout: { getRenderedCell: () => cell, headerSupplementaryView: header } };
  const collection = { getRowForIndex: () => row };
  assert.equal(probe.isInitialized(collection), true);
  cell.focusPercent = 0.5;
  assert.equal(probe.isRealized(collection), true);
  assert.equal(probe.isInitialized(collection), false);
  cell.focusPercent = 1;
  header.fragment.view.visible = false;
  assert.equal(probe.isRealized(collection), false);
  assert.equal(probe.isInitialized({ getRowForIndex: () => undefined }), false);
});
