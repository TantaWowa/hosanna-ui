// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewHorizontalScrollScenarioViewStruct, CollectionViewHorizontalScrollScenario } from '@hs-generated/performance/scenarios/CollectionViewHorizontalScrollScenario-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewHorizontalScrollScenarioState } from '@hs-generated/performance/scenarios/CollectionViewHorizontalScrollScenario-generated-struct';
export { CollectionViewHorizontalScrollScenarioViewStruct, CollectionViewHorizontalScrollScenario };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import type { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import {
  resetBenchmarkSignals,
  setBenchmarkSignalsEnabled,
  snapshotBenchmarkSignals,
  type BenchmarkSignalSnapshot,
} from '../BenchmarkMetrics';

export const COLLECTION_VIEW_ID = 'collectionViewPerformance';
const FIXED_SCENARIO_ID = 'cv-horizontal-scroll-fixed';
let configuredScenarioId = FIXED_SCENARIO_ID;
let configuredRowSettingsKey = 'rows.performanceHorizontal';
export const COLLECTION_VIEW_PERFORMANCE_ITEM_COUNT = 200;
export const COLLECTION_VIEW_PERFORMANCE_START_INDEX = 0;
export const COLLECTION_VIEW_PERFORMANCE_TARGET_INDEX = 10;
export const COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS = 3;
export const COLLECTION_VIEW_PERFORMANCE_WEB_RUNS = 5;
export const COLLECTION_VIEW_PERFORMANCE_ROKU_RUNS = 10;
const RESET_SETTLE_MS = 100;
const INITIAL_SETTLE_MS = 1000;
const POLL_MS = 16;
const RUN_TIMEOUT_MS = 5000;
const VIEW_READY_TIMEOUT_MS = 10000;

type PerformanceItem = { id: string; title: string };

export function getCollectionViewPerformanceMeasuredRuns(isRoku: boolean): number {
  return isRoku ? COLLECTION_VIEW_PERFORMANCE_ROKU_RUNS : COLLECTION_VIEW_PERFORMANCE_WEB_RUNS;
}

export function createCollectionViewPerformanceItems(): PerformanceItem[] {
  const items: PerformanceItem[] = [];
  for (let i = 0; i < COLLECTION_VIEW_PERFORMANCE_ITEM_COUNT; i++) {
    items.push({
      id: `performance-item-${i}`,
      title: `Item ${i}`,
    });
  }
  return items;
}

export function configureHorizontalScrollScenario(scenarioId: string, rowSettingsKey: string): void {
  configuredScenarioId = scenarioId;
  configuredRowSettingsKey = rowSettingsKey;
}

interface PerformanceResult {
  runToken: string;
  scenario: string;
  platform: 'web' | 'roku';
  startIndex: number;
  targetIndex: number;
  warmupRuns: number;
  requestedMeasuredRuns: number;
  validMeasuredRuns: number;
  invalidMeasuredRuns: number;
  invalidRunDiagnostics: InvalidRunDiagnostic[];
  scenarioEvidenceSamples?: Record<string, number | boolean>[];
  samples: number[];
  timingProtocol: string;
  tickCountSamples: number[];
  activeTickCountSamples: number[];
  idleTickCountSamples: number[];
  activeTickTotalDurationSamples: number[];
  idleTickTotalDurationSamples: number[];

  tickTotalDurationSamples: number[];
  tickMaxDurationSamples: number[];
  slowFrame16Samples: number[];
  slowFrame33Samples: number[];
  viewManagerTickCountSamples: number[];
  viewManagerTickTotalDurationSamples: number[];
  viewManagerTickMaxDurationSamples: number[];
  viewManagerDirtyStatePassCountSamples: number[];
  viewManagerLayoutPassCountSamples: number[];
  viewManagerCleanupPassCountSamples: number[];
  focusManagerTickCountSamples: number[];
  focusManagerTickTotalDurationSamples: number[];
  focusManagerTickMaxDurationSamples: number[];
  viewFragmentUpdateCountSamples: number[];
  sceneGraphNodeUpdateCountSamples: number[];
  sceneGraphDirectFieldWriteCountSamples: number[];
  sceneGraphDirectVisibleWriteCountSamples: number[];
  sceneGraphDirectTranslationWriteCountSamples: number[];
  sceneGraphDirectFieldWritesByNameSamples: Record<string, number>[];
  sceneGraphAppendChildCountSamples: number[];
  sceneGraphAppendChildrenCountSamples: number[];
  sceneGraphCreateChildCountSamples: number[];
  sceneGraphCreateChildrenCountSamples: number[];
  sceneGraphInsertChildCountSamples: number[];
  sceneGraphInsertChildrenCountSamples: number[];
  sceneGraphRemoveChildCountSamples: number[];
  sceneGraphRemoveChildIndexCountSamples: number[];
  sceneGraphRemoveChildrenCountSamples: number[];
  sceneGraphRemoveChildrenIndexCountSamples: number[];
  sceneGraphReparentCountSamples: number[];
  sceneGraphReplaceChildCountSamples: number[];
  sceneGraphReplaceChildrenCountSamples: number[];
  createObjectCountSamples: number[];
  sceneGraphObserveFieldCountSamples: number[];
  sceneGraphObserveFieldScopedCountSamples: number[];
  sceneGraphUnobserveFieldCountSamples: number[];
  sceneGraphUnobserveFieldScopedCountSamples: number[];
  sceneGraphCallFuncCountSamples: number[];
  asyncTaskDispatchCountSamples: number[];
  asyncManagerCommandObserverCallbackCountSamples: number[];
}

interface InvalidRunDiagnostic {
  measuredRun: number;
  reason: 'timeout-before-target';
  elapsedMs: number;
  focusedRowIndex: number;
  focusedItemIndex: number;
  targetRowIndex: number;
  targetItemIndex: number;
  animationObserved: boolean;
  scenarioEvidence?: Record<string, number | boolean>;
}

interface InstrumentedCollectionViewMetrics {
  benchmarkMetricsEnabled: boolean;
  benchmarkTickCount: number;
  benchmarkActiveTickCount: number;
  benchmarkIdleTickCount: number;
  benchmarkActiveTickDuration: number;
  benchmarkIdleTickDuration: number;

  benchmarkTickTotalDuration: number;
  benchmarkTickMaxDuration: number;
  benchmarkSlowFrame16Count: number;
  benchmarkSlowFrame33Count: number;
}

/**
 * One proof-of-value performance scenario. It automatically runs a fixed
 * horizontal CollectionView animation after framework logging is disabled.
 */
@view('CollectionViewHorizontalScrollScenario')
export class CollectionViewHorizontalScrollScenarioView extends BaseView<CollectionViewHorizontalScrollScenarioState> {
  @state protected dataSource = new CollectionViewDataSource([]);

  private benchmarkRunning = false;
  private completedRuns = 0;
  private invalidMeasuredRuns = 0;
  private invalidRunDiagnostics: InvalidRunDiagnostic[] = [];
  private scenarioEvidenceSamples: Record<string, number | boolean>[] = [];
  private viewReadyWaitMs = 0;
  private animationObserved = false;
  private samples: number[] = [];
  private tickCountSamples: number[] = [];
  private activeTickCountSamples: number[] = [];
  private idleTickCountSamples: number[] = [];
  private activeTickTotalDurationSamples: number[] = [];
  private idleTickTotalDurationSamples: number[] = [];

  private tickTotalDurationSamples: number[] = [];
  private tickMaxDurationSamples: number[] = [];
  private slowFrame16Samples: number[] = [];
  private slowFrame33Samples: number[] = [];
  private viewManagerTickCountSamples: number[] = [];
  private viewManagerTickTotalDurationSamples: number[] = [];
  private viewManagerTickMaxDurationSamples: number[] = [];
  private viewManagerDirtyStatePassCountSamples: number[] = [];
  private viewManagerLayoutPassCountSamples: number[] = [];
  private viewManagerCleanupPassCountSamples: number[] = [];
  private focusManagerTickCountSamples: number[] = [];
  private focusManagerTickTotalDurationSamples: number[] = [];
  private focusManagerTickMaxDurationSamples: number[] = [];
  private viewFragmentUpdateCountSamples: number[] = [];
  private sceneGraphNodeUpdateCountSamples: number[] = [];
  private sceneGraphDirectFieldWriteCountSamples: number[] = [];
  private sceneGraphDirectVisibleWriteCountSamples: number[] = [];
  private sceneGraphDirectTranslationWriteCountSamples: number[] = [];
  private sceneGraphDirectFieldWritesByNameSamples: Record<string, number>[] = [];
  private sceneGraphAppendChildCountSamples: number[] = [];
  private sceneGraphAppendChildrenCountSamples: number[] = [];
  private sceneGraphCreateChildCountSamples: number[] = [];
  private sceneGraphCreateChildrenCountSamples: number[] = [];
  private sceneGraphInsertChildCountSamples: number[] = [];
  private sceneGraphInsertChildrenCountSamples: number[] = [];
  private sceneGraphRemoveChildCountSamples: number[] = [];
  private sceneGraphRemoveChildIndexCountSamples: number[] = [];
  private sceneGraphRemoveChildrenCountSamples: number[] = [];
  private sceneGraphRemoveChildrenIndexCountSamples: number[] = [];
  private sceneGraphReparentCountSamples: number[] = [];
  private sceneGraphReplaceChildCountSamples: number[] = [];
  private sceneGraphReplaceChildrenCountSamples: number[] = [];
  private createObjectCountSamples: number[] = [];
  private sceneGraphObserveFieldCountSamples: number[] = [];
  private sceneGraphObserveFieldScopedCountSamples: number[] = [];
  private sceneGraphUnobserveFieldCountSamples: number[] = [];
  private sceneGraphUnobserveFieldScopedCountSamples: number[] = [];
  private sceneGraphCallFuncCountSamples: number[] = [];
  private asyncTaskDispatchCountSamples: number[] = [];
  private asyncManagerCommandObserverCallbackCountSamples: number[] = [];
  private currentTickCount = 0;
  private currentActiveTickCount = 0;
  private currentIdleTickCount = 0;
  private currentActiveTickDuration = 0;
  private currentIdleTickDuration = 0;

  private currentTickTotalDuration = 0;
  private currentTickMaxDuration = 0;
  private currentSlowFrame16Count = 0;
  private currentSlowFrame33Count = 0;
  private readonly runClock: ISGROTimespan = CreateObject<ISGROTimespan>('roTimespan');
  private webConsoleLoggers: {
    log: (...data: unknown[]) => void;
    info: (...data: unknown[]) => void;
    warn: (...data: unknown[]) => void;
    error: (...data: unknown[]) => void;
  } | undefined;

  constructor() {
    super();
    this.dataSource.appendRows(this.makeRows(), undefined, true);
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    if (__ROKU__) {
      hs_native_roku('print "HS_PERF_STATUS mounted"');
    }
    setTimeout(() => this.startBenchmark(), INITIAL_SETTLE_MS);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: COLLECTION_VIEW_ID,
      dataSource: this.dataSource,
    }).isInitialFocus()];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (event.key === Key.Play && event.isKeyPress && !this.benchmarkRunning) {
      event.preventDefault = true;
      this.startBenchmark();
      return;
    }
    super.onInputEvent(event);
  }

  private startBenchmark(): void {
    if (this.benchmarkRunning) {
      return;
    }
    if (__WEB__) {
      this.webConsoleLoggers = {
        log: console.log,
        info: console.info,
        warn: console.warn,
        error: console.error,
      };
      console.log = () => { };
      console.info = () => { };
      console.warn = () => { };
      console.error = () => { };
    }
    if (__ROKU__) {
      hs_native_roku('print "HS_PERF_STATUS started"');
    }
    this.benchmarkRunning = true;
    this.completedRuns = 0;
    this.invalidMeasuredRuns = 0;
    this.invalidRunDiagnostics = [];
    this.scenarioEvidenceSamples = [];
    this.viewReadyWaitMs = 0;
    this.samples = [];
    this.tickCountSamples = [];
    this.activeTickCountSamples = [];
    this.idleTickCountSamples = [];
    this.activeTickTotalDurationSamples = [];
    this.idleTickTotalDurationSamples = [];

    this.tickTotalDurationSamples = [];
    this.tickMaxDurationSamples = [];
    this.slowFrame16Samples = [];
    this.slowFrame33Samples = [];
    this.viewManagerTickCountSamples = [];
    this.viewManagerTickTotalDurationSamples = [];
    this.viewManagerTickMaxDurationSamples = [];
    this.viewManagerDirtyStatePassCountSamples = [];
    this.viewManagerLayoutPassCountSamples = [];
    this.viewManagerCleanupPassCountSamples = [];
    this.focusManagerTickCountSamples = [];
    this.focusManagerTickTotalDurationSamples = [];
    this.focusManagerTickMaxDurationSamples = [];
    this.viewFragmentUpdateCountSamples = [];
    this.sceneGraphNodeUpdateCountSamples = [];
    this.sceneGraphDirectFieldWriteCountSamples = [];
    this.sceneGraphDirectVisibleWriteCountSamples = [];
    this.sceneGraphDirectTranslationWriteCountSamples = [];
    this.sceneGraphDirectFieldWritesByNameSamples = [];
    this.sceneGraphAppendChildCountSamples = [];
    this.sceneGraphAppendChildrenCountSamples = [];
    this.sceneGraphCreateChildCountSamples = [];
    this.sceneGraphCreateChildrenCountSamples = [];
    this.sceneGraphInsertChildCountSamples = [];
    this.sceneGraphInsertChildrenCountSamples = [];
    this.sceneGraphRemoveChildCountSamples = [];
    this.sceneGraphRemoveChildIndexCountSamples = [];
    this.sceneGraphRemoveChildrenCountSamples = [];
    this.sceneGraphRemoveChildrenIndexCountSamples = [];
    this.sceneGraphReparentCountSamples = [];
    this.sceneGraphReplaceChildCountSamples = [];
    this.sceneGraphReplaceChildrenCountSamples = [];
    this.createObjectCountSamples = [];
    this.sceneGraphObserveFieldCountSamples = [];
    this.sceneGraphObserveFieldScopedCountSamples = [];
    this.sceneGraphUnobserveFieldCountSamples = [];
    this.sceneGraphUnobserveFieldScopedCountSamples = [];
    this.sceneGraphCallFuncCountSamples = [];
    this.asyncTaskDispatchCountSamples = [];
    this.asyncManagerCommandObserverCallbackCountSamples = [];
    this.startNextRun();
  }

  private startNextRun(): void {
    const collectionView = this.getCollectionView();
    if (!collectionView) {
      if (this.viewReadyWaitMs < VIEW_READY_TIMEOUT_MS) {
        this.viewReadyWaitMs += POLL_MS;
        setTimeout(() => this.startNextRun(), POLL_MS);
        return;
      }
      this.invalidMeasuredRuns = this.getMeasuredRunCount();
      this.finishBenchmark();
      return;
    }
    this.viewReadyWaitMs = 0;
    collectionView.jumpToRow(this.startRowIndex, this.startItemIndex, true);
    setTimeout(() => {
      this.animationObserved = false;
      this.resetTickMetrics();
      resetBenchmarkSignals();
      setBenchmarkSignalsEnabled(true);
      this.setTickMetricsEnabled(collectionView, true);
      this.runClock.Mark();
      this.startMeasuredScroll(collectionView);
      this.pollRunCompletion(collectionView);
    }, RESET_SETTLE_MS);
  }

  private pollRunCompletion(collectionView: CollectionViewView): void {
    this.observeMeasuredScroll(collectionView);
    const elapsedMs = this.runClock.TotalMilliseconds();
    if (collectionView.isAnimating) {
      this.animationObserved = true;
    }
    if (this.animationObserved && !collectionView.isAnimating && this.isCompletedRunValid(collectionView)) {
      this.captureTickMetrics(collectionView);
      const signals = this.captureBenchmarkSignals();
      if (this.completedRuns >= COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS) {
        this.samples.push(elapsedMs);
        this.tickCountSamples.push(this.currentTickCount);
        this.activeTickCountSamples.push(this.currentActiveTickCount);
        this.idleTickCountSamples.push(this.currentIdleTickCount);
        this.activeTickTotalDurationSamples.push(this.currentActiveTickDuration);
        this.idleTickTotalDurationSamples.push(this.currentIdleTickDuration);

        this.tickTotalDurationSamples.push(this.currentTickTotalDuration);
        this.tickMaxDurationSamples.push(this.currentTickMaxDuration);
        this.slowFrame16Samples.push(this.currentSlowFrame16Count);
        this.slowFrame33Samples.push(this.currentSlowFrame33Count);
        this.appendBenchmarkSignals(signals);
        const evidence = this.getRunEvidence();
        if (evidence) this.scenarioEvidenceSamples.push(evidence);
      }
      this.endMeasuredScroll(collectionView);
      this.completeRun();
      return;
    }

    if (elapsedMs >= this.runTimeoutMs) {
      this.setTickMetricsEnabled(collectionView, false);
      setBenchmarkSignalsEnabled(false);
      if (this.completedRuns >= COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS) {
        this.invalidMeasuredRuns++;
        this.appendInvalidRunDiagnostic('timeout-before-target', collectionView, elapsedMs);
      }
      this.endMeasuredScroll(collectionView);
      this.completeRun();
      return;
    }

    setTimeout(() => this.pollRunCompletion(collectionView), POLL_MS);
  }

  private completeRun(): void {
    this.completedRuns++;
    if (this.completedRuns >= COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS + this.getMeasuredRunCount()) {
      this.finishBenchmark();
      return;
    }
    setTimeout(() => this.startNextRun(), RESET_SETTLE_MS);
  }

  private finishBenchmark(): void {
    const result: PerformanceResult = {
      runToken: '__HS_PERF_RUN_TOKEN__',
      scenario: this.scenarioId,
      platform: __ROKU__ ? 'roku' : 'web',
      startIndex: this.resultStartIndex,
      targetIndex: this.resultTargetIndex,
      warmupRuns: COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS,
      requestedMeasuredRuns: this.getMeasuredRunCount(),
      validMeasuredRuns: this.samples.length,
      invalidMeasuredRuns: this.invalidMeasuredRuns,
      invalidRunDiagnostics: this.invalidRunDiagnostics,
      scenarioEvidenceSamples: this.scenarioEvidenceSamples.length > 0 ? this.scenarioEvidenceSamples : undefined,
      samples: this.samples,
      timingProtocol: 'cv-tick-v2',
      tickCountSamples: this.tickCountSamples,
      activeTickCountSamples: this.activeTickCountSamples,
      idleTickCountSamples: this.idleTickCountSamples,
      activeTickTotalDurationSamples: this.activeTickTotalDurationSamples,
      idleTickTotalDurationSamples: this.idleTickTotalDurationSamples,

      tickTotalDurationSamples: this.tickTotalDurationSamples,
      tickMaxDurationSamples: this.tickMaxDurationSamples,
      slowFrame16Samples: this.slowFrame16Samples,
      slowFrame33Samples: this.slowFrame33Samples,
      viewManagerTickCountSamples: this.viewManagerTickCountSamples,
      viewManagerTickTotalDurationSamples: this.viewManagerTickTotalDurationSamples,
      viewManagerTickMaxDurationSamples: this.viewManagerTickMaxDurationSamples,
      viewManagerDirtyStatePassCountSamples: this.viewManagerDirtyStatePassCountSamples,
      viewManagerLayoutPassCountSamples: this.viewManagerLayoutPassCountSamples,
      viewManagerCleanupPassCountSamples: this.viewManagerCleanupPassCountSamples,
      focusManagerTickCountSamples: this.focusManagerTickCountSamples,
      focusManagerTickTotalDurationSamples: this.focusManagerTickTotalDurationSamples,
      focusManagerTickMaxDurationSamples: this.focusManagerTickMaxDurationSamples,
      viewFragmentUpdateCountSamples: this.viewFragmentUpdateCountSamples,
      sceneGraphNodeUpdateCountSamples: this.sceneGraphNodeUpdateCountSamples,
      sceneGraphDirectFieldWriteCountSamples: this.sceneGraphDirectFieldWriteCountSamples,
      sceneGraphDirectVisibleWriteCountSamples: this.sceneGraphDirectVisibleWriteCountSamples,
      sceneGraphDirectTranslationWriteCountSamples: this.sceneGraphDirectTranslationWriteCountSamples,
      sceneGraphDirectFieldWritesByNameSamples: this.sceneGraphDirectFieldWritesByNameSamples,
      sceneGraphAppendChildCountSamples: this.sceneGraphAppendChildCountSamples,
      sceneGraphAppendChildrenCountSamples: this.sceneGraphAppendChildrenCountSamples,
      sceneGraphCreateChildCountSamples: this.sceneGraphCreateChildCountSamples,
      sceneGraphCreateChildrenCountSamples: this.sceneGraphCreateChildrenCountSamples,
      sceneGraphInsertChildCountSamples: this.sceneGraphInsertChildCountSamples,
      sceneGraphInsertChildrenCountSamples: this.sceneGraphInsertChildrenCountSamples,
      sceneGraphRemoveChildCountSamples: this.sceneGraphRemoveChildCountSamples,
      sceneGraphRemoveChildIndexCountSamples: this.sceneGraphRemoveChildIndexCountSamples,
      sceneGraphRemoveChildrenCountSamples: this.sceneGraphRemoveChildrenCountSamples,
      sceneGraphRemoveChildrenIndexCountSamples: this.sceneGraphRemoveChildrenIndexCountSamples,
      sceneGraphReparentCountSamples: this.sceneGraphReparentCountSamples,
      sceneGraphReplaceChildCountSamples: this.sceneGraphReplaceChildCountSamples,
      sceneGraphReplaceChildrenCountSamples: this.sceneGraphReplaceChildrenCountSamples,
      createObjectCountSamples: this.createObjectCountSamples,
      sceneGraphObserveFieldCountSamples: this.sceneGraphObserveFieldCountSamples,
      sceneGraphObserveFieldScopedCountSamples: this.sceneGraphObserveFieldScopedCountSamples,
      sceneGraphUnobserveFieldCountSamples: this.sceneGraphUnobserveFieldCountSamples,
      sceneGraphUnobserveFieldScopedCountSamples: this.sceneGraphUnobserveFieldScopedCountSamples,
      sceneGraphCallFuncCountSamples: this.sceneGraphCallFuncCountSamples,
      asyncTaskDispatchCountSamples: this.asyncTaskDispatchCountSamples,
      asyncManagerCommandObserverCallbackCountSamples: this.asyncManagerCommandObserverCallbackCountSamples,
    };
    const resultLine = `HS_PERF_RESULT ${JSON.stringify(result)}`;
    if (__ROKU__) {
      hs_native_roku('print resultLine');
    }
    if (__WEB__) {
      if (this.webConsoleLoggers) {
        console.log = this.webConsoleLoggers.log;
        console.info = this.webConsoleLoggers.info;
        console.warn = this.webConsoleLoggers.warn;
        console.error = this.webConsoleLoggers.error;
      }
      console.error(resultLine);
    }
    this.benchmarkRunning = false;
  }

  private setTickMetricsEnabled(collectionView: CollectionViewView, enabled: boolean): void {
    (collectionView as CollectionViewView & InstrumentedCollectionViewMetrics).benchmarkMetricsEnabled = enabled;
  }

  private captureTickMetrics(collectionView: CollectionViewView): void {
    const metrics = collectionView as CollectionViewView & InstrumentedCollectionViewMetrics;
    metrics.benchmarkMetricsEnabled = false;
    this.currentTickCount = metrics.benchmarkTickCount;
    this.currentActiveTickCount = metrics.benchmarkActiveTickCount;
    this.currentIdleTickCount = metrics.benchmarkIdleTickCount;
    this.currentActiveTickDuration = metrics.benchmarkActiveTickDuration;
    this.currentIdleTickDuration = metrics.benchmarkIdleTickDuration;

    this.currentTickTotalDuration = metrics.benchmarkTickTotalDuration;
    this.currentTickMaxDuration = metrics.benchmarkTickMaxDuration;
    this.currentSlowFrame16Count = metrics.benchmarkSlowFrame16Count;
    this.currentSlowFrame33Count = metrics.benchmarkSlowFrame33Count;
  }

  private captureBenchmarkSignals(): BenchmarkSignalSnapshot {
    setBenchmarkSignalsEnabled(false);
    return snapshotBenchmarkSignals();
  }

  private appendBenchmarkSignals(signals: BenchmarkSignalSnapshot): void {
    this.viewManagerTickCountSamples.push(signals.viewManagerTickCount);
    this.viewManagerTickTotalDurationSamples.push(signals.viewManagerTickTotalDuration);
    this.viewManagerTickMaxDurationSamples.push(signals.viewManagerTickMaxDuration);
    this.viewManagerDirtyStatePassCountSamples.push(signals.viewManagerDirtyStatePassCount);
    this.viewManagerLayoutPassCountSamples.push(signals.viewManagerLayoutPassCount);
    this.viewManagerCleanupPassCountSamples.push(signals.viewManagerCleanupPassCount);
    this.focusManagerTickCountSamples.push(signals.focusManagerTickCount);
    this.focusManagerTickTotalDurationSamples.push(signals.focusManagerTickTotalDuration);
    this.focusManagerTickMaxDurationSamples.push(signals.focusManagerTickMaxDuration);
    this.viewFragmentUpdateCountSamples.push(signals.viewFragmentUpdateCount);
    this.sceneGraphNodeUpdateCountSamples.push(signals.sceneGraphNodeUpdateCount);
    this.sceneGraphDirectFieldWriteCountSamples.push(signals.sceneGraphDirectFieldWriteCount);
    this.sceneGraphDirectVisibleWriteCountSamples.push(signals.sceneGraphDirectVisibleWriteCount);
    this.sceneGraphDirectTranslationWriteCountSamples.push(signals.sceneGraphDirectTranslationWriteCount);
    this.sceneGraphDirectFieldWritesByNameSamples.push(signals.sceneGraphDirectFieldWritesByName);
    this.sceneGraphAppendChildCountSamples.push(signals.sceneGraphAppendChildCount);
    this.sceneGraphAppendChildrenCountSamples.push(signals.sceneGraphAppendChildrenCount);
    this.sceneGraphCreateChildCountSamples.push(signals.sceneGraphCreateChildCount);
    this.sceneGraphCreateChildrenCountSamples.push(signals.sceneGraphCreateChildrenCount);
    this.sceneGraphInsertChildCountSamples.push(signals.sceneGraphInsertChildCount);
    this.sceneGraphInsertChildrenCountSamples.push(signals.sceneGraphInsertChildrenCount);
    this.sceneGraphRemoveChildCountSamples.push(signals.sceneGraphRemoveChildCount);
    this.sceneGraphRemoveChildIndexCountSamples.push(signals.sceneGraphRemoveChildIndexCount);
    this.sceneGraphRemoveChildrenCountSamples.push(signals.sceneGraphRemoveChildrenCount);
    this.sceneGraphRemoveChildrenIndexCountSamples.push(signals.sceneGraphRemoveChildrenIndexCount);
    this.sceneGraphReparentCountSamples.push(signals.sceneGraphReparentCount);
    this.sceneGraphReplaceChildCountSamples.push(signals.sceneGraphReplaceChildCount);
    this.sceneGraphReplaceChildrenCountSamples.push(signals.sceneGraphReplaceChildrenCount);
    this.createObjectCountSamples.push(signals.createObjectCount);
    this.sceneGraphObserveFieldCountSamples.push(signals.sceneGraphObserveFieldCount);
    this.sceneGraphObserveFieldScopedCountSamples.push(signals.sceneGraphObserveFieldScopedCount);
    this.sceneGraphUnobserveFieldCountSamples.push(signals.sceneGraphUnobserveFieldCount);
    this.sceneGraphUnobserveFieldScopedCountSamples.push(signals.sceneGraphUnobserveFieldScopedCount);
    this.sceneGraphCallFuncCountSamples.push(signals.sceneGraphCallFuncCount);
    this.asyncTaskDispatchCountSamples.push(signals.asyncTaskDispatchCount);
    this.asyncManagerCommandObserverCallbackCountSamples.push(signals.asyncManagerCommandObserverCallbackCount);
  }

  private resetTickMetrics(): void {
    this.currentTickCount = 0;
    this.currentActiveTickCount = 0;
    this.currentIdleTickCount = 0;
    this.currentActiveTickDuration = 0;
    this.currentIdleTickDuration = 0;

    this.currentTickTotalDuration = 0;
    this.currentTickMaxDuration = 0;
    this.currentSlowFrame16Count = 0;
    this.currentSlowFrame33Count = 0;
    const collectionView = this.getCollectionView() as (CollectionViewView & InstrumentedCollectionViewMetrics) | undefined;
    if (collectionView) {
      collectionView.benchmarkTickCount = 0;
      collectionView.benchmarkActiveTickCount = 0;
      collectionView.benchmarkIdleTickCount = 0;
      collectionView.benchmarkActiveTickDuration = 0;
      collectionView.benchmarkIdleTickDuration = 0;

      collectionView.benchmarkTickTotalDuration = 0;
      collectionView.benchmarkTickMaxDuration = 0;
      collectionView.benchmarkSlowFrame16Count = 0;
      collectionView.benchmarkSlowFrame33Count = 0;
    }
  }

  private getMeasuredRunCount(): number {
    return getCollectionViewPerformanceMeasuredRuns(__ROKU__);
  }

  private appendInvalidRunDiagnostic(
    reason: InvalidRunDiagnostic['reason'],
    collectionView: CollectionViewView,
    elapsedMs: number,
  ): void {
    const targetIndices = (collectionView as unknown as { targetIndices: [number, number] }).targetIndices;
    this.invalidRunDiagnostics.push({
      measuredRun: this.completedRuns - COLLECTION_VIEW_PERFORMANCE_WARMUP_RUNS,
      reason,
      elapsedMs,
      focusedRowIndex: collectionView.focusedIndices[0],
      focusedItemIndex: collectionView.focusedIndices[1],
      targetRowIndex: targetIndices[0],
      targetItemIndex: targetIndices[1],
      animationObserved: this.animationObserved,
      scenarioEvidence: this.getRunEvidence(),
    });
  }

  private getCollectionView(): CollectionViewView | undefined {
    return this.getSubView<CollectionViewView>(COLLECTION_VIEW_ID);
  }

  protected get scenarioId(): string {
    return configuredScenarioId;
  }

  protected get startRowIndex(): number {
    return 0;
  }

  protected get startItemIndex(): number {
    return COLLECTION_VIEW_PERFORMANCE_START_INDEX;
  }

  protected get resultStartIndex(): number {
    return COLLECTION_VIEW_PERFORMANCE_START_INDEX;
  }

  protected get resultTargetIndex(): number {
    return COLLECTION_VIEW_PERFORMANCE_TARGET_INDEX;
  }

  protected makeRows(): ICollectionViewDataSourceRow<{ label: string }, PerformanceItem>[] {
    return [{
      id: 'performance-horizontal-row',
      settingsKey: configuredRowSettingsKey,
      items: createCollectionViewPerformanceItems(),
      data: { label: 'Horizontal performance row' },
    }];
  }

  protected runTimeoutMs = RUN_TIMEOUT_MS;

  protected startMeasuredScroll(collectionView: CollectionViewView): void {
    collectionView.scrollToRow(0, COLLECTION_VIEW_PERFORMANCE_TARGET_INDEX, true);
  }

  protected endMeasuredScroll(_collectionView: CollectionViewView): void {
    // Most scenarios use an API-driven animation and have no input lifecycle to finish.
  }

  protected observeMeasuredScroll(_collectionView: CollectionViewView): void {
    // Scenarios may require evidence that their measured fixture was actually exercised.
  }

  protected getRunEvidence(): Record<string, number | boolean> | undefined {
    return undefined;
  }

  /** Confirms that a temporarily settled animation has reached the scenario destination. */
  protected isCompletedRunValid(collectionView: CollectionViewView): boolean {
    return collectionView.focusedIndices[1] === this.resultTargetIndex;
  }
}
