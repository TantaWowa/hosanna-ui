// Roku/web paired A/B benchmark for the shared deepEqual hot path.
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { deepEqual } from '@hs-src/hosanna-ui/views/lib/utils';

export type CoreDeepEqualFixtureId =
  | 'same-reference'
  | 'flat-equal-32-keys'
  | 'nested-equal-arrays-objects'
  | 'late-leaf-difference'
  | 'distinct-equal-arrays'
  | 'distinct-array-element-difference'
  | 'distinct-array-length-difference';

export type CoreDeepEqualImplementation =
  | 'legacy-deep-equal-v1'
  | 'production-deep-equal-candidate';

export interface CoreDeepEqualPerformanceScenario {
  id: string;
  fixture: CoreDeepEqualFixtureId;
  implementation: CoreDeepEqualImplementation;
  implementationSource: string;
  expectedResult: boolean;
  iterationsPerSample: number;
  operationsPerIteration: 1;
  operationCountPerSample: number;
  warmupSamples: number;
  timedSamples: number;
  samplesMs: number[];
  sampleChecksums: number[];
  medianMs: number;
  p95Ms: number;
  medianMicrosecondsPerComparison: number;
  checksum: number;
  expectedChecksum: number;
}

export interface CoreDeepEqualPerformanceABEnvelope {
  schemaVersion: 1;
  suite: 'core-deep-equal-performance-ab-v1';
  runStatus: 'complete';
  measurementBoundary: 'synchronous-call-return';
  comparisonDesign: 'paired-alternating-ab-ba';
  fixtureVersion: 'core-deep-equal-fixtures-v2';
  platform: string;
  timer: 'performance.now' | 'roTimespan.TotalMilliseconds';
  notes: string[];
  scenarios: CoreDeepEqualPerformanceScenario[];
}

interface CoreDeepEqualFixture {
  id: CoreDeepEqualFixtureId;
  left: JsonData;
  right: JsonData;
  expectedResult: boolean;
  webIterations: number;
}

interface CoreDeepEqualFixturePair {
  left: JsonData;
  right: JsonData;
}

interface TimedSample {
  elapsedMs: number;
  checksum: number;
}

interface ScenarioSamples {
  samplesMs: number[];
  sampleChecksums: number[];
}

type DeepEqualComparator = (
  left: JsonData,
  right: JsonData
) => boolean;

export const CORE_DEEP_EQUAL_PERFORMANCE_AB_LOG_PREFIX =
  'CORE_DEEP_EQUAL_PERFORMANCE_AB_V1:';

export const CORE_DEEP_EQUAL_PERFORMANCE_AB_SCENARIO_IDS = [
  'same-reference--legacy-deep-equal-v1',
  'same-reference--production-deep-equal-candidate',
  'flat-equal-32-keys--legacy-deep-equal-v1',
  'flat-equal-32-keys--production-deep-equal-candidate',
  'nested-equal-arrays-objects--legacy-deep-equal-v1',
  'nested-equal-arrays-objects--production-deep-equal-candidate',
  'late-leaf-difference--legacy-deep-equal-v1',
  'late-leaf-difference--production-deep-equal-candidate',
  'distinct-equal-arrays--legacy-deep-equal-v1',
  'distinct-equal-arrays--production-deep-equal-candidate',
  'distinct-array-element-difference--legacy-deep-equal-v1',
  'distinct-array-element-difference--production-deep-equal-candidate',
  'distinct-array-length-difference--legacy-deep-equal-v1',
  'distinct-array-length-difference--production-deep-equal-candidate',
] as const;

const LEGACY_IMPLEMENTATION: CoreDeepEqualImplementation =
  'legacy-deep-equal-v1';
const CANDIDATE_IMPLEMENTATION: CoreDeepEqualImplementation =
  'production-deep-equal-candidate';
const LEGACY_SOURCE =
  'embedded faithful copy of pre-optimization views/lib/utils.ts';
const CANDIDATE_SOURCE =
  '@hs-src/hosanna-ui/views/lib/utils.deepEqual';
const WARMUP_SAMPLES = 2;
const TIMED_SAMPLES = 7;

export function runCoreDeepEqualPerformanceAB():
  CoreDeepEqualPerformanceABEnvelope {
  const scenarios: CoreDeepEqualPerformanceScenario[] = [];
  const fixtures = createFixtures();
  for (let index = 0; index < fixtures.length; index++) {
    const pair = measureFixturePair(fixtures[index]);
    scenarios.push(pair[0]);
    scenarios.push(pair[1]);
  }

  return {
    schemaVersion: 1,
    suite: 'core-deep-equal-performance-ab-v1',
    runStatus: 'complete',
    measurementBoundary: 'synchronous-call-return',
    comparisonDesign: 'paired-alternating-ab-ba',
    fixtureVersion: 'core-deep-equal-fixtures-v2',
    platform: AppUtils.getPlatform(),
    timer: benchmarkTimerName(),
    notes: [
      'Both implementations execute in the same application binary against the same retained fixture objects.',
      'Timed sample order alternates legacy/candidate then candidate/legacy to reduce ordering and thermal bias.',
      'Fixture construction and semantic validation are outside every timed sample.',
      'Each sample checksum must exactly equal its iteration count; the aggregate checksum covers all seven timed samples.',
      'The production candidate is imported from the framework source used by this build. The legacy comparator is an embedded faithful copy of the pre-optimization implementation.',
      'The main nested fixture retains shared array sentinels so its measurements remain comparable with the original baseline.',
      'Three additional fixtures use distinct array containers to prove equal elements, a changed element, and a changed length on Roku as well as web.',
      'The late-leaf difference is the final nested field and differs by key set, so both platforms reach the same deterministic false result without platform-specific primitive equality.',
      'Roku uses one hundredth of the web iteration count, with a minimum of twenty comparisons, to remain below the SceneGraph UI-thread watchdog.',
      'No timing threshold is asserted. Nearest-rank p95 is the maximum of seven timed samples.',
    ],
    scenarios,
  };
}

function createFixtures(): CoreDeepEqualFixture[] {
  const flatEqual = createFlatRecordPair();
  const nestedEqual = createNestedRecordPair(false);
  const lateLeafDifference = createNestedRecordPair(true);
  const distinctEqualArrays = createDistinctArrayPair('equal');
  const distinctArrayElementDifference =
    createDistinctArrayPair('element-difference');
  const distinctArrayLengthDifference =
    createDistinctArrayPair('length-difference');

  return [
    {
      id: 'same-reference',
      left: nestedEqual.left,
      right: nestedEqual.left,
      expectedResult: true,
      webIterations: 100_000,
    },
    {
      id: 'flat-equal-32-keys',
      left: flatEqual.left,
      right: flatEqual.right,
      expectedResult: true,
      webIterations: 1_000,
    },
    {
      id: 'nested-equal-arrays-objects',
      left: nestedEqual.left,
      right: nestedEqual.right,
      expectedResult: true,
      webIterations: 10_000,
    },
    {
      id: 'late-leaf-difference',
      left: lateLeafDifference.left,
      right: lateLeafDifference.right,
      expectedResult: false,
      webIterations: 10_000,
    },
    {
      id: 'distinct-equal-arrays',
      left: distinctEqualArrays.left,
      right: distinctEqualArrays.right,
      expectedResult: true,
      webIterations: 10_000,
    },
    {
      id: 'distinct-array-element-difference',
      left: distinctArrayElementDifference.left,
      right: distinctArrayElementDifference.right,
      expectedResult: false,
      webIterations: 10_000,
    },
    {
      id: 'distinct-array-length-difference',
      left: distinctArrayLengthDifference.left,
      right: distinctArrayLengthDifference.right,
      expectedResult: false,
      webIterations: 10_000,
    },
  ];
}

function createDistinctArrayPair(
  kind: 'equal' | 'element-difference' | 'length-difference'
): CoreDeepEqualFixturePair {
  const sharedFirst: JsonData = {};
  const sharedSecond: JsonData = {};
  const leftItems: JsonData[] = [
    sharedFirst,
    sharedSecond,
    { stable: sharedFirst },
  ];
  const rightItems: JsonData[] = [
    sharedFirst,
    sharedSecond,
    kind === 'element-difference'
      ? { changed: sharedFirst }
      : { stable: sharedFirst },
  ];
  if (kind === 'length-difference') {
    rightItems.pop();
  }
  return {
    left: { items: leftItems },
    right: { items: rightItems },
  };
}

function createFlatRecordPair(): CoreDeepEqualFixturePair {
  const left: JsonData = {};
  const right: JsonData = {};
  for (let index = 0; index < 32; index++) {
    const sharedLeaf: JsonData = {};
    left[`field${index}`] = sharedLeaf;
    right[`field${index}`] = sharedLeaf;
  }
  return { left, right };
}

function createNestedRecordPair(
  hasLateLeafDifference: boolean
): CoreDeepEqualFixturePair {
  const sharedName: JsonData = {};
  const sharedRevision: JsonData = {};
  const sharedSections: JsonData[] = [];

  for (let index = 0; index < 4; index++) {
    const sharedId: JsonData = {};
    const sharedEnabled: JsonData = {};
    const sharedRank: JsonData = {};
    const sharedValues: JsonData[] = [];
    for (let valueIndex = 0; valueIndex < 4; valueIndex++) {
      sharedValues.push({});
    }

    const sharedFlags: JsonData[] = [];
    for (let flagIndex = 0; flagIndex < 2; flagIndex++) {
      sharedFlags.push({
        name: {},
        active: {},
      });
    }

    sharedSections.push({
      id: sharedId,
      enabled: sharedEnabled,
      values: sharedValues,
      metadata: {
        rank: sharedRank,
        flags: sharedFlags,
      },
    });
  }

  const sharedTags: JsonData[] = [{}, {}, {}, {}];
  const sharedCounters: JsonData[] = [{}, {}, {}, {}];
  const sharedHeader: JsonData = {};
  const sharedMarker: JsonData = {};
  const sharedTerminal: JsonData = {};
  const leftTerminal = hasLateLeafDifference
    ? { difference: {} }
    : sharedTerminal;
  const rightTerminal = hasLateLeafDifference
    ? {}
    : sharedTerminal;

  return {
    left: {
      name: sharedName,
      revision: sharedRevision,
      sections: sharedSections,
      branch: {
        header: sharedHeader,
        tags: sharedTags,
        detail: {
          marker: sharedMarker,
          counters: sharedCounters,
          terminal: leftTerminal,
        },
      },
    },
    right: {
      name: sharedName,
      revision: sharedRevision,
      sections: sharedSections,
      branch: {
        header: sharedHeader,
        tags: sharedTags,
        detail: {
          marker: sharedMarker,
          counters: sharedCounters,
          terminal: rightTerminal,
        },
      },
    },
  };
}

function measureFixturePair(
  fixture: CoreDeepEqualFixture
): [
  CoreDeepEqualPerformanceScenario,
  CoreDeepEqualPerformanceScenario,
] {
  assertFixtureSemantics(fixture);

  const iterations = benchmarkIterations(fixture.webIterations);
  for (let index = 0; index < WARMUP_SAMPLES; index++) {
    assertSampleChecksum(
      fixture.id,
      LEGACY_IMPLEMENTATION,
      runWorkload(legacyDeepEqual, fixture, iterations),
      iterations
    );
    assertSampleChecksum(
      fixture.id,
      CANDIDATE_IMPLEMENTATION,
      runWorkload(deepEqual, fixture, iterations),
      iterations
    );
  }

  const legacy: ScenarioSamples = {
    samplesMs: [],
    sampleChecksums: [],
  };
  const candidate: ScenarioSamples = {
    samplesMs: [],
    sampleChecksums: [],
  };
  const timer = CreateObject<ISGROTimespan>('roTimespan');

  for (let sampleIndex = 0; sampleIndex < TIMED_SAMPLES; sampleIndex++) {
    if (sampleIndex % 2 === 0) {
      appendTimedSample(
        legacy,
        timeWorkload(
          timer,
          legacyDeepEqual,
          fixture,
          iterations
        ),
        fixture,
        LEGACY_IMPLEMENTATION,
        iterations
      );
      appendTimedSample(
        candidate,
        timeWorkload(timer, deepEqual, fixture, iterations),
        fixture,
        CANDIDATE_IMPLEMENTATION,
        iterations
      );
    } else {
      appendTimedSample(
        candidate,
        timeWorkload(timer, deepEqual, fixture, iterations),
        fixture,
        CANDIDATE_IMPLEMENTATION,
        iterations
      );
      appendTimedSample(
        legacy,
        timeWorkload(
          timer,
          legacyDeepEqual,
          fixture,
          iterations
        ),
        fixture,
        LEGACY_IMPLEMENTATION,
        iterations
      );
    }
  }

  return [
    createScenario(
      fixture,
      LEGACY_IMPLEMENTATION,
      LEGACY_SOURCE,
      iterations,
      legacy
    ),
    createScenario(
      fixture,
      CANDIDATE_IMPLEMENTATION,
      CANDIDATE_SOURCE,
      iterations,
      candidate
    ),
  ];
}

function assertFixtureSemantics(fixture: CoreDeepEqualFixture): void {
  const legacyResult = legacyDeepEqual(fixture.left, fixture.right);
  const candidateResult = deepEqual(fixture.left, fixture.right);
  if (
    legacyResult !== fixture.expectedResult ||
    candidateResult !== fixture.expectedResult
  ) {
    throw new Error(
      `${fixture.id} semantic mismatch: expected ` +
      `${fixture.expectedResult}, legacy=${legacyResult}, ` +
      `candidate=${candidateResult}`
    );
  }
}

function timeWorkload(
  timer: ISGROTimespan,
  comparator: DeepEqualComparator,
  fixture: CoreDeepEqualFixture,
  iterations: number
): TimedSample {
  timer.Mark();
  const startedAt = benchmarkStartTime();
  const checksum = runWorkload(comparator, fixture, iterations);
  const elapsedMs = benchmarkElapsedMilliseconds(timer, startedAt);
  return { elapsedMs, checksum };
}

function runWorkload(
  comparator: DeepEqualComparator,
  fixture: CoreDeepEqualFixture,
  iterations: number
): number {
  let checksum = 0;
  for (let index = 0; index < iterations; index++) {
    if (
      comparator(fixture.left, fixture.right) ===
      fixture.expectedResult
    ) {
      checksum++;
    }
  }
  return checksum;
}

function appendTimedSample(
  target: ScenarioSamples,
  sample: TimedSample,
  fixture: CoreDeepEqualFixture,
  implementation: CoreDeepEqualImplementation,
  expectedChecksum: number
): void {
  assertSampleChecksum(
    fixture.id,
    implementation,
    sample.checksum,
    expectedChecksum
  );
  target.samplesMs.push(sample.elapsedMs);
  target.sampleChecksums.push(sample.checksum);
}

function assertSampleChecksum(
  fixture: CoreDeepEqualFixtureId,
  implementation: CoreDeepEqualImplementation,
  actual: number,
  expected: number
): void {
  if (actual !== expected) {
    throw new Error(
      `${fixture} ${implementation} checksum mismatch: ` +
      `expected ${expected}, got ${actual}`
    );
  }
}

function createScenario(
  fixture: CoreDeepEqualFixture,
  implementation: CoreDeepEqualImplementation,
  implementationSource: string,
  iterations: number,
  samples: ScenarioSamples
): CoreDeepEqualPerformanceScenario {
  const sorted = samples.samplesMs
    .slice()
    .sort((left, right) => left - right);
  const medianMs = percentile(sorted, 50);
  const checksum = sum(samples.sampleChecksums);
  return {
    id: `${fixture.id}--${implementation}`,
    fixture: fixture.id,
    implementation,
    implementationSource,
    expectedResult: fixture.expectedResult,
    iterationsPerSample: iterations,
    operationsPerIteration: 1,
    operationCountPerSample: iterations,
    warmupSamples: WARMUP_SAMPLES,
    timedSamples: TIMED_SAMPLES,
    samplesMs: samples.samplesMs,
    sampleChecksums: samples.sampleChecksums,
    medianMs,
    p95Ms: percentile(sorted, 95),
    medianMicrosecondsPerComparison:
      (medianMs * 1000) / iterations,
    checksum,
    expectedChecksum: iterations * TIMED_SAMPLES,
  };
}

function sum(values: number[]): number {
  let result = 0;
  for (let index = 0; index < values.length; index++) {
    result += values[index];
  }
  return result;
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

function benchmarkTimerName():
  CoreDeepEqualPerformanceABEnvelope['timer'] {
  hs_native_roku('return "roTimespan.TotalMilliseconds"');
  // hs:exclude-from-platform roku
  return 'performance.now';
}

function benchmarkIterations(webIterations: number): number {
  if (__ROKU__) {
    return Math.max(20, Math.floor(webIterations / 100));
  }
  return webIterations;
}

// Faithful copy of the pre-optimization arraysEqual helper. It deliberately
// calls the embedded legacy comparator rather than the production candidate.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function legacyArraysEqual(arr1: any[], arr2: any[]): boolean {
  if (!arr2 || arr1.length !== arr2.length) return false;
  for (let index = 0; index < arr1.length; index++) {
    if (!legacyDeepEqual(arr1[index], arr2[index])) return false;
  }
  return true;
}

// Faithful copy of the pre-optimization deepEqual implementation. Keep this
// isolated in the measurement rig so production behavior always comes from
// the imported framework implementation above.
function legacyDeepEqual(
  obj1: JsonData,
  obj2: JsonData,
  depth = 0,
  maxDepth = 10
): boolean {
  if (depth > maxDepth) {
    console.warn(`Deep equal exceeded max depth (${maxDepth})`);
    return true;
  }

  hs_native_roku(`
    if m.__hs_roUtils = invalid
      m.__hs_roUtils = hs_createRoUtils()
    end if
    if m.__hs_roUtils.IsSameObject(obj1, obj2)
      return true
    end if
    `);
  // hs:exclude-from-platform roku
  if (obj1 === obj2) return true;

  if (
    typeof obj1 !== 'object' ||
    obj1 == null ||
    typeof obj2 !== 'object' ||
    obj2 == null
  ) {
    return false;
  }

  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);
  if (keys1.length !== keys2.length) return false;

  for (const key of keys1) {
    if (!keys2.includes(key)) {
      return false;
    }

    const aIsArray: boolean = Array.isArray(obj1[key]);
    const bIsArray: boolean = Array.isArray(obj2[key]);
    if (aIsArray || bIsArray) {
      if (
        !aIsArray ||
        !bIsArray ||
        !legacyArraysEqual(obj1[key], obj2[key])
      ) {
        return false;
      }
    }

    if (
      !legacyDeepEqual(
        obj1[key],
        obj2[key],
        depth + 1,
        maxDepth
      )
    ) {
      return false;
    }
  }
  return true;
}
