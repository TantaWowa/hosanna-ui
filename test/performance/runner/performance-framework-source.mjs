import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

function runGit(frameworkRoot, args) {
  const result = spawnSync('git', args, { cwd: frameworkRoot, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `git ${args[0]} failed`);
  }
  return result.stdout.trim();
}

export function optionValue(name) {
  const exactIndex = process.argv.indexOf(name);
  if (exactIndex >= 0) return process.argv[exactIndex + 1];
  const prefix = `${name}=`;
  return process.argv.find(argument => argument.startsWith(prefix))?.slice(prefix.length);
}

export const PERFORMANCE_SCENARIO_DEFINITIONS = [
  {
    id: 'cv-horizontal-scroll-fixed',
    group: 'horizontal',
    description: 'Horizontal CollectionView scroll using fixed focus animation.',
  },
  {
    id: 'cv-horizontal-scroll-floating',
    group: 'horizontal',
    description: 'Horizontal CollectionView scroll using floating focus animation.',
  },
  {
    id: 'cv-horizontal-scroll-hybrid',
    group: 'horizontal',
    description: 'Horizontal CollectionView scroll using hybrid focus animation.',
  },
  {
    id: 'cv-vertical-longpress-fixed',
    group: 'vertical',
    description: 'Vertical long-press scroll using fixed focus animation.',
  },
  {
    id: 'cv-vertical-longpress-floating',
    group: 'vertical',
    description: 'Vertical long-press scroll using floating focus animation.',
  },
  {
    id: 'cv-vertical-longpress-hybrid',
    group: 'vertical',
    description: 'Vertical long-press scroll using hybrid focus animation.',
  },
  {
    id: 'cv-vertical-longpress-focusable-headers-fixed',
    group: 'vertical-focusable-headers',
    description: 'Vertical long-press through focusable supplementary headers using fixed focus animation.',
  },
  {
    id: 'cv-vertical-longpress-focusable-headers-floating',
    group: 'vertical-focusable-headers',
    description: 'Vertical long-press through focusable supplementary headers using floating focus animation.',
  },
  {
    id: 'cv-vertical-longpress-focusable-headers-hybrid',
    group: 'vertical-focusable-headers',
    description: 'Vertical long-press through focusable supplementary headers using hybrid focus animation.',
  },
  {
    id: 'cv-horizontal-scroll-mixed-listeners',
    group: 'mixed-listeners',
    requiresFocusPercent: true,
    description: 'Horizontal scroll through ordinary cells while another realized row has a listening cell and header.',
  },
  {
    id: 'cv-vertical-longpress-mixed-listeners',
    group: 'mixed-listeners',
    requiresFocusPercent: true,
    description: 'Vertical long-press from a listening row through ordinary rows, verifying listener overlap and exit.',
  },
  {
    id: 'cv-horizontal-disabled-recycling',
    group: 'recycling',
    optIn: true,
    description: 'Two horizontal out-and-back cycles without listeners, verifying cell removal and pooled rebinding.',
  },
  {
    id: 'cv-vertical-mixed-recycling',
    group: 'recycling',
    requiresFocusPercent: true,
    description: 'Two vertical out-and-back cycles with an unrelated listener, replacing its row through public data-source updates to prove pooled row and cell rebinding.',
  },
  {
    id: 'cv-grid-mixed-recycling', group: 'mixed-grid', requiresFocusPercent: true,
    description: 'Two out-and-back journeys through a 400-item five-column grid with interleaved ordinary, item, row and combined listeners and actual pooled reuse.',
  },
  {
    id: 'app-config-styles', group: 'styles', optIn: true, platform: 'roku',
    description: 'Roku only. Time recursive resolution of an 18-value card and compare uncached and cached lookups.',
  },
];

export const PERFORMANCE_SCENARIOS = PERFORMANCE_SCENARIO_DEFINITIONS.map(definition => definition.id);

export function performanceScenario() {
  const scenario = optionValue('--scenario') ?? PERFORMANCE_SCENARIOS[0];
  if (!PERFORMANCE_SCENARIOS.includes(scenario)) {
    throw new Error(`Unknown performance scenario: ${scenario}`);
  }
  return scenario;
}

export function assertUsablePerformanceResult(result) {
  const hasRequestedSamples = Array.isArray(result.samples)
    && result.samples.length >= 3
    && result.samples.length === result.requestedMeasuredRuns;
  if (!hasRequestedSamples || result.invalidMeasuredRuns !== 0) {
    throw new Error(`Benchmark produced invalid measurements: ${JSON.stringify(result)}`);
  }
}

export async function captureUsablePerformanceResult(capture, {
  maxAttempts = 2,
  onRetry = () => {},
} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error('maxAttempts must be a positive integer');
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await capture(attempt);
      assertUsablePerformanceResult(result);
      return result;
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      await onRetry(error, attempt);
    }
  }

  throw new Error('Performance capture attempts were exhausted');
}

const ROKU_RUN_FAILURE_MARKERS = [
  'Parsing failed with unhandled error:',
  'Build failed with critical errors',
  '❌ Deploy failed',
  '❌ run failed',
];

export function findRokuRunFailure(output) {
  return ROKU_RUN_FAILURE_MARKERS.find(marker => output.includes(marker));
}

export function currentRevision(frameworkRoot) {
  const commit = runGit(frameworkRoot, ['rev-parse', 'HEAD']);
  const dirty = runGit(frameworkRoot, ['status', '--porcelain', '--', 'src']);
  return `${commit}${dirty ? '+dirty' : ''}`;
}

const PERFORMANCE_SAMPLE_FIELDS = [
  'samples',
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
  'sceneGraphDirectFieldWritesByNameSamples',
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

export function combinePerformanceLaunches(results) {
  if (results.length === 0) throw new Error('At least one performance launch result is required');
  const combined = { ...results[0], launchCycles: results.length };
  if (results.some(result => result.timingProtocol !== combined.timingProtocol)) throw new Error('Cannot combine different timing protocols');
  for (const field of ['activeTickCountSamples', 'idleTickCountSamples', 'activeTickTotalDurationSamples', 'idleTickTotalDurationSamples']) {
    if (combined.timingProtocol !== 'cv-tick-v2' && results.every(result => result[field] === undefined)) continue;
    if (results.some(result => !Array.isArray(result[field]) || result[field].length !== result.samples.length)) throw new Error(`Incomplete timing partition: ${field}`);
    combined[field] = results.flatMap(result => result[field]);
  }
  const sampleFields = combined.scenario === 'app-config-styles'
    ? ['samples', 'uncachedLookupSamples', 'cachedLookupSamples']
    : PERFORMANCE_SAMPLE_FIELDS;
  for (const field of sampleFields) {
    combined[field] = results.flatMap(result => result[field]);
  }
  if (results.some(result => result.scenarioEvidenceSamples !== undefined)) {
    combined.scenarioEvidenceSamples = results.flatMap(result => result.scenarioEvidenceSamples ?? []);
  }
  combined.requestedMeasuredRuns = results.reduce((total, result) => total + result.requestedMeasuredRuns, 0);
  combined.validMeasuredRuns = results.reduce((total, result) => total + result.validMeasuredRuns, 0);
  combined.invalidMeasuredRuns = results.reduce((total, result) => total + result.invalidMeasuredRuns, 0);
  return combined;
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

export async function installFrameworkSource(runtimeRoot, frameworkSourceRoot, appSourceRoot) {
  const runtimeSourceRoot = path.join(runtimeRoot, 'src');
  if (!isWithin(runtimeRoot, runtimeSourceRoot)) throw new Error(`Unsafe benchmark destination: ${runtimeSourceRoot}`);
  await rm(runtimeSourceRoot, { recursive: true, force: true });
  await cp(frameworkSourceRoot, runtimeSourceRoot, { recursive: true, force: true });
  await cp(appSourceRoot, runtimeSourceRoot, { recursive: true, force: true });
  await instrumentCollectionViewTicks(runtimeSourceRoot);
  await instrumentBenchmarkSignals(runtimeSourceRoot);
  const focusPath = path.join(runtimeSourceRoot, 'hosanna-list/CollectionViewFocusManager.ts');
  const focusSource = await readFile(focusPath, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
  if (focusSource.includes('registerFocusPercentCell(')) {
    await writeFile(focusPath, instrumentFocusPercentLifecycle(focusSource));
  }
  return runtimeSourceRoot;
}

async function replaceInstrumentedSource(filePath, replacements, requiredMarker) {
  let source = await readFile(filePath, 'utf8');
  for (const [before, after] of replacements) {
    if (!source.includes(before)) {
      throw new Error(`Could not instrument ${path.basename(filePath)}: missing ${JSON.stringify(before)}`);
    }
    source = source.replace(before, after);
  }
  if (!source.includes(requiredMarker)) {
    throw new Error(`Could not instrument ${path.basename(filePath)}: missing result marker`);
  }
  await writeFile(filePath, source);
}

async function resolveVirtualSGNodePath(frameworkSourceRoot) {
  // Baseline captures archive older Git revisions where the same browser
  // implementation lived in common-native. Only the benchmark accepts that
  // historical layout; current runtime source remains owned by web.
  const candidates = [
    'hosanna-bridge-targets/web/sg/VirtualSGNode.ts',
    'hosanna-bridge-targets/common-native/sg/VirtualSGNode.ts',
  ];
  for (const relativePath of candidates) {
    const filePath = path.join(frameworkSourceRoot, relativePath);
    try {
      if ((await stat(filePath)).isFile()) return filePath;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new Error(`Could not instrument VirtualSGNode.ts: missing browser implementation in ${frameworkSourceRoot}`);
}

async function instrumentBenchmarkSignals(frameworkSourceRoot) {
  const metricsImport = "from '@hs-src/performance/BenchmarkMetrics';";

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-bridge-lib/decorators.ts'),
    [
      [
        "import { copyOnReadForSGField } from './sg-field-copy';",
        "import { copyOnReadForSGField } from './sg-field-copy';\nimport { countSceneGraphDirectFieldWrite } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      [
        '  const setter = function (newVal: any) {\n',
        "  const setter = function (newVal: any) {\n    if (!this._isUpdating) countSceneGraphDirectFieldWrite(key);\n",
      ],
    ],
    'countSceneGraphDirectFieldWrite(key);',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/lib/BaseApp.ts'),
    [
      [
        "import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';",
        "import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';\nimport { benchmarkNow, benchmarkSignalsEnabled, recordFocusManagerTick, recordViewManagerTick } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      [
        '    this.viewManager._tick();\n    this.focusManager._tick();',
        `    if (benchmarkSignalsEnabled()) {
      const viewManagerTickStart = benchmarkNow();
      this.viewManager._tick();
      recordViewManagerTick(viewManagerTickStart);
      const focusManagerTickStart = benchmarkNow();
      this.focusManager._tick();
      recordFocusManagerTick(focusManagerTickStart);
    } else {
      this.viewManager._tick();
      this.focusManager._tick();
    }`,
      ],
    ],
    'recordFocusManagerTick(focusManagerTickStart)',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/lib/ViewManager.ts'),
    [
      [
        "import { ViewPhase } from './renderer-api';",
        "import { ViewPhase } from './renderer-api';\nimport { countViewManagerCleanupPass, countViewManagerDirtyStatePass, countViewManagerLayoutPass } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      [
        '    if (this.dirtyViews.length > 0) {\n',
        '    if (this.dirtyViews.length > 0) {\n      countViewManagerDirtyStatePass();\n',
      ],
      [
        '    if (this.layoutInvalidatedViews.length > 0) {\n',
        '    if (this.layoutInvalidatedViews.length > 0) {\n      countViewManagerLayoutPass();\n',
      ],
      [
        '    if (this.pendingCleanup.length > 0) {\n',
        '    if (this.pendingCleanup.length > 0) {\n      countViewManagerCleanupPass();\n',
      ],
    ],
    'countViewManagerCleanupPass();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/lib/FragmentUtils.ts'),
    [
      [
        "import { JsonData } from '../async/AsyncApi';",
        `import { JsonData } from '../async/AsyncApi';\nimport { countViewFragmentUpdate } ${metricsImport}`,
      ],
      [
        'export function applyDataMap(fragment: IViewFragment, content: unknown) {\n',
        'export function applyDataMap(fragment: IViewFragment, content: unknown) {\n  countViewFragmentUpdate();\n',
      ],
    ],
    'countViewFragmentUpdate();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/views/lib/ViewFragmentProvider.ts'),
    [
      [
        "import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';",
        "import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';\nimport { countViewFragmentUpdate } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      [
        '  public applyViewStatus(viewFragment: IViewFragment, status: ViewStatus) {\n',
        '  public applyViewStatus(viewFragment: IViewFragment, status: ViewStatus) {\n    countViewFragmentUpdate();\n',
      ],
    ],
    'countViewFragmentUpdate();',
  );

  await replaceInstrumentedSource(
    await resolveVirtualSGNodePath(frameworkSourceRoot),
    [
      [
        "import { I2DRectangle, ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';",
        `import { I2DRectangle, ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import {
  countSceneGraphAppendChild,
  countSceneGraphAppendChildren,
  countSceneGraphCreateChild,
  countSceneGraphCreateChildren,
  countSceneGraphInsertChild,
  countSceneGraphInsertChildren,
  countSceneGraphNodeUpdate,
  countSceneGraphRemoveChild,
  countSceneGraphRemoveChildIndex,
  countSceneGraphRemoveChildren,
  countSceneGraphRemoveChildrenIndex,
  countSceneGraphReparent,
  countSceneGraphReplaceChild,
  countSceneGraphReplaceChildren,
  countSceneGraphObserveField,
  countSceneGraphObserveFieldScoped,
  countSceneGraphUnobserveField,
  countSceneGraphUnobserveFieldScoped,
} from '@hs-src/performance/BenchmarkMetrics';`,
      ],
      ['  appendChild(child: ISGNNode): boolean {\n', '  appendChild(child: ISGNNode): boolean {\n    countSceneGraphAppendChild();\n'],
      ['  appendChildren(child_nodes: any): boolean {\n', '  appendChildren(child_nodes: any): boolean {\n    countSceneGraphAppendChildren();\n'],
      ["  createChild<T extends ISGNNode = ISGNNode>(nodeType: string): T {\n", "  createChild<T extends ISGNNode = ISGNNode>(nodeType: string): T {\n    countSceneGraphCreateChild();\n"],
      ["  createChildren<T extends ISGNNode = ISGNNode>(num_children: number, subtype: string): T[] {\n", "  createChildren<T extends ISGNNode = ISGNNode>(num_children: number, subtype: string): T[] {\n    countSceneGraphCreateChildren();\n"],
      ['  insertChild(child: ISGNNode, index: number): boolean {\n', '  insertChild(child: ISGNNode, index: number): boolean {\n    countSceneGraphInsertChild();\n'],
      ['  insertChildren(child_nodes: any, index: number): boolean {\n', '  insertChildren(child_nodes: any, index: number): boolean {\n    countSceneGraphInsertChildren();\n'],
      ['  removeChild(child: ISGNNode): boolean {\n', '  removeChild(child: ISGNNode): boolean {\n    countSceneGraphRemoveChild();\n'],
      ['  removeChildIndex(index: number): boolean {\n', '  removeChildIndex(index: number): boolean {\n    countSceneGraphRemoveChildIndex();\n'],
      ['  removeChildren(child_nodes: ISGNNode[]): boolean {\n', '  removeChildren(child_nodes: ISGNNode[]): boolean {\n    countSceneGraphRemoveChildren();\n'],
      ['  removeChildrenIndex(num_children: number, index: number): boolean {\n', '  removeChildrenIndex(num_children: number, index: number): boolean {\n    countSceneGraphRemoveChildrenIndex();\n'],
      ['  reparent(newParent: ISGNNode, adjustTransform: boolean): boolean {\n', '  reparent(newParent: ISGNNode, adjustTransform: boolean): boolean {\n    countSceneGraphReparent();\n'],
      ['  replaceChild(newChild: ISGNNode, index: number): boolean {\n', '  replaceChild(newChild: ISGNNode, index: number): boolean {\n    countSceneGraphReplaceChild();\n'],
      ['  replaceChildren(child_nodes: any, index: number): boolean {\n', '  replaceChildren(child_nodes: any, index: number): boolean {\n    countSceneGraphReplaceChildren();\n'],
      ['  update(fields: any, addFields: boolean = false) {\n', '  update(fields: any, addFields: boolean = false) {\n    countSceneGraphNodeUpdate();\n'],
      ['  ): boolean {\n    return this.nodeFieldObserverManager.observeField(fieldName, portOrString, infoFields);', '  ): boolean {\n    countSceneGraphObserveField();\n    return this.nodeFieldObserverManager.observeField(fieldName, portOrString, infoFields);'],
      ['  ): boolean {\n    return this.nodeFieldObserverManager.observeFieldScoped(fieldName, portOrString, infoFields);', '  ): boolean {\n    countSceneGraphObserveFieldScoped();\n    return this.nodeFieldObserverManager.observeFieldScoped(fieldName, portOrString, infoFields);'],
      ['  unobserveField(fieldName: string): boolean {\n', '  unobserveField(fieldName: string): boolean {\n    countSceneGraphUnobserveField();\n'],
      ['  unobserveFieldScoped(fieldName: string): boolean {\n', '  unobserveFieldScoped(fieldName: string): boolean {\n    countSceneGraphUnobserveFieldScoped();\n'],
    ],
    'countSceneGraphUnobserveFieldScoped();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-bridge-targets/web/sg/WebSGNode.ts'),
    [
      [
        "import { ISGNNode } from '../../common/sg-api';",
        "import { ISGNNode } from '../../common/sg-api';\nimport { countSceneGraphCallFunc } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      ['  callFunc(funcName: string, ...args: unknown[]): unknown {\n', '  callFunc(funcName: string, ...args: unknown[]): unknown {\n    countSceneGraphCallFunc();\n'],
    ],
    'countSceneGraphCallFunc();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-bridge-targets/web/sg/WebSGScene.ts'),
    [
      [
        "import { ISGNGroup, ISGNScene, ISGNStandardDialog, ISGNRectangle } from '../../common/sg-api';",
        "import { ISGNGroup, ISGNScene, ISGNStandardDialog, ISGNRectangle } from '../../common/sg-api';\nimport { countSceneGraphCallFunc } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      ['  override callFunc(funcName: string, ...args: unknown[]): unknown {\n', '  override callFunc(funcName: string, ...args: unknown[]): unknown {\n    countSceneGraphCallFunc();\n'],
    ],
    'countSceneGraphCallFunc();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-bridge-targets/web/sg/sg-global-functions-web.ts'),
    [
      [
        "import { remote } from '@hs-src/hosanna-ui/lib/logging';",
        "import { remote } from '@hs-src/hosanna-ui/lib/logging';\nimport { countCreateObject } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      ['function CreateObject(objectType: string, ...args: any[]): any {\n', 'function CreateObject(objectType: string, ...args: any[]): any {\n  countCreateObject();\n'],
    ],
    'countCreateObject();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/async/AsyncCommandQueue.ts'),
    [
      [
        "import { AsyncCommand, IAsyncCommand, IAsyncEvent, AsyncCommandState } from './AsyncApi';",
        "import { AsyncCommand, IAsyncCommand, IAsyncEvent, AsyncCommandState } from './AsyncApi';\nimport { countAsyncTaskDispatch } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      ['    (handlingTask as any).command = taskCommand;\n', '    countAsyncTaskDispatch();\n    (handlingTask as any).command = taskCommand;\n'],
    ],
    'countAsyncTaskDispatch();',
  );

  await replaceInstrumentedSource(
    path.join(frameworkSourceRoot, 'hosanna-ui/async/AsyncManager.ts'),
    [
      [
        "import { IAsyncCommand, IAsyncEvent } from './AsyncApi';",
        "import { IAsyncCommand, IAsyncEvent } from './AsyncApi';\nimport { countAsyncManagerCommandObserverCallback } from '@hs-src/performance/BenchmarkMetrics';",
      ],
      ['  onCommandChange(event: IROSGNodeEvent<IAsyncCommand<any>>) {\n', '  onCommandChange(event: IROSGNodeEvent<IAsyncCommand<any>>) {\n    countAsyncManagerCommandObserverCallback();\n'],
    ],
    'countAsyncManagerCommandObserverCallback();',
  );
}

export async function instrumentCollectionViewTicks(frameworkSourceRoot) {
  const collectionViewPath = path.join(frameworkSourceRoot, 'hosanna-list/CollectionView.ts');
  const source = await readFile(collectionViewPath, 'utf8');
  const brsImport = "import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';";
  const instrumentedBrsImport = "import { IIdentifiable, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';";
  const methodStart = '  _tick(delta: number): void {\n';
  const methodEnd = '    }\n  }\n\n  /*******************************************************************\n   * Rendering';
  const instrumentedStart = `  benchmarkMetricsEnabled = false;
  benchmarkTickCount = 0;
  benchmarkActiveTickCount = 0;
  benchmarkIdleTickCount = 0;
  benchmarkActiveTickDuration = 0;
  benchmarkIdleTickDuration = 0;

  benchmarkTickTotalDuration = 0;
  benchmarkTickMaxDuration = 0;
  benchmarkSlowFrame16Count = 0;
  benchmarkSlowFrame33Count = 0;
  private readonly benchmarkTickClock: ISGROTimespan = CreateObject<ISGROTimespan>('roTimespan');

  _tick(delta: number): void {
    let benchmarkWasAnimating = false;
    if (this.benchmarkMetricsEnabled) {
      benchmarkWasAnimating = this.isAnimating;
      this.benchmarkTickClock.Mark();
      this.benchmarkTickCount++;
      if (delta > 16.7) this.benchmarkSlowFrame16Count++;
      if (delta > 33.3) this.benchmarkSlowFrame33Count++;
    }
`;
  const instrumentedEnd = `    }
    if (this.benchmarkMetricsEnabled) {
      let benchmarkTickDuration = 0;
      if (__ROKU__) {
        benchmarkTickDuration = (this.benchmarkTickClock as ISGROTimespan & { TotalMicroseconds(): number }).TotalMicroseconds() / 1000;
      }
      if (!__ROKU__) {
        benchmarkTickDuration = this.benchmarkTickClock.TotalMilliseconds();
      }
      this.benchmarkTickTotalDuration += benchmarkTickDuration;
      if (benchmarkWasAnimating || this.isAnimating) {
        this.benchmarkActiveTickCount++;
        this.benchmarkActiveTickDuration += benchmarkTickDuration;
      } else {
        this.benchmarkIdleTickCount++;
        this.benchmarkIdleTickDuration += benchmarkTickDuration;
      }
      this.benchmarkTickMaxDuration = Math.max(this.benchmarkTickMaxDuration, benchmarkTickDuration);
    }
  }

  /*******************************************************************
   * Rendering`;
  const instrumented = source
    .replace(brsImport, instrumentedBrsImport)
    .replace(methodStart, instrumentedStart)
    .replace(methodEnd, instrumentedEnd);
  if (instrumented === source || !instrumented.includes('benchmarkTickTotalDuration += benchmarkTickDuration')) {
    throw new Error('Could not instrument the isolated CollectionView tick method');
  }
  await writeFile(collectionViewPath, instrumented);
}

export async function materializeFrameworkRef(frameworkRoot, ref) {
  const revision = runGit(frameworkRoot, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'hosanna-perf-framework-'));
  const archivePath = path.join(temporaryRoot, 'framework.tar');
  const checkoutRoot = path.join(temporaryRoot, 'checkout');
  await mkdir(checkoutRoot);

  const archive = spawnSync('git', ['archive', '--format=tar', `--output=${archivePath}`, revision, 'src'], {
    cwd: frameworkRoot,
    encoding: 'utf8',
  });
  if (archive.status !== 0) {
    await rm(temporaryRoot, { recursive: true, force: true });
    throw new Error(archive.stderr.trim() || `Could not archive hosanna-ui revision ${revision}`);
  }
  const extract = spawnSync('tar', ['-xf', archivePath, '-C', checkoutRoot], { encoding: 'utf8' });
  if (extract.status !== 0) {
    await rm(temporaryRoot, { recursive: true, force: true });
    throw new Error(extract.stderr.trim() || `Could not extract hosanna-ui revision ${revision}`);
  }

  return {
    revision,
    sourceRoot: path.join(checkoutRoot, 'src'),
    cleanup: () => rm(temporaryRoot, { recursive: true, force: true }),
  };
}

/** Identical operation counters in both isolated sources, never in shipped framework code. */
export function instrumentFocusPercentLifecycle(source) {
  const markers = [
    ['registerFocusPercentCell(cell: ICollectionViewCell, force = false): void {', 'countFocusPercentRegistrationAttempt();'],
    ['      registration = {', 'countFocusPercentRegistrationRecord();'],
    ['    const row = this.percentRows[registration.rowKey];', 'countFocusPercentRemoval();'],
  ];
  for (const [marker, counter] of markers) {
    if (!source.includes(marker)) throw new Error(`Missing focus lifecycle instrumentation marker: ${marker}`);
    source = source.replace(marker, marker.startsWith('register') ? `${marker}\n    ${counter}` : `    ${counter}\n${marker}`);
  }
  return "import { countFocusPercentRegistrationAttempt, countFocusPercentRegistrationRecord, countFocusPercentRemoval } from '@hs-src/performance/BenchmarkMetrics';\n" + source;
}
