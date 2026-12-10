// Roku/web SceneGraph performance baseline.
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import {
  IROSGNodeEvent,
  ISGNGroup,
  ISGNLabel,
  ISGNNode,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface SGPerformanceScenario {
  id: string;
  iterationsPerSample: number;
  operationsPerIteration: number;
  operationUnit:
    | 'field-write'
    | 'field-read'
    | 'observer-operation'
    | 'node-lifecycle-operation';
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

export interface SGPerformanceBaselineEnvelope {
  schemaVersion: 1;
  suite: 'scenegraph-baseline-v1';
  runStatus: 'complete';
  measurementScope: 'synchronous-api-time';
  measurementBoundary: 'workload-return';
  platform: string;
  timer: 'performance.now' | 'roTimespan.TotalMilliseconds';
  attachmentProfile: {
    retainedNodes: 'explicitly-attached-to-retained-group';
    lifecycleNodes:
      'platform-create-then-explicit-attach-and-detach';
    retainedGroup: 'platform-default-parent';
  };
  notes: string[];
  scenarios: SGPerformanceScenario[];
}

export const SG_PERFORMANCE_BASELINE_PREFIX = 'SGPB/1:';

export const SG_PERFORMANCE_SCENARIO_IDS = [
  'dynamic-changed-unobserved',
  'dynamic-same-unobserved',
  'dynamic-changed-observed',
  'builtin-changed-assignment',
  'builtin-same-assignment',
  'builtin-sequential-four',
  'builtin-sequential-four-commit-barrier',
  'builtin-set-fields-four',
  'builtin-update-four',
  'label-translation-changed',
  'label-color-changed',
  'label-text-changed',
  'label-text-same',
  'label-sequential-four',
  'label-set-fields-four',
  'tuple-copy-on-read',
  'container-copy-on-read',
  'observer-register-unregister',
  'node-create-attach-detach',
] as const;

type Workload = () => number;

const WARMUP_SAMPLES = 2;
const TIMED_SAMPLES = 7;
let activeBenchmarkNodes: ISGNNode[] = [];
let benchmarkHost: ISGNGroup | undefined;

export function runSceneGraphPerformanceBaseline():
  SGPerformanceBaselineEnvelope {
  activeBenchmarkNodes = [];
  benchmarkHost = createBenchmarkHost();
  const report: SGPerformanceBaselineEnvelope = {
    schemaVersion: 1,
    suite: 'scenegraph-baseline-v1',
    runStatus: 'complete',
    measurementScope: 'synchronous-api-time',
    measurementBoundary: 'workload-return',
    platform: AppUtils.getPlatform(),
    timer: benchmarkTimerName(),
    attachmentProfile: {
      retainedNodes: 'explicitly-attached-to-retained-group',
      lifecycleNodes:
        'platform-create-then-explicit-attach-and-detach',
      retainedGroup: 'platform-default-parent',
    },
    notes: [
      'No timing threshold is asserted.',
      'Samples end when the synchronous workload returns; they do not include browser paint, GPU presentation, or a complete frame.',
      'The Group commit-barrier lane reads LocalBoundingRect after each four-field burst so deferred web visual work is included rather than shifted outside the timed boundary.',
      'CreateObject parent behavior remains platform-defined. Every retained scenario node is then explicitly attached to one retained Group, while lifecycle nodes are explicitly attached to and detached from a retained parent inside the timed workload.',
      'With seven timed samples, nearest-rank p95 is the maximum sample and is only a distribution descriptor.',
      'Copy-read lanes perform an untimed mutation-isolation preflight before measurement.',
    ],
    scenarios: [
      benchmarkDynamicChangedUnobserved(),
      benchmarkDynamicSameUnobserved(),
      benchmarkDynamicChangedObserved(),
      benchmarkBuiltinChangedAssignment(),
      benchmarkBuiltinSameAssignment(),
      benchmarkBuiltinSequentialFour(),
      benchmarkBuiltinSequentialFourCommitBarrier(),
      benchmarkBuiltinSetFieldsFour(),
      benchmarkBuiltinUpdateFour(),
      benchmarkLabelTranslationChanged(),
      benchmarkLabelColorChanged(),
      benchmarkLabelTextChanged(),
      benchmarkLabelTextSame(),
      benchmarkLabelSequentialFour(),
      benchmarkLabelSetFieldsFour(),
      benchmarkTupleCopyOnRead(),
      benchmarkContainerCopyOnRead(),
      benchmarkObserverRegisterUnregister(),
      benchmarkNodeCreateAttachDetach(),
    ],
  };
  detachBenchmarkNodes();
  benchmarkHost = undefined;
  return report;
}

export function serializeSceneGraphPerformanceBaseline(
  report: SGPerformanceBaselineEnvelope
): string {
  return `${SG_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify(report)}`;
}

function benchmarkDynamicChangedUnobserved(): SGPerformanceScenario {
  const node = createBenchmarkNode<ISGNNode>('Node');
  node.addField('value', 'integer', false);
  const iterations = benchmarkIterations(100_000);
  return measureScenario(
    'dynamic-changed-unobserved',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        node.setField('value', index % 2);
      }
      return node.getField<number>('value');
    },
    1
  );
}

function benchmarkDynamicSameUnobserved(): SGPerformanceScenario {
  const node = createBenchmarkNode<ISGNNode>('Node');
  node.addField('value', 'integer', false);
  node.setField('value', 1);
  const iterations = benchmarkIterations(100_000);
  return measureScenario(
    'dynamic-same-unobserved',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        node.setField('value', 1);
      }
      return node.getField<number>('value');
    },
    1
  );
}

function benchmarkDynamicChangedObserved(): SGPerformanceScenario {
  const node = createBenchmarkNode<ISGNNode>('Node');
  node.addField('value', 'integer', false);
  node.setField('value', 1);
  const observerState = { callbackCount: 0 };
  node.observeFieldScoped('value', (_event: IROSGNodeEvent<number>) => {
    observerState.callbackCount++;
  });
  const iterations = benchmarkIterations(50_000);
  const result = measureScenario(
    'dynamic-changed-observed',
    iterations,
    1,
    () => {
      const countBefore = observerState.callbackCount;
      for (let index = 0; index < iterations; index++) {
        node.setField('value', index % 2);
      }
      return observerState.callbackCount - countBefore;
    },
    iterations
  );
  node.unobserveFieldScoped('value');
  return result;
}

function benchmarkBuiltinChangedAssignment(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(2_000);
  return measureScenario(
    'builtin-changed-assignment',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        group.opacity = index % 2 === 0 ? 0.5 : 1;
      }
      return Math.round(group.opacity * 10);
    },
    10
  );
}

function benchmarkBuiltinSameAssignment(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  group.opacity = 0.5;
  const iterations = benchmarkIterations(2_000);
  return measureScenario(
    'builtin-same-assignment',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        group.opacity = 0.5;
      }
      return Math.round(group.opacity * 10);
    },
    5
  );
}

function benchmarkBuiltinSequentialFour(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(1_000);
  return measureScenario(
    'builtin-sequential-four',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        group.opacity = alternate ? 0.5 : 1;
        group.visible = alternate;
        group.translation = alternate ? [1, 2] : [3, 4];
        group.scale = alternate ? [1, 1] : [0.9, 0.9];
      }
      return finalGroupChecksum(group);
    },
    15
  );
}

function benchmarkBuiltinSequentialFourCommitBarrier():
  SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(1_000);
  return measureScenario(
    'builtin-sequential-four-commit-barrier',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        group.opacity = alternate ? 0.5 : 1;
        group.visible = alternate;
        group.translation = alternate ? [1, 2] : [3, 4];
        group.scale = alternate ? [1, 1] : [0.9, 0.9];
        // This is the Roku/web measurement barrier established by the
        // Roku field-lifecycle oracle. Web must flush pending visual state
        // without delaying field values or observers.
        group.localBoundingRect();
      }
      return finalGroupChecksum(group);
    },
    15
  );
}

function benchmarkBuiltinSetFieldsFour(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(1_000);
  return measureScenario(
    'builtin-set-fields-four',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        group.setFields({
          opacity: alternate ? 0.5 : 1,
          visible: alternate,
          translation: alternate ? [1, 2] : [3, 4],
          scale: alternate ? [1, 1] : [0.9, 0.9],
        });
      }
      return finalGroupChecksum(group);
    },
    15
  );
}

function benchmarkBuiltinUpdateFour(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(1_000);
  return measureScenario(
    'builtin-update-four',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        group.update({
          opacity: alternate ? 0.5 : 1,
          visible: alternate,
          translation: alternate ? [1, 2] : [3, 4],
          scale: alternate ? [1, 1] : [0.9, 0.9],
        });
      }
      return finalGroupChecksum(group);
    },
    15
  );
}

function benchmarkLabelTranslationChanged(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  const iterations = benchmarkIterations(500);
  return measureScenario(
    'label-translation-changed',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        label.translation = index % 2 === 0 ? [10, 10] : [20, 20];
      }
      const translation = label.translation;
      return translation[0] === 20 && translation[1] === 20 ? 1 : 0;
    },
    1
  );
}

function benchmarkLabelColorChanged(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  const iterations = benchmarkIterations(500);
  return measureScenario(
    'label-color-changed',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        label.color = index % 2 === 0 ? '#ffffffff' : '#00ff00ff';
      }
      return label.color ? 2 : 0;
    },
    2
  );
}

function benchmarkLabelTextChanged(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  const iterations = benchmarkIterations(300);
  return measureScenario(
    'label-text-changed',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        label.text = index % 2 === 0 ?
          'SceneGraph label baseline A' :
          'SceneGraph label baseline B';
      }
      return label.text === 'SceneGraph label baseline B' ? 2 : 0;
    },
    2
  );
}

function benchmarkLabelTextSame(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  label.text = 'SceneGraph label baseline';
  const iterations = benchmarkIterations(300);
  return measureScenario(
    'label-text-same',
    iterations,
    1,
    () => {
      for (let index = 0; index < iterations; index++) {
        label.text = 'SceneGraph label baseline';
      }
      return label.text === 'SceneGraph label baseline' ? 1 : 0;
    },
    1
  );
}

function benchmarkLabelSequentialFour(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  const iterations = benchmarkIterations(200);
  return measureScenario(
    'label-sequential-four',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        label.translation = alternate ? [10, 10] : [20, 20];
        label.opacity = alternate ? 0.5 : 1;
        label.color = alternate ? '#ffffffff' : '#00ff00ff';
        label.text = alternate ?
          'SceneGraph label baseline A' :
          'SceneGraph label baseline B';
      }
      return finalLabelChecksum(label);
    },
    15
  );
}

function benchmarkLabelSetFieldsFour(): SGPerformanceScenario {
  const label = createBenchmarkLabel();
  const iterations = benchmarkIterations(200);
  return measureScenario(
    'label-set-fields-four',
    iterations,
    4,
    () => {
      for (let index = 0; index < iterations; index++) {
        const alternate = index % 2 === 0;
        label.setFields({
          translation: alternate ? [10, 10] : [20, 20],
          opacity: alternate ? 0.5 : 1,
          color: alternate ? '#ffffffff' : '#00ff00ff',
          text: alternate ?
            'SceneGraph label baseline A' :
            'SceneGraph label baseline B',
        });
      }
      return finalLabelChecksum(label);
    },
    15
  );
}

function benchmarkTupleCopyOnRead(): SGPerformanceScenario {
  const group = createBenchmarkNode<ISGNGroup>('Group');
  group.translation = [12, 34];
  const mutableRead = group.translation;
  mutableRead[0] = 99;
  const isolatedRead = group.translation;
  if (isolatedRead[0] !== 12 || isolatedRead[1] !== 34) {
    throw new Error('Tuple copy-on-read preflight failed');
  }
  const iterations = benchmarkIterations(100_000);
  return measureScenario(
    'tuple-copy-on-read',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        checksum += group.translation[0];
      }
      return checksum;
    },
    iterations * 12,
    'field-read'
  );
}

function benchmarkContainerCopyOnRead(): SGPerformanceScenario {
  const node = createBenchmarkNode<ISGNNode>('Node');
  node.addField('payload', 'assocarray', false);
  node.setField('payload', {
    nested: { value: 7 },
    values: [1, 2, 3, 4, 5, 6, 7, 8],
  });
  const mutableRead = node.getField<{
    nested: { value: number };
    values: number[];
  }>('payload');
  mutableRead.nested.value = 99;
  mutableRead.values[0] = 99;
  const isolatedRead = node.getField<{
    nested: { value: number };
    values: number[];
  }>('payload');
  if (
    isolatedRead.nested.value !== 7 ||
    isolatedRead.values[0] !== 1
  ) {
    throw new Error('Container copy-on-read preflight failed');
  }
  const iterations = benchmarkIterations(25_000);
  return measureScenario(
    'container-copy-on-read',
    iterations,
    1,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        const value = node.getField<{
          nested: { value: number };
          values: number[];
        }>('payload');
        checksum += value.nested.value + value.values[0];
      }
      return checksum;
    },
    iterations * 8,
    'field-read'
  );
}

function benchmarkObserverRegisterUnregister(): SGPerformanceScenario {
  const node = createBenchmarkNode<ISGNNode>('Node');
  node.addField('value', 'integer', false);
  const callback = (_event: IROSGNodeEvent<number>) => undefined;
  const iterations = benchmarkIterations(20_000);
  return measureScenario(
    'observer-register-unregister',
    iterations,
    2,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        checksum += node.observeFieldScoped('value', callback) ? 1 : 0;
        node.unobserveFieldScoped('value');
      }
      return checksum;
    },
    iterations,
    'observer-operation'
  );
}

function benchmarkNodeCreateAttachDetach(): SGPerformanceScenario {
  const parent = createBenchmarkNode<ISGNGroup>('Group');
  const iterations = benchmarkIterations(1_000);
  return measureScenario(
    'node-create-attach-detach',
    iterations,
    3,
    () => {
      let checksum = 0;
      for (let index = 0; index < iterations; index++) {
        const node = CreateObject<ISGNNode>('roSGNode', 'Node');
        parent.appendChild(node);
        const attachedParent = node.getParent();
        if (attachedParent?.isSameNode(parent)) {
          checksum++;
        }
        parent.removeChild(node);
        if (!node.getParent()) {
          checksum++;
        }
      }
      return checksum;
    },
    iterations * 2,
    'node-lifecycle-operation'
  );
}

function measureScenario(
  id: string,
  iterationsPerSample: number,
  operationsPerIteration: number,
  workload: Workload,
  expectedChecksumPerSample: number,
  operationUnit: SGPerformanceScenario['operationUnit'] = 'field-write'
): SGPerformanceScenario {
  for (let index = 0; index < WARMUP_SAMPLES; index++) {
    assertExpectedChecksum(
      id,
      'warmup',
      workload(),
      expectedChecksumPerSample
    );
  }

  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const samplesMs: number[] = [];
  let checksum = 0;
  for (let index = 0; index < TIMED_SAMPLES; index++) {
    timer.Mark();
    const startedAt = benchmarkStartTime();
    const sampleChecksum = workload();
    samplesMs.push(benchmarkElapsedMilliseconds(timer, startedAt));
    assertExpectedChecksum(
      id,
      `timed sample ${index + 1}`,
      sampleChecksum,
      expectedChecksumPerSample
    );
    checksum += sampleChecksum;
  }

  const sorted = samplesMs.slice().sort((left, right) => left - right);
  const medianMs = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  const operationCountPerSample =
    iterationsPerSample * operationsPerIteration;
  return {
    id,
    iterationsPerSample,
    operationsPerIteration,
    operationUnit,
    warmupSamples: WARMUP_SAMPLES,
    timedSamples: TIMED_SAMPLES,
    samplesMs,
    medianMs,
    p95Ms,
    medianMicrosecondsPerIteration:
      (medianMs * 1000) / iterationsPerSample,
    medianMicrosecondsPerOperation:
      (medianMs * 1000) / operationCountPerSample,
    checksum,
    expectedChecksum: expectedChecksumPerSample * TIMED_SAMPLES,
  };
}

function assertExpectedChecksum(
  id: string,
  sample: string,
  actual: number,
  expected: number
): void {
  if (actual !== expected) {
    throw new Error(
      `${id} ${sample} checksum mismatch: expected ${expected}, ` +
      `got ${actual}`
    );
  }
}

function finalGroupChecksum(group: ISGNGroup): number {
  const translation = group.translation;
  const scale = group.scale;
  return (group.opacity === 1 ? 1 : 0) +
    (!group.visible ? 2 : 0) +
    (translation[0] === 3 && translation[1] === 4 ? 4 : 0) +
    (scale[0] === 0.9 && scale[1] === 0.9 ? 8 : 0);
}

function finalLabelChecksum(label: ISGNLabel): number {
  const translation = label.translation;
  return (
    translation[0] === 20 && translation[1] === 20 ? 1 : 0
  ) +
    (label.opacity === 1 ? 2 : 0) +
    (label.color ? 4 : 0) +
    (label.text === 'SceneGraph label baseline B' ? 8 : 0);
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

function createBenchmarkHost(): ISGNGroup {
  const host = CreateObject<ISGNGroup>('roSGNode', 'Group');
  activeBenchmarkNodes.push(host);
  return host;
}

function createBenchmarkNode<T extends ISGNNode>(nodeType: string): T {
  const node = CreateObject<T>('roSGNode', nodeType);
  if (!benchmarkHost) {
    throw new Error('SceneGraph benchmark host is unavailable');
  }
  benchmarkHost.appendChild(node);
  activeBenchmarkNodes.push(node);
  return node;
}

function createBenchmarkLabel(): ISGNLabel {
  const label = createBenchmarkNode<ISGNLabel>('Label');
  label.width = 640;
  label.height = 72;
  label.wrap = false;
  label.text = 'SceneGraph label baseline';
  return label;
}

function detachBenchmarkNodes(): void {
  for (let index = activeBenchmarkNodes.length - 1; index >= 0; index--) {
    detachNode(activeBenchmarkNodes[index]);
  }
  activeBenchmarkNodes = [];
}

function detachNode(node: ISGNNode): void {
  const parent = node.getParent();
  if (parent) {
    parent.removeChild(node);
  }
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
  SGPerformanceBaselineEnvelope['timer'] {
  hs_native_roku('return "roTimespan.TotalMilliseconds"');
  // hs:exclude-from-platform roku
  return 'performance.now';
}

function benchmarkIterations(webIterations: number): number {
  if (__ROKU__) {
    return Math.max(1, Math.floor(webIterations / 10));
  }
  return webIterations;
}
