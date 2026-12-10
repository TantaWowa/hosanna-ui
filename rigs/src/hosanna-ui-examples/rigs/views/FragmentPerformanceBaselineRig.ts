// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentPerformanceBaselineRigViewStruct, FragmentPerformanceBaselineRig } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentPerformanceBaselineRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentPerformanceBaselineRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentPerformanceBaselineRig-generated-struct';

export {
  FragmentPerformanceBaselineRigViewStruct,
  FragmentPerformanceBaselineRig,
};

import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import {
  FragmentView,
  FragmentViewView,
} from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { Group, GroupView } from '@hs-src/hosanna-ui/views/groups/Group';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import {
  ComputedFunctionName,
  ConstraintFunctionName,
  ConstraintProperty,
  IViewFragmentDataMap,
  IViewFragmentStyle,
} from '@hs-src/hosanna-ui/views/lib/AppConfig';
import {
  IHosannaView,
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  FRAGMENT_PERFORMANCE_BASELINE_PREFIX,
  FRAGMENT_PERFORMANCE_COUNTS,
  runFragmentPerformanceBaseline,
  serializeFragmentPerformanceBaseline,
} from './fragment-performance-baseline';

type BenchmarkFragmentStyle = IViewFragmentStyle & {
  _dataMap: IViewFragmentDataMap;
};

const MAX_FRAGMENT_COUNT =
  FRAGMENT_PERFORMANCE_COUNTS[FRAGMENT_PERFORMANCE_COUNTS.length - 1];

let fragmentPerformanceStyleNamespaceId = 0;

@view('FragmentPerformanceBaselineRig')
export class FragmentPerformanceBaselineRigView
  extends BaseExampleScreenView<FragmentPerformanceBaselineRigState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;

  @state private runState = 'idle';
  @state private reportText =
    `${FRAGMENT_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
      schemaVersion: 1,
      suite: 'fragment-baseline-v1',
      runStatus: 'idle',
      measurementScope: 'synchronous-api-time',
      notes: [],
      scenarios: [],
    })}`;

  private readonly unchangedContent = {
    id: 'baseline',
    title: 'Fragment baseline',
    subtitle: 'Unchanged content',
  };

  private readonly changedContentA = {
    id: 'changed-a',
    title: 'Fragment changed A',
    subtitle: 'First changed value',
  };

  private readonly changedContentB = {
    id: 'changed-b',
    title: 'Fragment changed B',
    subtitle: 'Second changed value',
  };

  private styleNamespace = '';
  private staticStyleKey = '';
  private mixedStyleKey = '';
  private lifecycleStyleKeys: Record<string, string> = {};
  private hasRun = false;
  private retryScheduled = false;

  constructor() {
    super();
    fragmentPerformanceStyleNamespaceId++;
    this.styleNamespace =
      `fragmentPerformanceBaseline${fragmentPerformanceStyleNamespaceId}`;
    this.staticStyleKey = `${this.styleNamespace}.static`;
    this.mixedStyleKey = `${this.styleNamespace}.mixed`;
    this.lifecycleStyleKeys = {
      '1': `${this.styleNamespace}.lifecycle1`,
      '12': `${this.styleNamespace}.lifecycle12`,
      '48': `${this.styleNamespace}.lifecycle48`,
    };
    this.prepareFragmentStyles();
  }

  override onMount(
    parent: IHosannaView<ViewState> | BaseApp,
    childIndex = -1
  ): void {
    super.onMount(parent, childIndex);
    if (this.shouldAutoRun()) {
      this.scheduleRunWhenReady(0);
    }
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const benchmarkViews: ViewStruct<ViewState>[] = [];
    this.appendFragmentViews(
      benchmarkViews,
      'fragmentPerformanceStatic',
      this.staticStyleKey
    );
    this.appendFragmentViews(
      benchmarkViews,
      'fragmentPerformanceMixed',
      this.mixedStyleKey
    );

    return [
      VGroup([
        Label({
          text: 'Standalone ViewFragment Performance Baseline',
          width: 1760,
        }),
        Label({
          text: 'Characterizes synchronous public FragmentView and provider operations at 1, 12, and 48 fragments. It does not assert thresholds or include frame presentation time.',
          width: 1760,
          wrap: true,
        }),
        Spacer({ height: 18 }),
        Button({
          id: 'fragmentPerformanceBaselineRun',
          text: 'Run Fragment Baseline',
          width: 440,
          height: 54,
        })
          .isInitialFocus()
          .onClick(() => this.scheduleRunWhenReady(0)),
        Label({
          id: 'fragmentPerformanceBaselineStatus',
          text: this.runState,
          width: 1760,
        }),
        Label({
          id: 'fragmentPerformanceBaselineResult',
          text: this.reportText,
          width: 1760,
          height: 420,
          maxLines: 22,
          wrap: true,
        }),
      ])
        .itemSpacing(8)
        .translation([80, 60]),
      Group(benchmarkViews)
        .id('fragmentPerformanceLifecycleHost')
        .visible(false)
        .includeInLayout(false),
    ];
  }

  private appendFragmentViews(
    target: ViewStruct<ViewState>[],
    idPrefix: string,
    styleKey: string
  ): void {
    for (let index = 0; index < MAX_FRAGMENT_COUNT; index++) {
      target.push(FragmentView({
        id: `${idPrefix}${index}`,
        fragmentStyleKey: styleKey,
        itemContent: this.unchangedContent,
        viewStatus: ViewStatus.Normal,
        width: 240,
        height: 88,
        canReceiveFocus: false,
        includeInLayout: false,
      }));
    }
  }

  private scheduleRunWhenReady(attempt: number): void {
    if (this.hasRun || this.retryScheduled) {
      return;
    }
    this.retryScheduled = true;
    setTimeout(() => {
      this.retryScheduled = false;
      if (this.hasRun) {
        return;
      }
      if (this.isBenchmarkReady()) {
        this.runBaseline();
        return;
      }
      if (attempt < 40) {
        this.scheduleRunWhenReady(attempt + 1);
        return;
      }
      this.setHarnessError(
        'Timed out waiting for the standalone FragmentViews to mount'
      );
    }, 50);
  }

  private isBenchmarkReady(): boolean {
    const staticFirst =
      this.getSubView<FragmentViewView>('fragmentPerformanceStatic0');
    const staticLast =
      this.getSubView<FragmentViewView>(
        `fragmentPerformanceStatic${MAX_FRAGMENT_COUNT - 1}`
      );
    const mixedFirst =
      this.getSubView<FragmentViewView>('fragmentPerformanceMixed0');
    const mixedLast =
      this.getSubView<FragmentViewView>(
        `fragmentPerformanceMixed${MAX_FRAGMENT_COUNT - 1}`
      );
    const host =
      this.getSubView<GroupView>('fragmentPerformanceLifecycleHost');
    return !!staticFirst?.renderer &&
      !!staticLast?.renderer &&
      !!mixedFirst?.renderer &&
      !!mixedLast?.renderer &&
      !!host?.renderer;
  }

  private runBaseline(): void {
    if (this.hasRun) {
      return;
    }
    this.hasRun = true;
    this.runState = 'running';
    try {
      const staticViews = this.collectFragmentViews(
        'fragmentPerformanceStatic'
      );
      const mixedViews = this.collectFragmentViews(
        'fragmentPerformanceMixed'
      );
      const host =
        this.getSubView<GroupView>('fragmentPerformanceLifecycleHost');
      if (!host?.renderer) {
        throw new Error('Fragment lifecycle host renderer is unavailable');
      }
      const report = runFragmentPerformanceBaseline({
        provider: this.viewFragmentProvider,
        lifecycleHost: host.renderer as ISGNGroup,
        lifecycleStyleKeys: this.lifecycleStyleKeys,
        staticViews,
        mixedViews,
        unchangedContent: this.unchangedContent,
        changedContentA: this.changedContentA,
        changedContentB: this.changedContentB,
      });
      this.reportText = serializeFragmentPerformanceBaseline(report);
      console.info(`FRAGMENT_PERFORMANCE_BASELINE_V1:${JSON.stringify(report)}`);
      this.runState = 'complete';
    } catch (error) {
      const errorMessage =
        (error as { message?: unknown })?.message ?? String(error);
      this.setHarnessError(String(errorMessage));
    }
  }

  private collectFragmentViews(idPrefix: string): FragmentViewView[] {
    const views: FragmentViewView[] = [];
    for (let index = 0; index < MAX_FRAGMENT_COUNT; index++) {
      const fragmentView =
        this.getSubView<FragmentViewView>(`${idPrefix}${index}`);
      if (!fragmentView?.renderer) {
        throw new Error(
          `Mounted FragmentView ${idPrefix}${index} is unavailable`
        );
      }
      views.push(fragmentView);
    }
    return views;
  }

  private setHarnessError(message: string): void {
    this.hasRun = true;
    this.reportText =
      `${FRAGMENT_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
        schemaVersion: 1,
        suite: 'fragment-baseline-v1',
        runStatus: 'harness-error',
        measurementScope: 'synchronous-api-time',
        notes: [],
        scenarios: [],
        harnessError: message,
      })}`;
    console.error(`FRAGMENT_PERFORMANCE_BASELINE_V1_ERROR:${message}`);
    this.runState = 'harness-error';
  }

  private shouldAutoRun(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const args = app?.launchArgs as Record<string, unknown> | undefined;
    const value = args ? args['fragmentPerformanceAutoRun'] : undefined;
    return value === true || value === 'true' || value === '1';
  }

  private prepareFragmentStyles(): void {
    this.appConfig.set(this.styleNamespace, {
      static: createBenchmarkFragmentStyle(false),
      mixed: createBenchmarkFragmentStyle(true),
      lifecycle1: createBenchmarkFragmentStyle(false),
      lifecycle12: createBenchmarkFragmentStyle(false),
      lifecycle48: createBenchmarkFragmentStyle(false),
    });
  }
}

function createBenchmarkFragmentStyle(
  includeFocusComputedConstraint: boolean
): BenchmarkFragmentStyle {
  const dataMap: IViewFragmentDataMap = {
    view: {},
    data: {},
    fn: {},
    computed: includeFocusComputedConstraint
      ? [
          {
            name: 'badgeGap',
            fn: ComputedFunctionName.Select,
            args: ['focus', 18, 10],
          },
        ]
      : [],
    constraints: [
      {
        viewId: 'background',
        property: ConstraintProperty.Width,
        fn: ConstraintFunctionName.FillX,
        args: ['cell', 'left', 'cell', 'right', 0, 0],
      },
      {
        viewId: 'background',
        property: ConstraintProperty.Height,
        fn: ConstraintFunctionName.FillY,
        args: ['cell', 'top', 'cell', 'bottom', 0, 0],
      },
      {
        viewId: 'title',
        property: ConstraintProperty.X,
        fn: ConstraintFunctionName.Pin,
        args: ['cell', 'left', 'left', 12],
      },
      {
        viewId: 'title',
        property: ConstraintProperty.Y,
        fn: ConstraintFunctionName.Pin,
        args: ['cell', 'top', 'top', 8],
      },
      {
        viewId: 'title',
        property: ConstraintProperty.Width,
        fn: ConstraintFunctionName.FillX,
        args: ['cell', 'left', 'cell', 'right', 12, 12],
      },
      {
        viewId: 'subtitle',
        property: ConstraintProperty.X,
        fn: ConstraintFunctionName.Pin,
        args: ['title', 'left', 'left', 0],
      },
      {
        viewId: 'subtitle',
        property: ConstraintProperty.Y,
        fn: ConstraintFunctionName.Pin,
        args: ['title', 'top', 'bottom', 4],
      },
      {
        viewId: 'subtitle',
        property: ConstraintProperty.Width,
        fn: ConstraintFunctionName.FillX,
        args: ['title', 'left', 'cell', 'right', 0, 12],
      },
      {
        viewId: 'badge',
        property: ConstraintProperty.X,
        fn: ConstraintFunctionName.Pin,
        args: [
          'title',
          'right',
          'right',
          includeFocusComputedConstraint ? 'computed.badgeGap' : -10,
        ],
      },
      {
        viewId: 'badge',
        property: ConstraintProperty.Y,
        fn: ConstraintFunctionName.Pin,
        args: ['cell', 'top', 'top', 10],
      },
    ],
  };

  return {
    $supportsDataMap: true,
    width: 240,
    height: 88,
    views: {
      base: [
        {
          id: 'background',
          subType: 'Rectangle',
          width: 240,
          height: 88,
          color: '#202a3cff',
          opacity: 0.72,
        },
        {
          id: 'title',
          subType: 'Label',
          width: 216,
          height: 28,
          text: '${data.title}',
          color: '#ffffffff',
          fontKey: '~theme.fonts.text-bold-16',
          wrap: false,
          maxLines: 1,
        },
        {
          id: 'subtitle',
          subType: 'Label',
          width: 216,
          height: 24,
          text: '${data.subtitle}',
          color: '#c4ccdcff',
          fontKey: '~theme.fonts.text-regular-16',
          wrap: false,
          maxLines: 1,
        },
        {
          id: 'badge',
          subType: 'Rectangle',
          width: 8,
          height: 8,
          color: '#6ea8ffff',
        },
      ],
      normal: {
        background: { opacity: 0.72 },
        title: {
          color: '#ffffffff',
        },
        badge: { color: '#6ea8ffff' },
      },
      focused: {
        background: { opacity: 1 },
        title: { color: '#f5c84bff' },
        badge: { color: '#6be675ff' },
      },
    },
    _dataMap: dataMap,
  };
}
