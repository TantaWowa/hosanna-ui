// Roku/web focus performance baseline.
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import type {
  IFocusable,
  IFocusManager,
  INextFocusResolutionEvent,
} from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import {
  IHosannaView,
  ViewState,
} from '@hs-src/hosanna-ui/views/lib/view-api';

export interface FocusPerformanceScenario {
  id: string;
  publicApi: string;
  iterationsPerSample: number;
  operationsPerIteration: number;
  warmupSamples: number;
  timedSamples: number;
  samplesMs: number[];
  medianMs: number;
  p95Ms: number;
  medianMicrosecondsPerIteration: number;
  medianMicrosecondsPerOperation: number;
  checksum: number;
  expectedChecksum: number;
}

export interface FocusPerformanceCapability {
  available: boolean;
  publicApi: string;
}

export interface FocusPerformanceBaselineEnvelope {
  schemaVersion: 1;
  suite: 'focus-performance-baseline-v1';
  runStatus: 'complete';
  measurementBoundary: 'synchronous-dispatch';
  treeProfile: 'wide-deep-ordinary-views-v2';
  capabilities: {
    directionalFocusMap: FocusPerformanceCapability;
    nearestFocusEntry: FocusPerformanceCapability;
  };
  scenarios: FocusPerformanceScenario[];
}

export interface FocusPerformanceBaselineContext {
  focusManager: IFocusManager;
  sameTarget: BaseView<ViewState>;
  siblingTarget: BaseView<ViewState>;
  crossBranchTarget: BaseView<ViewState>;
  containmentBranch: BaseView<ViewState>;
  containmentSuccessTarget: BaseView<ViewState>;
  containmentFailureTarget: BaseView<ViewState>;
  directionalSource: BaseView<ViewState>;
  directionalExpectedTarget: BaseView<ViewState>;
  nearestGroup: BaseView<ViewState>;
  nearestOrigin: BaseView<ViewState>;
  nearestExpectedTarget: BaseView<ViewState>;
}

export const FOCUS_PERFORMANCE_BASELINE_PREFIX = 'HFPB/1:';

export const FOCUS_PERFORMANCE_SCENARIO_IDS = [
  'same-target-set-focus',
  'sibling-set-focus',
  'cross-branch-set-focus',
  'contains-child-success',
  'contains-child-failure',
  'ancestor-chain-membership-success',
  'ancestor-chain-membership-failure',
  'directional-focus-map-resolution',
  'nearest-focus-entry-resolution',
] as const;

type Workload = () => number;

const WARMUP_SAMPLES = 2;
const TIMED_SAMPLES = 7;

export function runFocusPerformanceBaseline(
  context: FocusPerformanceBaselineContext
): FocusPerformanceBaselineEnvelope {
  let focusResolutionAvailable = true;
  if (__ROKU__) {
    focusResolutionAvailable = false;
  }
  return {
    schemaVersion: 1,
    suite: 'focus-performance-baseline-v1',
    runStatus: 'complete',
    measurementBoundary: 'synchronous-dispatch',
    treeProfile: 'wide-deep-ordinary-views-v2',
    capabilities: {
      directionalFocusMap: {
        available: focusResolutionAvailable,
        publicApi: 'IFocusable.findNextFocusable',
      },
      nearestFocusEntry: {
        available: focusResolutionAvailable,
        publicApi: 'BaseView.resolveFocusEntryTarget',
      },
    },
    scenarios: [
      benchmarkSameTarget(context),
      benchmarkSiblingTransition(context),
      benchmarkCrossBranchTransition(context),
      benchmarkContainsSuccess(context),
      benchmarkContainsFailure(context),
      benchmarkAncestorChainSuccess(context),
      benchmarkAncestorChainFailure(context),
      benchmarkDirectionalFocusMap(context),
      benchmarkNearestFocusEntry(context),
    ],
  };
}

export function serializeFocusPerformanceBaseline(
  report: FocusPerformanceBaselineEnvelope
): string {
  return `${FOCUS_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify(report)}`;
}

function benchmarkSameTarget(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(50);
  context.focusManager.setFocus(context.sameTarget, true);
  return measureScenario(
    'same-target-set-focus',
    'IFocusManager.setFocus',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (context.focusManager.setFocus(context.sameTarget, true).success) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkSiblingTransition(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(50);
  return measureScenario(
    'sibling-set-focus',
    'IFocusManager.setFocus',
    iterations,
    2,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (context.focusManager.setFocus(context.sameTarget).success) {
          checksum++;
        }
        if (context.focusManager.setFocus(context.siblingTarget).success) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkCrossBranchTransition(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(50);
  return measureScenario(
    'cross-branch-set-focus',
    'IFocusManager.setFocus',
    iterations,
    2,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (context.focusManager.setFocus(context.sameTarget).success) {
          checksum++;
        }
        if (
          context.focusManager
            .setFocus(context.crossBranchTarget)
            .success
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkContainsSuccess(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkRecursiveContainmentIterations(10_000);
  return measureScenario(
    'contains-child-success',
    'IHosannaView.containsChild',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (
          context.containmentBranch.containsChild(
            context.containmentSuccessTarget
          )
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkContainsFailure(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkRecursiveContainmentIterations(10_000);
  return measureScenario(
    'contains-child-failure',
    'IHosannaView.containsChild',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (
          !context.containmentBranch.containsChild(
            context.containmentFailureTarget
          )
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkAncestorChainSuccess(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(10_000);
  return measureScenario(
    'ancestor-chain-membership-success',
    'FocusManager ancestor-chain containment',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (
          containsByAncestorChain(
            context.containmentBranch,
            context.containmentSuccessTarget
          )
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkAncestorChainFailure(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(10_000);
  return measureScenario(
    'ancestor-chain-membership-failure',
    'FocusManager ancestor-chain containment',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        if (
          !containsByAncestorChain(
            context.containmentBranch,
            context.containmentFailureTarget
          )
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function containsByAncestorChain(
  possibleAncestor: BaseView<ViewState>,
  focusTarget: BaseView<ViewState>
): boolean {
  return isInParentChain(possibleAncestor, focusTarget.parent) ||
    isInParentChain(possibleAncestor, focusTarget.viewOwner);
}

function isInParentChain(
  possibleAncestor: BaseView<ViewState>,
  current: IHosannaView<ViewState> | undefined
): boolean {
  while (current) {
    if (
      possibleAncestor.id === current.id &&
      possibleAncestor._hid === current._hid
    ) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

function benchmarkDirectionalFocusMap(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(1_000);
  const event: INextFocusResolutionEvent = {
    view: context.directionalSource,
    direction: Direction.Right,
    originView: context.directionalSource,
    previousView: context.directionalSource,
  };
  return measureScenario(
    'directional-focus-map-resolution',
    'IFocusable.findNextFocusable',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        const result = context.directionalSource.findNextFocusable(event);
        if (
          isFocusable(result) &&
          result.id === context.directionalExpectedTarget.id
        ) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function benchmarkNearestFocusEntry(
  context: FocusPerformanceBaselineContext
): FocusPerformanceScenario {
  const iterations = benchmarkIterations(250);
  const event: INextFocusResolutionEvent = {
    view: context.nearestGroup,
    direction: Direction.Up,
    originView: context.nearestOrigin,
    previousView: context.nearestOrigin,
  };
  return measureScenario(
    'nearest-focus-entry-resolution',
    'BaseView.resolveFocusEntryTarget',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        const result = context.nearestGroup.resolveFocusEntryTarget(event);
        if (result?.id === context.nearestExpectedTarget.id) {
          checksum++;
        }
      }
      return checksum;
    }
  );
}

function isFocusable(
  value: IFocusable | string | undefined
): value is IFocusable {
  return value !== undefined && typeof value !== 'string';
}

function measureScenario(
  id: string,
  publicApi: string,
  iterationsPerSample: number,
  operationsPerIteration: number,
  workload: Workload
): FocusPerformanceScenario {
  for (let index = 0; index < WARMUP_SAMPLES; index++) {
    workload();
  }

  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const samplesMs: number[] = [];
  let checksum = 0;
  for (let index = 0; index < TIMED_SAMPLES; index++) {
    timer.Mark();
    const startedAt = benchmarkStartTime();
    checksum += workload();
    samplesMs.push(benchmarkElapsedMilliseconds(timer, startedAt));
  }

  const sorted = samplesMs.slice().sort((left, right) => left - right);
  const medianMs = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  let expectedChecksum = iterationsPerSample * operationsPerIteration * TIMED_SAMPLES;
  if (__ROKU__) {
    if (
      id === 'directional-focus-map-resolution' ||
      id === 'nearest-focus-entry-resolution'
    ) {
      expectedChecksum = 0;
    }
  }
  return {
    id,
    publicApi,
    iterationsPerSample,
    operationsPerIteration,
    warmupSamples: WARMUP_SAMPLES,
    timedSamples: TIMED_SAMPLES,
    samplesMs,
    medianMs,
    p95Ms,
    medianMicrosecondsPerIteration:
      (medianMs * 1000) / iterationsPerSample,
    medianMicrosecondsPerOperation:
      (medianMs * 1000) /
      (iterationsPerSample * operationsPerIteration),
    checksum,
    expectedChecksum,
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

function benchmarkIterations(webIterations: number): number {
  if (__ROKU__) {
    return Math.max(1, Math.floor(webIterations / 5));
  }
  return webIterations;
}

function benchmarkRecursiveContainmentIterations(
  webIterations: number
): number {
  if (__ROKU__) {
    return Math.max(1, Math.floor(webIterations / 100));
  }
  return webIterations;
}
