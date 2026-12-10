// Timing harness for the ViewModel comparison rig. The same scenarios run
// against either screen variant through IViewModelRigScreen.
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ViewModelRigPlayerState } from './ViewModelRigPlayerState';
import {
  VIEW_MODEL_RIG_VISIBLE_RESULTS,
  getViewModelRigFilterIds,
} from './viewmodel-rig-data';
import { IViewModelRigScreen } from './viewmodel-rig-views';

export const VIEW_MODEL_PERFORMANCE_PREFIX = 'VIEWMODEL_PERFORMANCE_V1:';

const WARMUP_SAMPLES = 2;
const TIMED_SAMPLES = 7;
const QUERIES = ['ho', 'hom', 'home', 'st', 'sto', 'se'];

const SCENARIO_IDS = [
  'read-fields',
  'read-fields-hoisted',
  'write-highlight',
  'apply-query',
  'render-highlight',
  'render-query',
  'render-filter',
  'render-player-position',
];

export interface ViewModelPerformanceScenario {
  id: string;
  iterationsPerSample: number;
  timedSamples: number;
  samplesMs: number[];
  medianMs: number;
  p95Ms: number;
  medianMicrosecondsPerIteration: number;
  rendersPerIteration: number;
  checksum: number;
}

export interface ViewModelPerformanceVariantReport {
  variant: string;
  renderCount: number;
  observableUpdateCount: number;
  scenarios: ViewModelPerformanceScenario[];
}

export interface ViewModelPerformanceContext {
  screen: IViewModelRigScreen;
  screenView: BaseView<ViewState>;
  viewManager: ViewManager;
  playerState: ViewModelRigPlayerState;
}

type Workload = (iterations: number) => number;

interface WorkloadCounter {
  value: number;
}

export function getViewModelPerformanceScenarioIds(): string[] {
  return SCENARIO_IDS;
}

export function getViewModelPerformancePlatform(): string {
  if (__ROKU__) {
    return 'roku';
  }
  return 'web';
}

function scaleIterations(webIterations: number): number {
  if (__ROKU__) {
    return Math.max(1, Math.floor(webIterations / 5));
  }
  return webIterations;
}

export function runViewModelPerformanceScenario(
  context: ViewModelPerformanceContext,
  id: string
): ViewModelPerformanceScenario {
  const screen = context.screen;
  const screenView = context.screenView;
  const viewManager = context.viewManager;
  const playerState = context.playerState;
  const filters = getViewModelRigFilterIds();
  const counter: WorkloadCounter = { value: 0 };

  if (id === 'read-fields') {
    return measureScenario(context, id, scaleIterations(2000), (iterations) => {
      let sum = 0;
      for (let index = 0; index < iterations; index++) {
        sum += screen.rigReadFields();
      }
      return sum;
    });
  }

  if (id === 'read-fields-hoisted') {
    return measureScenario(context, id, scaleIterations(2000), (iterations) => {
      let sum = 0;
      for (let index = 0; index < iterations; index++) {
        sum += screen.rigReadFieldsHoisted();
      }
      return sum;
    });
  }

  if (id === 'write-highlight') {
    // Field writes only: no state pass runs inside the timed region.
    return measureScenario(context, id, scaleIterations(500), (iterations) => {
      for (let index = 0; index < iterations; index++) {
        counter.value++;
        screen.rigMoveHighlight(counter.value % VIEW_MODEL_RIG_VISIBLE_RESULTS);
      }
      return iterations;
    });
  }

  if (id === 'apply-query') {
    // The screen's own state pass: getViews() plus child reconciliation.
    return measureScenario(context, id, scaleIterations(20), (iterations) => {
      for (let index = 0; index < iterations; index++) {
        counter.value++;
        screen.rigChangeQuery(QUERIES[counter.value % QUERIES.length]);
        screenView.applyStateChanges();
      }
      return iterations;
    });
  }

  if (id === 'render-highlight') {
    // Full ViewManager tick: the screen, every changed child, and layout.
    return measureScenario(context, id, scaleIterations(20), (iterations) => {
      for (let index = 0; index < iterations; index++) {
        counter.value++;
        screen.rigMoveHighlight(counter.value % VIEW_MODEL_RIG_VISIBLE_RESULTS);
        viewManager._tick();
      }
      return iterations;
    });
  }

  if (id === 'render-query') {
    return measureScenario(context, id, scaleIterations(20), (iterations) => {
      for (let index = 0; index < iterations; index++) {
        counter.value++;
        screen.rigChangeQuery(QUERIES[counter.value % QUERIES.length]);
        viewManager._tick();
      }
      return iterations;
    });
  }

  if (id === 'render-filter') {
    return measureScenario(context, id, scaleIterations(20), (iterations) => {
      for (let index = 0; index < iterations; index++) {
        counter.value++;
        screen.rigSelectFilter(filters[counter.value % filters.length]);
        viewManager._tick();
      }
      return iterations;
    });
  }

  // render-player-position: a shared observable changes. The regular screen
  // observes it directly; the ViewModel observes it and updates its own
  // fields, which the screen then observes.
  return measureScenario(context, 'render-player-position', scaleIterations(20), (iterations) => {
    for (let index = 0; index < iterations; index++) {
      counter.value++;
      playerState.position = counter.value % 600;
      viewManager._tick();
    }
    return iterations;
  });
}

function measureScenario(
  context: ViewModelPerformanceContext,
  id: string,
  iterationsPerSample: number,
  workload: Workload
): ViewModelPerformanceScenario {
  for (let index = 0; index < WARMUP_SAMPLES; index++) {
    workload(iterationsPerSample);
    context.viewManager._tick();
  }

  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const samplesMs: number[] = [];
  let checksum = 0;
  const rendersBefore = context.screen.renderCount;
  for (let index = 0; index < TIMED_SAMPLES; index++) {
    timer.Mark();
    const startedAt = benchmarkStartTime();
    checksum += workload(iterationsPerSample);
    samplesMs.push(benchmarkElapsedMilliseconds(timer, startedAt));
    // Settle anything the sample left queued, outside the timed region.
    context.viewManager._tick();
  }
  const renders = context.screen.renderCount - rendersBefore;

  const sorted = samplesMs.slice().sort((left, right) => left - right);
  const medianMs = percentile(sorted, 50);
  return {
    id,
    iterationsPerSample,
    timedSamples: TIMED_SAMPLES,
    samplesMs,
    medianMs,
    p95Ms: percentile(sorted, 95),
    medianMicrosecondsPerIteration: (medianMs * 1000) / iterationsPerSample,
    rendersPerIteration: renders / (iterationsPerSample * TIMED_SAMPLES),
    checksum,
  };
}

function percentile(sorted: number[], value: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((value / 100) * sorted.length) - 1
  );
  return sorted[Math.max(0, index)];
}

function benchmarkStartTime(): number {
  hs_native_roku('return 0');
  // hs:exclude-from-platform roku
  return performance.now();
}

function benchmarkElapsedMilliseconds(
  timer: ISGROTimespan,
  startedAt: number
): number {
  hs_native_roku('return timer.TotalMilliseconds()');
  // hs:exclude-from-platform roku
  return performance.now() - startedAt;
}

function roundTo(value: number, places: number): number {
  const factor = Math.pow(10, places);
  return Math.round(value * factor) / factor;
}

function findScenario(
  report: ViewModelPerformanceVariantReport,
  id: string
): ViewModelPerformanceScenario | undefined {
  for (const scenario of report.scenarios) {
    if (scenario.id === id) {
      return scenario;
    }
  }
  return undefined;
}

/** One line per scenario: regular vs ViewModel, microseconds per iteration. */
export function summarizeViewModelPerformance(
  reports: ViewModelPerformanceVariantReport[]
): string {
  if (reports.length < 2) {
    return 'Run did not produce both variants.';
  }
  const lines: string[] = [
    `Platform: ${getViewModelPerformancePlatform()} · median microseconds per iteration (regular / ViewModel)`,
  ];
  for (const id of SCENARIO_IDS) {
    const regular = findScenario(reports[0], id);
    const model = findScenario(reports[1], id);
    if (!regular || !model) {
      continue;
    }
    const regularUs = regular.medianMicrosecondsPerIteration;
    const modelUs = model.medianMicrosecondsPerIteration;
    let change = 0;
    if (regularUs > 0) {
      change = ((modelUs - regularUs) / regularUs) * 100;
    }
    lines.push(
      `${id}: ${roundTo(regularUs, 1)} / ${roundTo(modelUs, 1)} (${roundTo(change, 0)}%)`
      + ` · renders per iteration ${roundTo(regular.rendersPerIteration, 2)} / ${roundTo(model.rendersPerIteration, 2)}`
    );
  }
  return lines.join('\n');
}
