// Roku/web view-fragment performance baseline.
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import {
  ISGNGroup,
  ISGNLabel,
  ISGNRectangle,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { FragmentViewView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { mapChildrenById } from '@hs-src/hosanna-ui/views/lib/utils';

export interface FragmentPerformanceScenario {
  id: string;
  variant: 'provider-lifecycle' | 'static-constraints' | 'mixed-constraints';
  fragmentCount: number;
  iterationsPerSample: number;
  operationsPerIteration: number;
  operationUnit:
    | 'fragment-lifecycle'
    | 'fragment-update'
    | 'fragment-status-transition';
  operationCountPerSample: number;
  warmupSamples: number;
  timedSamples: number;
  samplesMs: number[];
  medianMs: number;
  p95Ms: number;
  medianMicrosecondsPerUnit: number;
  checksum: number;
  expectedChecksum: number;
}

export interface FragmentPerformanceBaselineEnvelope {
  schemaVersion: 1;
  suite: 'fragment-baseline-v1';
  runStatus: 'complete';
  measurementScope: 'synchronous-api-time';
  measurementBoundary: 'workload-return';
  platform: string;
  timer: 'performance.now' | 'roTimespan.TotalMilliseconds';
  notes: string[];
  scenarios: FragmentPerformanceScenario[];
}

export interface FragmentPerformanceBaselineContext {
  provider: IViewFragmentProvider;
  lifecycleHost: ISGNGroup;
  lifecycleStyleKeys: Record<string, string>;
  staticViews: FragmentViewView[];
  mixedViews: FragmentViewView[];
  unchangedContent: Record<string, unknown>;
  changedContentA: Record<string, unknown>;
  changedContentB: Record<string, unknown>;
}

export const FRAGMENT_PERFORMANCE_BASELINE_PREFIX = 'HFRB/1:';

export const FRAGMENT_PERFORMANCE_COUNTS = [1, 12, 48] as const;

export const FRAGMENT_PERFORMANCE_SCENARIO_IDS = [
  'provider-cold-lifecycle-1',
  'provider-warm-lifecycle-1',
  'provider-cold-lifecycle-12',
  'provider-warm-lifecycle-12',
  'provider-cold-lifecycle-48',
  'provider-warm-lifecycle-48',
  'static-update-unchanged-1',
  'static-update-unchanged-12',
  'static-update-unchanged-48',
  'static-update-changed-1',
  'static-update-changed-12',
  'static-update-changed-48',
  'mixed-update-unchanged-1',
  'mixed-update-unchanged-12',
  'mixed-update-unchanged-48',
  'mixed-update-changed-1',
  'mixed-update-changed-12',
  'mixed-update-changed-48',
  'mixed-status-ping-pong-1',
  'mixed-status-ping-pong-12',
  'mixed-status-ping-pong-48',
] as const;

type Workload = () => number;
type SampleValidator = (workloadChecksum: number) => number;
type SamplePreparer = () => void;

interface ValidatedWorkload {
  prepareSample: SamplePreparer;
  workload: Workload;
  validator: SampleValidator;
  expectedChecksumPerSample: number;
}

const WARMUP_SAMPLES = 1;
let TIMED_SAMPLES = 3;
if (__ROKU__) {
  TIMED_SAMPLES = 2;
}

export function runFragmentPerformanceBaseline(
  context: FragmentPerformanceBaselineContext
): FragmentPerformanceBaselineEnvelope {
  assertViewCount(context.staticViews, 'static');
  assertViewCount(context.mixedViews, 'mixed');
  primeMountedViewLabels(
    context.staticViews,
    context.unchangedContent
  );
  primeMountedViewLabels(
    context.mixedViews,
    context.unchangedContent
  );

  const scenarios: FragmentPerformanceScenario[] = [];
  for (const count of FRAGMENT_PERFORMANCE_COUNTS) {
    const styleKey = context.lifecycleStyleKeys[String(count)];
    if (!styleKey) {
      throw new Error(`Missing lifecycle style key for ${count} fragments`);
    }
    scenarios.push(measureColdLifecycle(context, styleKey, count));
    scenarios.push(measureWarmLifecycle(context, styleKey, count));
  }

  appendUpdateScenarios(
    scenarios,
    context.staticViews,
    'static-constraints',
    'static',
    'unchanged',
    context
  );
  appendUpdateScenarios(
    scenarios,
    context.staticViews,
    'static-constraints',
    'static',
    'changed',
    context
  );
  appendUpdateScenarios(
    scenarios,
    context.mixedViews,
    'mixed-constraints',
    'mixed',
    'unchanged',
    context
  );
  appendUpdateScenarios(
    scenarios,
    context.mixedViews,
    'mixed-constraints',
    'mixed',
    'changed',
    context
  );

  for (const count of FRAGMENT_PERFORMANCE_COUNTS) {
    const iterations = repetitionsFor(count);
    prepareStatusLane(
      context.mixedViews,
      count,
      context.unchangedContent
    );
    const scenario = measureScenario(
      `mixed-status-ping-pong-${count}`,
      'mixed-constraints',
      count,
      iterations,
      count * 2,
      'fragment-status-transition',
      createStatusWorkload(context.mixedViews, count, iterations),
      () => validateStatusSemantics(
        context.mixedViews,
        count,
        context.unchangedContent,
        ViewStatus.Normal
      ).checksum,
      count * 63,
      WARMUP_SAMPLES,
      TIMED_SAMPLES,
      () => seedStatusOutputSentinels(context.mixedViews, count)
    );
    scenarios.push(scenario);
  }

  return {
    schemaVersion: 1,
    suite: 'fragment-baseline-v1',
    runStatus: 'complete',
    measurementScope: 'synchronous-api-time',
    measurementBoundary: 'workload-return',
    platform: AppUtils.getPlatform(),
    timer: benchmarkTimerName(),
    notes: [
      'No timing threshold is asserted.',
      'Samples include synchronous JavaScript/BrightScript and SceneGraph field work, but not a browser paint, GPU presentation, or complete frame.',
      'One fragment-lifecycle unit covers public acquire, attach, status apply, data bind, mark, release, and synchronize work for one fragment; it does not include BaseView or FragmentView controller construction.',
      'Cold lifecycle scenarios intentionally contain one first-use sample for a run-unique style key. Warm lifecycle scenarios reuse the fragments created by that cold sample.',
      'Static and mixed update scenarios call the public FragmentView.updateData API on already-mounted standalone FragmentViews.',
      'Mixed status scenarios alternate the public FragmentView.updateViewStatus API between focused and normal.',
      'Every mounted-view warmup and timed sample starts from verified output sentinels outside the timing boundary, then ends with an exact output checksum validation. Update lanes verify title and subtitle mappings; status lanes also verify focus styling and the computed badge constraint.',
      'The harness establishes truthy Label sentinels with Roku/web SG field assignment before mounted-view timing, and as part of each provider lifecycle operation, so Web setField falsey-current behavior cannot suppress the data-map writes being measured.',
      'The Roku run uses two timed samples per non-cold scenario to stay below the platform single-callback execution watchdog; web uses three.',
      'With this small timed sample count, nearest-rank p95 is the maximum sample and is only a distribution descriptor.',
    ],
    scenarios,
  };
}

export function serializeFragmentPerformanceBaseline(
  report: FragmentPerformanceBaselineEnvelope
): string {
  return `${FRAGMENT_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify(report)}`;
}

function assertViewCount(
  views: FragmentViewView[],
  variant: string
): void {
  const expected = FRAGMENT_PERFORMANCE_COUNTS[
    FRAGMENT_PERFORMANCE_COUNTS.length - 1
  ];
  if (views.length < expected) {
    throw new Error(
      `Expected ${expected} mounted ${variant} FragmentViews, got ${views.length}`
    );
  }
}

function appendUpdateScenarios(
  scenarios: FragmentPerformanceScenario[],
  views: FragmentViewView[],
  variant: 'static-constraints' | 'mixed-constraints',
  idPrefix: 'static' | 'mixed',
  updateKind: 'changed' | 'unchanged',
  context: FragmentPerformanceBaselineContext
): void {
  for (const count of FRAGMENT_PERFORMANCE_COUNTS) {
    const iterations = repetitionsFor(count);
    const validatedWorkload = createUpdateWorkload(
      views,
      count,
      iterations,
      updateKind,
      context
    );
    const scenario = measureScenario(
      `${idPrefix}-update-${updateKind}-${count}`,
      variant,
      count,
      iterations,
      count,
      'fragment-update',
      validatedWorkload.workload,
      validatedWorkload.validator,
      validatedWorkload.expectedChecksumPerSample,
      WARMUP_SAMPLES,
      TIMED_SAMPLES,
      validatedWorkload.prepareSample
    );
    scenarios.push(scenario);
  }
}

function createUpdateWorkload(
  views: FragmentViewView[],
  count: number,
  iterations: number,
  updateKind: 'changed' | 'unchanged',
  context: FragmentPerformanceBaselineContext
): ValidatedWorkload {
  const updateState = {
    useFirstChangedValue: false,
    expectedContent: context.unchangedContent,
  };
  return {
    prepareSample: () => seedMountedViewLabels(views, count),
    workload: () => {
      for (let iteration = 0; iteration < iterations; iteration++) {
        let content = context.unchangedContent;
        if (updateKind === 'changed') {
          updateState.useFirstChangedValue =
            !updateState.useFirstChangedValue;
          content = updateState.useFirstChangedValue
            ? context.changedContentA
            : context.changedContentB;
        }
        updateState.expectedContent = content;
        for (let index = 0; index < count; index++) {
          views[index].updateData(content);
        }
      }
      return 0;
    },
    validator: () =>
      validateMappedContent(
        views,
        count,
        updateState.expectedContent
      ),
    expectedChecksumPerSample: count * 3,
  };
}

function createStatusWorkload(
  views: FragmentViewView[],
  count: number,
  iterations: number
): Workload {
  return () => {
    for (let iteration = 0; iteration < iterations; iteration++) {
      for (let index = 0; index < count; index++) {
        views[index].updateViewStatus(ViewStatus.Focused);
      }
      for (let index = 0; index < count; index++) {
        views[index].updateViewStatus(ViewStatus.Normal);
      }
    }
    return 0;
  };
}

function measureColdLifecycle(
  context: FragmentPerformanceBaselineContext,
  styleKey: string,
  count: number
): FragmentPerformanceScenario {
  return measureScenario(
    `provider-cold-lifecycle-${count}`,
    'provider-lifecycle',
    count,
    1,
    count,
    'fragment-lifecycle',
    createLifecycleWorkload(context, styleKey, count),
    value => value,
    count * 3,
    0,
    1
  );
}

function measureWarmLifecycle(
  context: FragmentPerformanceBaselineContext,
  styleKey: string,
  count: number
): FragmentPerformanceScenario {
  const iterations = repetitionsFor(count);
  return measureScenario(
    `provider-warm-lifecycle-${count}`,
    'provider-lifecycle',
    count,
    iterations,
    count,
    'fragment-lifecycle',
    createRepeatedLifecycleWorkload(context, styleKey, count, iterations),
    value => value,
    count * iterations * 3,
    WARMUP_SAMPLES,
    TIMED_SAMPLES
  );
}

function createRepeatedLifecycleWorkload(
  context: FragmentPerformanceBaselineContext,
  styleKey: string,
  count: number,
  iterations: number
): Workload {
  const lifecycle = createLifecycleWorkload(context, styleKey, count);
  return () => {
    let checksum = 0;
    for (let iteration = 0; iteration < iterations; iteration++) {
      checksum += lifecycle();
    }
    return checksum;
  };
}

function createLifecycleWorkload(
  context: FragmentPerformanceBaselineContext,
  styleKey: string,
  count: number
): Workload {
  return () => {
    const fragments: IViewFragment[] = [];
    let checksum = 0;
    try {
      for (let index = 0; index < count; index++) {
        const fragment = context.provider.getViewFragmentByStyleKey(styleKey);
        if (!fragment) {
          throw new Error(`Could not acquire fragment for ${styleKey}`);
        }
        fragments.push(fragment);
        context.provider.appendChild(context.lifecycleHost, fragment.view);
        context.provider.applyViewStatus(fragment, ViewStatus.Normal);
        primeFragmentLabels(fragment);
        applyDataMap(fragment, context.changedContentA);
        const title = fragment.viewsById['title'] as ISGNLabel | undefined;
        const subtitle =
          fragment.viewsById['subtitle'] as ISGNLabel | undefined;
        const expectedTitle = String(context.changedContentA['title']);
        const expectedSubtitle =
          String(context.changedContentA['subtitle']);
        checksum += title?.text === expectedTitle ? 1 : 0;
        checksum += subtitle?.text === expectedSubtitle ? 2 : 0;
      }
    } catch (error) {
      releaseLifecycleFragments(context, fragments);
      throw error;
    }
    releaseLifecycleFragments(context, fragments);
    return checksum;
  };
}

function releaseLifecycleFragments(
  context: FragmentPerformanceBaselineContext,
  fragments: IViewFragment[]
): void {
  for (const fragment of fragments) {
    context.provider.markFragmentForRemoval(fragment);
    context.provider.releaseFragment(fragment);
  }
  context.provider.synchronizeRemovedViews();
}

function primeMountedViewLabels(
  views: FragmentViewView[],
  content: Record<string, unknown>
): void {
  seedMountedViewLabels(views, views.length);
  for (let index = 0; index < views.length; index++) {
    views[index].updateData(content);
  }
  validateMappedContent(views, views.length, content);
}

function seedMountedViewLabels(
  views: FragmentViewView[],
  count: number
): void {
  for (let index = 0; index < count; index++) {
    const renderer = views[index].renderer;
    if (!renderer) {
      throw new Error(
        `Cannot prime unmounted FragmentView at index ${index}`
      );
    }
    const nodes = mapChildrenById(renderer);
    const title = nodes['title'] as ISGNLabel | undefined;
    const subtitle = nodes['subtitle'] as ISGNLabel | undefined;
    if (!title || !subtitle) {
      throw new Error(
        `Cannot find mapped Labels in FragmentView at index ${index}`
      );
    }
    title.text = 'title-seed';
    subtitle.text = 'subtitle-seed';
    if (
      title.text !== 'title-seed' ||
      subtitle.text !== 'subtitle-seed'
    ) {
      throw new Error(
        `Could not establish mapped-content sentinels in FragmentView at ` +
        `index ${index}`
      );
    }
  }
}

function seedStatusOutputSentinels(
  views: FragmentViewView[],
  count: number
): void {
  seedMountedViewLabels(views, count);
  for (let index = 0; index < count; index++) {
    const renderer = views[index].renderer;
    const nodes = renderer ? mapChildrenById(renderer) : undefined;
    const background = nodes?.['background'] as ISGNRectangle | undefined;
    const title = nodes?.['title'] as ISGNLabel | undefined;
    const subtitle = nodes?.['subtitle'] as ISGNLabel | undefined;
    const badge = nodes?.['badge'] as ISGNRectangle | undefined;
    if (!background || !title || !subtitle || !badge) {
      throw new Error(
        `Cannot find status sentinel nodes in FragmentView at index ${index}`
      );
    }

    background.opacity = 0.25;
    title.color = '#010203ff';
    badge.color = '#040506ff';
    badge.translation = [-4096, badge.translation[1]];

    const hasExpectedSentinels =
      title.text === 'title-seed' &&
      subtitle.text === 'subtitle-seed' &&
      sameNumber(background.opacity, 0.25) &&
      sameColor(title.color, '#010203ff') &&
      sameColor(badge.color, '#040506ff') &&
      sameNumber(badge.translation[0], -4096);
    if (!hasExpectedSentinels) {
      throw new Error(
        `Could not establish status sentinels in FragmentView at index ${index}`
      );
    }
  }
}

function primeFragmentLabels(fragment: IViewFragment): void {
  const title = fragment.viewsById['title'] as ISGNLabel | undefined;
  const subtitle =
    fragment.viewsById['subtitle'] as ISGNLabel | undefined;
  if (!title || !subtitle) {
    throw new Error(
      `Cannot find mapped Labels in lifecycle fragment ${fragment.styleKey}`
    );
  }
  title.text = 'title-seed';
  subtitle.text = 'subtitle-seed';
}

function validateMappedContent(
  views: FragmentViewView[],
  count: number,
  content: Record<string, unknown>
): number {
  const expectedTitle = String(content['title']);
  const expectedSubtitle = String(content['subtitle']);
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    const renderer = views[index].renderer;
    const nodes = renderer ? mapChildrenById(renderer) : undefined;
    const title = nodes?.['title'] as ISGNLabel | undefined;
    const subtitle = nodes?.['subtitle'] as ISGNLabel | undefined;
    checksum += title?.text === expectedTitle ? 1 : 0;
    checksum += subtitle?.text === expectedSubtitle ? 2 : 0;
  }
  const expectedChecksum = count * 3;
  if (checksum !== expectedChecksum) {
    throw new Error(
      `FragmentView mapped-content checksum mismatch: expected ` +
      `${expectedChecksum}, got ${checksum}`
    );
  }
  return checksum;
}

function prepareStatusLane(
  views: FragmentViewView[],
  count: number,
  content: Record<string, unknown>
): void {
  seedMountedViewLabels(views, count);
  for (let index = 0; index < count; index++) {
    views[index].updateData(content);
    views[index].updateViewStatus(ViewStatus.Normal);
  }
  const normal = validateStatusSemantics(
    views,
    count,
    content,
    ViewStatus.Normal
  );

  for (let index = 0; index < count; index++) {
    views[index].updateViewStatus(ViewStatus.Focused);
  }
  const focused = validateStatusSemantics(
    views,
    count,
    content,
    ViewStatus.Focused
  );
  for (let index = 0; index < count; index++) {
    if (!sameNumber(
      focused.badgeXs[index],
      normal.badgeXs[index] + 8
    )) {
      throw new Error(
        `Focused badge constraint did not move by eight pixels at ` +
        `index ${index}`
      );
    }
    views[index].updateViewStatus(ViewStatus.Normal);
  }
  validateStatusSemantics(
    views,
    count,
    content,
    ViewStatus.Normal
  );
}

function validateStatusSemantics(
  views: FragmentViewView[],
  count: number,
  content: Record<string, unknown>,
  status: ViewStatus
): { checksum: number; badgeXs: number[] } {
  let checksum = validateMappedContent(views, count, content);
  const badgeXs: number[] = [];
  const colorMismatches: string[] = [];
  const focused = status === ViewStatus.Focused;
  const expectedOpacity = focused ? 1 : 0.72;
  const expectedTitleColor = focused ? '#f5c84bff' : '#ffffffff';
  const expectedBadgeColor = focused ? '#6be675ff' : '#6ea8ffff';
  const expectedGap = focused ? 18 : 10;

  for (let index = 0; index < count; index++) {
    const renderer = views[index].renderer;
    const nodes = renderer ? mapChildrenById(renderer) : undefined;
    const background = nodes?.['background'] as ISGNRectangle | undefined;
    const title = nodes?.['title'] as ISGNLabel | undefined;
    const badge = nodes?.['badge'] as ISGNRectangle | undefined;
    if (!background || !title || !badge) {
      throw new Error(
        `Cannot find status nodes in FragmentView at index ${index}`
      );
    }

    const expectedBadgeX =
      title.translation[0] + title.width + expectedGap - badge.width;
    const actualBadgeX = badge.translation[0];
    badgeXs.push(actualBadgeX);
    checksum += sameNumber(background.opacity, expectedOpacity) ? 4 : 0;
    const titleColorMatches = sameColor(title.color, expectedTitleColor);
    const badgeColorMatches = sameColor(badge.color, expectedBadgeColor);
    checksum += titleColorMatches ? 8 : 0;
    checksum += badgeColorMatches ? 16 : 0;
    checksum += sameNumber(actualBadgeX, expectedBadgeX) ? 32 : 0;
    if (!titleColorMatches || !badgeColorMatches) {
      colorMismatches.push(
        `index=${index},title=${String(title.color)},` +
        `expectedTitle=${expectedTitleColor},badge=${String(badge.color)},` +
        `expectedBadge=${expectedBadgeColor}`
      );
    }
  }

  const expectedChecksum = count * 63;
  if (checksum !== expectedChecksum) {
    throw new Error(
      `FragmentView ${focused ? 'focused' : 'normal'} status checksum ` +
      `mismatch: expected ${expectedChecksum}, got ${checksum}; ` +
      colorMismatches.join(';')
    );
  }
  return { checksum, badgeXs };
}

function sameNumber(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.001;
}

function sameColor(value: unknown, expectedHex: string): boolean {
  if (typeof value === 'number') {
    const unsignedValue = value < 0 ? value + 4_294_967_296 : value;
    const expectedValue = parseInt(expectedHex.slice(1), 16) || -1;
    const unsignedExpectedValue = expectedValue < 0
      ? expectedValue + 4_294_967_296
      : expectedValue;
    return unsignedValue === unsignedExpectedValue;
  }
  return String(value).toLowerCase() === expectedHex;
}

function repetitionsFor(fragmentCount: number): number {
  if (__ROKU__) {
    return 1;
  }
  if (fragmentCount === 1) {
    return 12;
  }
  if (fragmentCount === 12) {
    return 2;
  }
  return 1;
}

function measureScenario(
  id: string,
  variant: FragmentPerformanceScenario['variant'],
  fragmentCount: number,
  iterationsPerSample: number,
  operationsPerIteration: number,
  operationUnit: FragmentPerformanceScenario['operationUnit'],
  workload: Workload,
  validateSample: SampleValidator,
  expectedChecksumPerSample: number,
  warmupSamples: number,
  timedSamples: number,
  prepareSample?: SamplePreparer
): FragmentPerformanceScenario {
  for (let index = 0; index < warmupSamples; index++) {
    if (prepareSample) {
      prepareSample();
    }
    const workloadChecksum = workload();
    assertExpectedChecksum(
      id,
      'warmup',
      validateSample(workloadChecksum),
      expectedChecksumPerSample
    );
  }

  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const samplesMs: number[] = [];
  let checksum = 0;
  for (let index = 0; index < timedSamples; index++) {
    if (prepareSample) {
      prepareSample();
    }
    timer.Mark();
    const startedAt = benchmarkStartTime();
    const workloadChecksum = workload();
    samplesMs.push(benchmarkElapsedMilliseconds(timer, startedAt));
    const sampleChecksum = validateSample(workloadChecksum);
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
    variant,
    fragmentCount,
    iterationsPerSample,
    operationsPerIteration,
    operationUnit,
    operationCountPerSample,
    warmupSamples,
    timedSamples,
    samplesMs,
    medianMs,
    p95Ms,
    medianMicrosecondsPerUnit:
      operationCountPerSample > 0
        ? (medianMs * 1000) / operationCountPerSample
        : 0,
    checksum,
    expectedChecksum: expectedChecksumPerSample * timedSamples,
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
  FragmentPerformanceBaselineEnvelope['timer'] {
  hs_native_roku('return "roTimespan.TotalMilliseconds"');
  // hs:exclude-from-platform roku
  return 'performance.now';
}
