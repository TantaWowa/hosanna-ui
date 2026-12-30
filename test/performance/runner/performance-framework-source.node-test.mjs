import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { compareResults, formatComparison } from '../compare-results.mjs';
import {
  assertUsablePerformanceResult,
  captureUsablePerformanceResult,
  combinePerformanceLaunches,
  findRokuRunFailure,
  installFrameworkSource,
  instrumentFocusPercentLifecycle,
  instrumentCollectionViewTicks,
  PERFORMANCE_SCENARIO_DEFINITIONS,
  PERFORMANCE_SCENARIOS,
} from './performance-framework-source.mjs';

test('declares all supported performance scenarios', () => {
  assert.deepEqual(PERFORMANCE_SCENARIOS, [
    'cv-horizontal-scroll-fixed',
    'cv-horizontal-scroll-floating',
    'cv-horizontal-scroll-hybrid',
    'cv-vertical-longpress-fixed',
    'cv-vertical-longpress-floating',
    'cv-vertical-longpress-hybrid',
    'cv-vertical-longpress-focusable-headers-fixed',
    'cv-vertical-longpress-focusable-headers-floating',
    'cv-vertical-longpress-focusable-headers-hybrid',
    'cv-horizontal-scroll-mixed-listeners',
    'cv-vertical-longpress-mixed-listeners',
    'cv-horizontal-disabled-recycling',
    'cv-vertical-mixed-recycling',
    'cv-grid-mixed-recycling',
    'app-config-styles',
  ]);
});

test('provides a group and description for every performance scenario', () => {
  assert.equal(PERFORMANCE_SCENARIO_DEFINITIONS.length, PERFORMANCE_SCENARIOS.length);
  for (const definition of PERFORMANCE_SCENARIO_DEFINITIONS) {
    assert.ok(definition.group.length > 0);
    assert.ok(definition.description.length > 0);
  }
});

test('marks focus-percentage scenarios as opt-in', () => {
  assert.deepEqual(
    PERFORMANCE_SCENARIO_DEFINITIONS.filter(definition => definition.requiresFocusPercent).map(definition => definition.id),
    [
      'cv-horizontal-scroll-mixed-listeners',
      'cv-vertical-longpress-mixed-listeners',
      'cv-vertical-mixed-recycling',
      'cv-grid-mixed-recycling',
    ],
  );
});

test('opt-in benchmarks leave the default nine-scenario suite unchanged', async () => {
  const defaultScenarios = PERFORMANCE_SCENARIO_DEFINITIONS
    .filter(definition => !definition.optIn && !definition.requiresFocusPercent);
  assert.equal(defaultScenarios.length, 9);
  assert.deepEqual(defaultScenarios.map(definition => definition.id), PERFORMANCE_SCENARIOS.slice(0, 9));
  const runner = await readFile(new URL('./run-vertical-suite.mjs', import.meta.url), 'utf8');
  assert.match(runner, /!selectedGroup && !selectedScenario/);
  assert.match(runner, /definition\.optIn \|\| definition\.requiresFocusPercent/);
});

test('the style benchmark is opt-in and only available on Roku', () => {
  const scenario = PERFORMANCE_SCENARIO_DEFINITIONS.find(definition => definition.id === 'app-config-styles');
  assert.equal(scenario.optIn, true);
  assert.equal(scenario.platform, 'roku');
  const runner = path.join(import.meta.dirname, 'run-vertical-suite.mjs');
  for (const selector of ['--scenario=app-config-styles', '--group=styles']) {
    const result = spawnSync(process.execPath, [runner, 'web', selector], { encoding: 'utf8', timeout: 10_000 });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /unavailable on web/);
  }
});

test('both runners install the filtered app copy and preserve its selected entrypoint', async () => {
  for (const platform of ['web', 'roku']) {
    const runner = await readFile(new URL(`./run-${platform}.mjs`, import.meta.url), 'utf8');
    assert.ok(runner.includes("installFrameworkSource(runtimeRoot, frameworkSourceRoot, path.join(runtimeRoot, 'app-src'))"));
    assert.ok(!runner.includes("installFrameworkSource(runtimeRoot, frameworkSourceRoot, path.join(appTemplateRoot, 'app-src'))"));
  }
});

test('documents every registered scenario and primary suite command', async () => {
  const readmePath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../README.md');
  const readme = await readFile(readmePath, 'utf8');
  for (const scenario of PERFORMANCE_SCENARIOS) assert.ok(readme.includes(`\`${scenario}\``));
  for (const command of ['perf:web', 'perf:web:horizontal', 'perf:web:vertical', 'perf:roku']) {
    assert.ok(readme.includes(`npm run ${command}`));
  }
});

function mergeConfig(base, override) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (key === '$extends') continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      merged[key] = mergeConfig(merged[key] ?? {}, value);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function resolveRowSettings(rows, rowKey) {
  const row = rows[rowKey];
  assert.ok(row, `Missing performance row settings: ${rowKey}`);
  if (!row.$extends) return row;
  const baseKey = row.$extends.replace(/^rows\./, '');
  return mergeConfig(resolveRowSettings(rows, baseKey), row);
}

test('benchmark rows use component headers except for the custom-view hero', async () => {
  const configPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../app/assets/meta/app.config.json',
  );
  const rows = JSON.parse(await readFile(configPath, 'utf8')).rows;
  for (const rowKey of Object.keys(rows)) {
    const rowSettings = resolveRowSettings(rows, rowKey);
    if (rowKey === 'performanceHero') {
      assert.equal(rowSettings.headerSettings.headerAppearance, 'none');
      continue;
    }
    assert.equal(rowSettings.headerSettings.headerComponent,
      rowKey === 'performanceMixedListener' ? 'headerComponents.performanceListener' : 'headerComponents.performance');
  }
});

test('focusable-header benchmark rows preserve geometry and opt every header into focus', async () => {
  const configPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../app/assets/meta/app.config.json',
  );
  const rows = JSON.parse(await readFile(configPath, 'utf8')).rows;
  const focusableRowKeys = [
    'performanceStickyHeaderFocusable',
    'performanceVerticalGridFocusable',
    'performanceVerticalHorizontalFocusable',
    'performanceRegularHorizontalFocusable',
    'performanceListFocusable',
    'performanceGridFocusable',
  ];
  for (const rowKey of focusableRowKeys) {
    const rowSettings = resolveRowSettings(rows, rowKey);
    assert.equal(rowSettings.headerSettings.isFocusable, true);
    assert.equal(rowSettings.headerSettings.headerComponent, 'headerComponents.performance');
  }
});

test('web benchmark host resolves the platform bridge modules used by current framework source', async () => {
  const appRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app');
  const viteConfig = await readFile(path.join(appRoot, 'vite.config.ts'), 'utf8');
  const tsconfig = await readFile(path.join(appRoot, 'tsconfig.json'), 'utf8');
  const expectedAliases = [
    '@hs-platform/PlatformSGVideo',
    '@hs-platform/PlatformVideoSlot',
    '@hs-platform/PlatformRoAudioGuide',
    '@hs-platform/PlatformRoDeviceInfo',
    '@hs-platform/PlatformWebVideoRuntime',
  ];
  for (const alias of expectedAliases) {
    assert.ok(viteConfig.includes(`'${alias}'`), `Missing Vite alias: ${alias}`);
    assert.ok(tsconfig.includes(`\"${alias}\"`), `Missing TypeScript path: ${alias}`);
  }
});

test('Roku benchmark host excludes non-Roku platform source trees', async () => {
  const appRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app');
  const tsconfig = JSON.parse(await readFile(path.join(appRoot, 'tsconfig.roku.json'), 'utf8'));
  const expectedExclusions = [
    'src/hosanna-ui/targets/browser/**/*',
  ];
  for (const exclusion of expectedExclusions) {
    assert.ok(tsconfig.exclude.includes(exclusion), `Missing Roku exclusion: ${exclusion}`);
  }
});

test('Roku benchmark replaces stale log sessions for deterministic capture', async () => {
  const runnerPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'run-roku.mjs');
  const runner = await readFile(runnerPath, 'utf8');
  assert.match(runner, /'--logs',\s*'--replace',\s*'--non-interactive'/);
  assert.match(runner, /const lineEnd = buffered\.indexOf\('\\n', resultStart\);/);
  assert.match(runner, /if \(lineEnd < 0\) return;/);
});

test('Web benchmark always uses Playwright-managed Chromium', async () => {
  const runnerPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'run-web.mjs');
  const runner = await readFile(runnerPath, 'utf8');
  assert.match(runner, /chromium\.launch\(\{\s*headless,\s*\}\)/);
  assert.doesNotMatch(runner, /PERF_BROWSER_EXECUTABLE_PATH|executablePath/);
});

test('Web benchmark defaults to two alternating launch cycles', async () => {
  const runnerPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'run-web.mjs');
  const runner = await readFile(runnerPath, 'utf8');
  assert.match(runner, /optionValue\('--launch-cycles'\) \?\? 2/);
});

test('full Web performance comparisons require a selected PR reviewer acknowledgment', async () => {
  const workflowPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../.github/workflows/ci.yml');
  const acknowledgmentWorkflowPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../../../.github/workflows/performance-review-acknowledgment.yml',
  );
  const labelCleanupWorkflowPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../../../.github/workflows/performance-review-label-cleanup.yml',
  );
  const workflow = await readFile(workflowPath, 'utf8') + await readFile(path.join(path.dirname(workflowPath), 'pr-checks.yml'), 'utf8');
  const acknowledgmentWorkflow = await readFile(acknowledgmentWorkflowPath, 'utf8');
  const labelCleanupWorkflow = await readFile(labelCleanupWorkflowPath, 'utf8');
  assert.match(workflow, /full-suite-matched: \$\{\{ steps\.actions\.outputs\.matched \}\}/);
  assert.doesNotMatch(workflow, /PERFORMANCE_APPROVAL_PREVIEW_SCENARIO/);
  assert.match(workflow, /npx hst ci:project-actions --base="\$PERF_BASE_SHA" --head="\$PERF_HEAD_SHA" --run/);
  assert.match(workflow, /context: 'Performance results reviewed'/);
  assert.doesNotMatch(workflow, /pull_request_review:/);
  assert.match(acknowledgmentWorkflow, /pull_request_review:/);
  assert.match(acknowledgmentWorkflow, /context: 'Performance results reviewed'/);
  assert.match(acknowledgmentWorkflow, /evaluatePerformanceReview/);
  assert.match(acknowledgmentWorkflow, /if \(!comment\) \{[\s\S]*?return;/);
  assert.match(workflow, /actions\/github-script@v8/);
  assert.match(acknowledgmentWorkflow, /actions\/github-script@v8/);
  assert.doesNotMatch(workflow, /environment:\s*\n/);
  assert.match(workflow, /Human performance acknowledgment is \*\*not required\*\*/);
  assert.match(workflow, /if: steps\.actions\.outputs\.matched == 'true' && success\(\)[\s\S]*?Performance review required/);
  assert.match(workflow, /const label = 'performance-review-required'/);
  assert.doesNotMatch(acknowledgmentWorkflow, /performance-review-required/);
  assert.match(labelCleanupWorkflow, /workflow_run:/);
  assert.match(labelCleanupWorkflow, /workflows: \[Performance review acknowledgment\]/);
  assert.match(labelCleanupWorkflow, /status\.context === 'Performance results reviewed'/);
  assert.match(labelCleanupWorkflow, /acknowledgment\?\.state !== 'success'/);
  assert.match(labelCleanupWorkflow, /name: 'performance-review-required'/);
  assert.doesNotMatch(labelCleanupWorkflow, /actions\/checkout/);
});

test('vertical benchmark closes every synthetic long-press lifecycle', async () => {
  const scenarioRoot = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../app/app-src/performance/scenarios',
  );
  const baseScenario = await readFile(path.join(scenarioRoot, 'CollectionViewHorizontalScrollScenario.ts'), 'utf8');
  const verticalScenario = await readFile(path.join(scenarioRoot, 'CollectionViewVerticalLongPressScenario.ts'), 'utf8');
  assert.equal(baseScenario.match(/this\.endMeasuredScroll\(collectionView\);/g)?.length, 2);
  assert.match(
    baseScenario,
    /this\.animationObserved && !collectionView\.isAnimating && this\.isCompletedRunValid\(collectionView\)/,
  );
  assert.match(verticalScenario, /keyState: KeyState\.LongPressEnd/);
  assert.match(verticalScenario, /isKeyRelease: true/);
});

test('horizontal benchmark rows select each supported focus animation strategy', async () => {
  const configPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '../app/assets/meta/app.config.json',
  );
  const rows = JSON.parse(await readFile(configPath, 'utf8')).rows;
  assert.equal(rows.performanceHorizontal.focusSettings.horizAnimSettings, 'fixed');
  assert.equal(rows.performanceHorizontalFloating.focusSettings.horizAnimSettings, 'floating');
  assert.equal(rows.performanceHorizontalHybrid.focusSettings.horizAnimSettings, 'hybrid');
});

test('performance host maps every web platform implementation used by the framework', async () => {
  const appRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app');
  const tsconfig = await readFile(path.join(appRoot, 'tsconfig.json'), 'utf8');
  const viteConfig = await readFile(path.join(appRoot, 'vite.config.ts'), 'utf8');
  for (const alias of [
    'PlatformSGVideo',
    'PlatformVideoSlot',
    'PlatformRoAudioGuide',
    'PlatformRoDeviceInfo',
    'PlatformWebVideoRuntime',
  ]) {
    assert.ok(tsconfig.includes(`@hs-platform/${alias}`));
    assert.ok(viteConfig.includes(`@hs-platform/${alias}`));
  }
});

test('Roku performance host excludes browser target sources', async () => {
  const appRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app');
  const tsconfig = await readFile(path.join(appRoot, 'tsconfig.roku.json'), 'utf8');
  const hsconfig = await readFile(path.join(appRoot, 'platforms/hsconfig-roku.prod.json'), 'utf8');
  for (const target of ['browser']) {
    assert.ok(tsconfig.includes(`/${target}/**/*`));
    assert.ok(hsconfig.includes(`**/${target}/**/*`));
  }
});

test('detects fatal Roku build output before stale device results can be accepted', () => {
  assert.equal(
    findRokuRunFailure('Parsing failed with unhandled error: undefined is not iterable'),
    'Parsing failed with unhandled error:',
  );
  assert.equal(findRokuRunFailure('Script directory "/source" does not exist in plugin.'), undefined);
  assert.equal(findRokuRunFailure('App deployed successfully!'), undefined);
});

test('performance runs require every requested sample to reach its validated destination', () => {
  const completeResult = {
    requestedMeasuredRuns: 5,
    invalidMeasuredRuns: 0,
    samples: [10, 11, 12, 13, 14],
  };
  assert.doesNotThrow(() => assertUsablePerformanceResult(completeResult));
  assert.throws(() => assertUsablePerformanceResult(
    { ...completeResult, samples: completeResult.samples.slice(0, 4) },
  ));
  assert.throws(() => assertUsablePerformanceResult(
    { ...completeResult, invalidMeasuredRuns: 1 },
  ));
});

test('Web performance capture retries one invalid launch without accepting its samples', async () => {
  const invalidResult = {
    requestedMeasuredRuns: 5,
    invalidMeasuredRuns: 1,
    samples: [10, 11, 12, 13],
  };
  const validResult = {
    requestedMeasuredRuns: 5,
    invalidMeasuredRuns: 0,
    samples: [20, 21, 22, 23, 24],
  };
  const attempts = [];
  const retries = [];

  const result = await captureUsablePerformanceResult(attempt => {
    attempts.push(attempt);
    return attempt === 1 ? invalidResult : validResult;
  }, {
    onRetry: (_error, attempt) => retries.push(attempt),
  });

  assert.equal(result, validResult);
  assert.deepEqual(attempts, [1, 2]);
  assert.deepEqual(retries, [1]);
});

test('Web performance capture still fails after two invalid launches', async () => {
  let attempts = 0;
  await assert.rejects(
    captureUsablePerformanceResult(() => {
      attempts++;
      return {
        requestedMeasuredRuns: 5,
        invalidMeasuredRuns: 1,
        samples: [10, 11, 12, 13],
      };
    }),
    /Benchmark produced invalid measurements/,
  );
  assert.equal(attempts, 2);
});

test('Web performance capture retries one failed launch', async () => {
  const validResult = {
    requestedMeasuredRuns: 5,
    invalidMeasuredRuns: 0,
    samples: [20, 21, 22, 23, 24],
  };
  let attempts = 0;

  const result = await captureUsablePerformanceResult(() => {
    attempts++;
    if (attempts === 1) throw new Error('navigation timed out');
    return validResult;
  });

  assert.equal(result, validResult);
  assert.equal(attempts, 2);
});

test('compares twelve uncached and cached style batches and rejects changed callbacks or errors', () => {
  const launch = {
    scenario: 'app-config-styles', platform: 'roku', samples: [111, 112, 114, 115],
    uncachedLookupSamples: [142, 143, 143, 144], cachedLookupSamples: [2, 3, 3, 4],
    resolutionsPerBatch: 350, warmupRuns: 2, requestedMeasuredRuns: 4, validMeasuredRuns: 4, invalidMeasuredRuns: 0,
    scenarioEvidenceSamples: [{
      card: { width: 720 }, resolved: { title: 'Title' }, observed: { observe: { text: 'caption' } },
      callback: { observe: { text: '~locale.heading' } }, errors: ['id', 'options', 'map'],
    }],
  };
  const baseline = combinePerformanceLaunches([launch, structuredClone(launch), structuredClone(launch)]);
  const candidate = structuredClone(baseline);
  candidate.samples = Array(12).fill(65);
  const comparison = compareResults(baseline, candidate);
  assert.equal(comparison.baselineSummary.medianMs, 113);
  assert.equal(comparison.candidateSummary.medianMs, 65);
  assert.equal(comparison.metrics.uncachedLookupSamples.baselineSummary.medianMs, 143);
  assert.equal(comparison.metrics.cachedLookupSamples.candidateSamples.length, 12);
  assert.match(formatComparison(comparison), /Cached lookups\s*\|\s*3 ms/);
  assert.throws(() => compareResults(baseline, { ...candidate, resolutionsPerBatch: 300 }), /350/);
  assert.throws(() => compareResults(baseline, { ...candidate, warmupRuns: 0 }), /warmups/);
  assert.throws(() => compareResults(baseline, combinePerformanceLaunches([launch, launch])), /12/);
  assert.throws(() => compareResults(baseline, { ...candidate, samples: Array(12).fill(0) }), /Invalid style timings/);
  assert.throws(() => compareResults(baseline, { ...candidate, samples: candidate.samples.slice(1) }), /Missing uncached/);
  assert.throws(() => compareResults(baseline, { ...candidate, cachedLookupSamples: [] }), /Missing cached/);
  assert.throws(() => compareResults(baseline, { ...candidate, uncachedLookupSamples: [] }), /Missing uncached/);
  assert.throws(() => compareResults(baseline, { ...candidate, scenarioEvidenceSamples: [] }), /Missing style launch/);
  const evidence = candidate.scenarioEvidenceSamples[2];
  evidence.callback.observe.text = 'Title';
  assert.throws(() => compareResults(baseline, candidate), /outputs or errors changed/);
  evidence.callback.observe.text = '~locale.heading';
  for (const entry of candidate.scenarioEvidenceSamples) entry.errors[0] = 'different';
  assert.throws(() => compareResults(baseline, candidate), /outputs or errors changed/);
});

test('combines independent launch samples', () => {
  const result = {
    samples: [10], tickCountSamples: [2], tickTotalDurationSamples: [3], tickMaxDurationSamples: [3],
    slowFrame16Samples: [1], slowFrame33Samples: [0], requestedMeasuredRuns: 1, validMeasuredRuns: 1,
    invalidMeasuredRuns: 0,
    viewManagerTickCountSamples: [2], viewManagerTickTotalDurationSamples: [1], viewManagerTickMaxDurationSamples: [1],
    viewManagerDirtyStatePassCountSamples: [1], viewManagerLayoutPassCountSamples: [1],
    viewManagerCleanupPassCountSamples: [0],
    focusManagerTickCountSamples: [2], focusManagerTickTotalDurationSamples: [1], focusManagerTickMaxDurationSamples: [1],
    viewFragmentUpdateCountSamples: [3], sceneGraphNodeUpdateCountSamples: [4],
    sceneGraphDirectFieldWriteCountSamples: [5], sceneGraphDirectVisibleWriteCountSamples: [2],
    sceneGraphDirectTranslationWriteCountSamples: [3],
    sceneGraphDirectFieldWritesByNameSamples: [{ visible: 2, translation: 3 }],
    sceneGraphAppendChildCountSamples: [1], sceneGraphAppendChildrenCountSamples: [0],
    sceneGraphCreateChildCountSamples: [1], sceneGraphCreateChildrenCountSamples: [0],
    sceneGraphInsertChildCountSamples: [1], sceneGraphInsertChildrenCountSamples: [0],
    sceneGraphRemoveChildCountSamples: [1], sceneGraphRemoveChildIndexCountSamples: [0],
    sceneGraphRemoveChildrenCountSamples: [0], sceneGraphRemoveChildrenIndexCountSamples: [0],
    sceneGraphReparentCountSamples: [0], sceneGraphReplaceChildCountSamples: [0],
    sceneGraphReplaceChildrenCountSamples: [0],
    createObjectCountSamples: [1], sceneGraphObserveFieldCountSamples: [0],
    sceneGraphObserveFieldScopedCountSamples: [1], sceneGraphUnobserveFieldCountSamples: [0],
    sceneGraphUnobserveFieldScopedCountSamples: [0], sceneGraphCallFuncCountSamples: [0],
    asyncTaskDispatchCountSamples: [0], asyncManagerCommandObserverCallbackCountSamples: [0],
  };
  const combined = combinePerformanceLaunches([result, { ...result, samples: [11], tickCountSamples: [3] }]);
  assert.deepEqual(combined.samples, [10, 11]);
  assert.deepEqual(combined.tickCountSamples, [2, 3]);
  assert.deepEqual(combined.viewFragmentUpdateCountSamples, [3, 3]);
  assert.equal(combined.launchCycles, 2);
  assert.equal(combined.validMeasuredRuns, 2);
});

for (const virtualNodeTarget of ['web', 'common-native', undefined]) {
  test(`installs isolated benchmark source with ${virtualNodeTarget ?? 'missing'} browser implementation`, async () => {
    await verifyFrameworkInstallation(virtualNodeTarget);
  });
}

test('instruments the current async queue and manager at the same points as archived sources', async () => {
  await verifyFrameworkInstallation('web', true);
});

async function verifyFrameworkInstallation(virtualNodeTarget, useCurrentAsync = false) {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-perf-isolation-test-'));
  const runtimeRoot = path.join(temporaryRoot, 'runtime');
  const selectedSourceRoot = path.join(temporaryRoot, 'selected-source');
  const appSourceRoot = path.join(temporaryRoot, 'app-source');

  try {
    await mkdir(runtimeRoot);
    await mkdir(path.join(selectedSourceRoot, 'hosanna-list'), { recursive: true });
    await mkdir(appSourceRoot);
    await mkdir(path.join(selectedSourceRoot, 'hosanna-ui/lib'), { recursive: true });
    await mkdir(path.join(selectedSourceRoot, 'hosanna-ui/views/lib'), { recursive: true });
    await mkdir(path.join(selectedSourceRoot, 'hosanna-ui/async'), { recursive: true });
    await mkdir(path.join(selectedSourceRoot, 'hosanna-bridge-lib'), { recursive: true });
    await mkdir(path.join(selectedSourceRoot, 'hosanna-bridge-targets/web/sg'), { recursive: true });
    const virtualNodeRelativePath = `hosanna-bridge-targets/${virtualNodeTarget ?? 'web'}/sg/VirtualSGNode.ts`;
    await mkdir(path.dirname(path.join(selectedSourceRoot, virtualNodeRelativePath)), { recursive: true });
    await mkdir(path.join(appSourceRoot, 'performance'), { recursive: true });
    await writeFile(path.join(selectedSourceRoot, 'marker.txt'), 'selected revision');
    await writeFile(path.join(appSourceRoot, 'app-marker.txt'), 'test app');
    await writeFile(path.join(appSourceRoot, 'performance/BenchmarkMetrics.ts'), 'export {};');
    await writeFile(path.join(selectedSourceRoot, 'hosanna-bridge-lib/decorators.ts'), `import { copyOnReadForSGField } from './sg-field-copy';
export function sgField(target: any, key: string) {
  const setter = function (newVal: any) {
    this[key] = newVal;
  };
  return setter;
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/lib/BaseApp.ts'), `import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
class BaseApp {
  tick() {
    this.viewManager._tick();
    this.focusManager._tick();
  }
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/lib/ViewManager.ts'), `import { ViewPhase } from './renderer-api';
class ViewManager {
  dirtyViews = [];
  layoutInvalidatedViews = [];
  pendingCleanup = [];
  tick() {
    if (this.dirtyViews.length > 0) {
      this.dirtyViews = [];
    }
    if (this.layoutInvalidatedViews.length > 0) {
      this.layoutInvalidatedViews = [];
    }
    if (this.pendingCleanup.length > 0) {
      this.pendingCleanup = [];
    }
  }
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/lib/FragmentUtils.ts'), `import { JsonData } from '../async/AsyncApi';
export function applyDataMap(fragment: IViewFragment, content: unknown) {
  return content;
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/views/lib/ViewFragmentProvider.ts'), `import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
export class ViewFragmentProvider {
  public applyViewStatus(viewFragment: IViewFragment, status: ViewStatus) {
    viewFragment.viewStatus = status;
  }
}
`);
    if (virtualNodeTarget) await writeFile(path.join(selectedSourceRoot, virtualNodeRelativePath), `import { I2DRectangle, ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
class VirtualSGNode {
  appendChild(child: ISGNNode): boolean {
    return Boolean(child);
  }
  appendChildren(child_nodes: any): boolean {
    return Boolean(child_nodes);
  }
  createChild<T extends ISGNNode = ISGNNode>(nodeType: string): T {
    return nodeType as unknown as T;
  }
  createChildren<T extends ISGNNode = ISGNNode>(num_children: number, subtype: string): T[] {
    return [];
  }
  insertChild(child: ISGNNode, index: number): boolean {
    return Boolean(child);
  }
  insertChildren(child_nodes: any, index: number): boolean {
    return Boolean(child_nodes);
  }
  removeChild(child: ISGNNode): boolean {
    return Boolean(child);
  }
  removeChildIndex(index: number): boolean {
    return index >= 0;
  }
  removeChildren(child_nodes: ISGNNode[]): boolean {
    return Boolean(child_nodes);
  }
  removeChildrenIndex(num_children: number, index: number): boolean {
    return num_children >= 0 && index >= 0;
  }
  reparent(newParent: ISGNNode, adjustTransform: boolean): boolean {
    return Boolean(newParent);
  }
  replaceChild(newChild: ISGNNode, index: number): boolean {
    return Boolean(newChild);
  }
  replaceChildren(child_nodes: any, index: number): boolean {
    return Boolean(child_nodes);
  }
  update(fields: any, addFields: boolean = false) {
    return fields;
  }
  observeField(
    fieldName: string,
    portOrString: Function,
    infoFields?: string[],
  ): boolean {
    return this.nodeFieldObserverManager.observeField(fieldName, portOrString, infoFields);
  }
  observeFieldScoped(
    fieldName: string,
    portOrString: Function,
    infoFields?: string[],
  ): boolean {
    return this.nodeFieldObserverManager.observeFieldScoped(fieldName, portOrString, infoFields);
  }
  unobserveField(fieldName: string): boolean {
    return this.nodeFieldObserverManager.unobserveField(fieldName);
  }
  unobserveFieldScoped(fieldName: string): boolean {
    return this.nodeFieldObserverManager.unobserveFieldScoped(fieldName);
  }
  CallFunc(funcName: string, ...args: unknown[]): unknown {
    return this[funcName](...args);
  }
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-bridge-targets/web/sg/sg-global-functions-web.ts'), `import { remote } from '@hs-src/hosanna-ui/lib/logging';
function CreateObject(objectType: string, ...args: any[]): any {
  return { objectType, args };
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-bridge-targets/web/sg/WebSGNode.ts'), `import { ISGNNode } from '../../common/sg-api';
class WebSGNode {
  callFunc(funcName: string, ...args: unknown[]): unknown {
    return this.CallFunc(funcName, ...args);
  }
}
`);
    await writeFile(path.join(selectedSourceRoot, 'hosanna-bridge-targets/web/sg/WebSGScene.ts'), `import { ISGNGroup, ISGNScene, ISGNStandardDialog, ISGNRectangle } from '../../common/sg-api';
class WebSGScene {
  override callFunc(funcName: string, ...args: unknown[]): unknown {
    return super.callFunc(funcName, ...args);
  }
}
`);
    if (useCurrentAsync) {
      for (const name of ['AsyncCommandQueue.ts', 'AsyncManager.ts']) {
        const source = await readFile(new URL(`../../../src/hosanna-ui/async/${name}`, import.meta.url), 'utf8');
        await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/async', name), source);
      }
    } else {
      await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/async/AsyncCommandQueue.ts'), `import { AsyncCommand, IAsyncCommand, IAsyncEvent, AsyncCommandState } from './AsyncApi';
class AsyncCommandQueue {
  private dispatchCommand(command: AsyncCommand) {
    const handlingTask = this.getNextFreeTask();
    const taskCommand = this.getTaskCommand(command, handlingTask);
    (handlingTask as any).command = taskCommand;
  }
}
`);
      await writeFile(path.join(selectedSourceRoot, 'hosanna-ui/async/AsyncManager.ts'), `import { IAsyncCommand, IAsyncEvent } from './AsyncApi';
class AsyncManager {
  onCommandChange(event: IROSGNodeEvent<IAsyncCommand<any>>) {
    this.processCommand(event.getData());
  }
}
`);
    }
    await writeFile(path.join(selectedSourceRoot, 'hosanna-list/CollectionView.ts'), `import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
class CollectionView {
  _tick(delta: number): void {
    if (delta > 0) {
      delta--;
    }
  }

  /*******************************************************************
   * Rendering
   *******************************************************************/
}
`);
    if (!virtualNodeTarget) {
      await assert.rejects(
        installFrameworkSource(runtimeRoot, selectedSourceRoot, appSourceRoot),
        /Could not instrument VirtualSGNode.ts: missing browser implementation/,
      );
      return;
    }
    const installedRoot = await installFrameworkSource(runtimeRoot, selectedSourceRoot, appSourceRoot);

    assert.equal(await readFile(path.join(installedRoot, 'marker.txt'), 'utf8'), 'selected revision');
    assert.equal(await readFile(path.join(installedRoot, 'app-marker.txt'), 'utf8'), 'test app');
    assert.match(await readFile(path.join(installedRoot, 'hosanna-list/CollectionView.ts'), 'utf8'), /benchmarkTickCount/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-ui/lib/BaseApp.ts'), 'utf8'), /recordViewManagerTick/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-ui/lib/ViewManager.ts'), 'utf8'), /countViewManagerDirtyStatePass/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-ui/lib/FragmentUtils.ts'), 'utf8'), /countViewFragmentUpdate/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-bridge-lib/decorators.ts'), 'utf8'), /countSceneGraphDirectFieldWrite/);
    assert.match(await readFile(path.join(installedRoot, virtualNodeRelativePath), 'utf8'), /countSceneGraphNodeUpdate/);
    assert.match(await readFile(path.join(installedRoot, virtualNodeRelativePath), 'utf8'), /countSceneGraphObserveField/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-bridge-targets/web/sg/sg-global-functions-web.ts'), 'utf8'), /countCreateObject/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-bridge-targets/web/sg/WebSGNode.ts'), 'utf8'), /countSceneGraphCallFunc/);
    assert.match(await readFile(path.join(installedRoot, 'hosanna-bridge-targets/web/sg/WebSGScene.ts'), 'utf8'), /countSceneGraphCallFunc/);
    const queue = await readFile(path.join(installedRoot, 'hosanna-ui/async/AsyncCommandQueue.ts'), 'utf8');
    const manager = await readFile(path.join(installedRoot, 'hosanna-ui/async/AsyncManager.ts'), 'utf8');
    assert.equal(queue.match(/countAsyncTaskDispatch\(\);/g)?.length, 1);
    assert.equal(manager.match(/countAsyncManagerCommandObserverCallback\(\);/g)?.length, 1);
    assert.match(queue, /countAsyncTaskDispatch\(\);\n    (?:handlingTask|\(handlingTask as any\))\.command = taskCommand;/);
    assert.match(manager, /onCommandChange\(event: [^\n]+\) \{\n    countAsyncManagerCommandObserverCallback\(\);/);
    assert.ok(installedRoot.startsWith(`${runtimeRoot}${path.sep}`));
    assert.doesNotMatch(await readFile(path.join(selectedSourceRoot, virtualNodeRelativePath), 'utf8'), /countSceneGraphNodeUpdate/);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

test('focus lifecycle instrumentation counts attempts, allocations and actual removals in old and new sources', () => {
  for (const storage of ['this.percentRecipients[id]', 'cell._focusPercentRegistration']) {
    const source = `class Manager {
  registerFocusPercentCell(cell: ICollectionViewCell, force = false): void {
    const previous = ${storage};
    if (previous === undefined) {
      registration = { cell };
    }
  }
  unregisterFocusPercentCell(cell: ICollectionViewCell): void {
    const registration = ${storage};
    if (registration === undefined) return;
    const row = this.percentRows[registration.rowKey];
  }
}`;
    const output = instrumentFocusPercentLifecycle(source);
    assert.equal(output.match(/countFocusPercentRegistrationAttempt\(\);/g).length, 1);
    assert.equal(output.match(/countFocusPercentRegistrationRecord\(\);/g).length, 1);
    assert.ok(output.indexOf('countFocusPercentRemoval();') > output.indexOf('if (registration === undefined) return;'));
  }
  assert.throws(() => instrumentFocusPercentLifecycle('changed method'), /Missing focus lifecycle/);
});


test('tick timing separates a final active tick from the idle polling tail without rounding', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hs-tick-boundary-'));
  try {
    await mkdir(path.join(root, 'hosanna-list'));
    const file = path.join(root, 'hosanna-list/CollectionView.ts');
    await writeFile(file, `import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
export class CollectionView {
  isAnimating = true;
  consume: (us: number) => void;
  _tick(delta: number): void {
    this.consume(35);
    if (this.isAnimating) {
      this.consume(10000);
      this.isAnimating = false;
    }
  }

  /*******************************************************************
   * Rendering
   */
}
`);
    await instrumentCollectionViewTicks(root);
    const output = ts.transpileModule(await readFile(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    let now = 0;
    let start = 0;
    const context = { exports: {}, __ROKU__: true, CreateObject: () => ({ Mark() { start = now; }, TotalMicroseconds() { return now - start; }, TotalMilliseconds() { throw new Error('Native precision regressed'); } }) };
    vm.runInNewContext(output, context);
    const cv = new context.exports.CollectionView();
    cv.consume = us => { now += us; };
    cv.benchmarkMetricsEnabled = true;
    cv._tick(16.7);
    cv._tick(16.7);
    assert.equal(cv.benchmarkTickCount, 2);
    assert.equal(cv.benchmarkActiveTickCount, 1);
    assert.equal(cv.benchmarkIdleTickCount, 1);
    assert.equal(cv.benchmarkActiveTickDuration, 10.035);
    assert.equal(cv.benchmarkIdleTickDuration, 0.035);
    assert.ok(Math.abs(cv.benchmarkTickTotalDuration - 10.07) < 1e-9);
    cv.benchmarkMetricsEnabled = false;
    cv._tick(16.7);
    assert.equal(cv.benchmarkTickCount, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test('launch combination preserves timing partitions and rejects mixed or missing v2 data', () => {
  const result = { timingProtocol: 'cv-tick-v2', samples: [1], activeTickCountSamples: [42], idleTickCountSamples: [1], activeTickTotalDurationSamples: [420], idleTickTotalDurationSamples: [0.035] };
  const combined = combinePerformanceLaunches([result, result]);
  assert.deepEqual(combined.activeTickCountSamples, [42, 42]);
  assert.deepEqual(combined.idleTickTotalDurationSamples, [0.035, 0.035]);
  assert.throws(() => combinePerformanceLaunches([result, { ...result, timingProtocol: undefined }]), /different timing protocols/);
  assert.throws(() => combinePerformanceLaunches([{ ...result, activeTickCountSamples: undefined }]), /Incomplete timing partition/);
});
