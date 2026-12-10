// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FocusPerformanceBaselineRigViewStruct, FocusPerformanceBaselineRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/FocusPerformanceBaselineRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FocusPerformanceBaselineRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/FocusPerformanceBaselineRig-generated-struct';

export {
  FocusPerformanceBaselineRigViewStruct,
  FocusPerformanceBaselineRig,
};

import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { GroupFocusEntryStrategy } from '@hs-src/hosanna-ui/views/groups/GroupFocusEntryStrategy';
import {
  HGroup,
  HGroupView,
} from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import {
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  FOCUS_PERFORMANCE_BASELINE_PREFIX,
  FocusPerformanceBaselineContext,
  runFocusPerformanceBaseline,
  serializeFocusPerformanceBaseline,
} from './focus-performance-baseline';
import {
  CORE_DEEP_EQUAL_PERFORMANCE_AB_LOG_PREFIX,
  runCoreDeepEqualPerformanceAB,
} from './core-deep-equal-performance-ab';

const FOCUS_PERFORMANCE_NOISE_VIEW_COUNT = 64;
let focusResolutionAvailable = true;
if (__ROKU__) {
  focusResolutionAvailable = false;
}

@view('FocusPerformanceBaselineRig')
export class FocusPerformanceBaselineRigView
  extends BaseExampleScreenView<FocusPerformanceBaselineRigState> {
  @state runState = 'waiting-for-mount';
  @state reportText = `${FOCUS_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
    schemaVersion: 1,
    suite: 'focus-performance-baseline-v1',
    runStatus: 'idle',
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
    scenarios: [],
  })}`;

  private hasAutoRun = false;
  private isRunning = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const isCoreDeepEqualAutoRun =
      this.shouldAutoRunDeepEqualPerformance();
    return [
      Group([
        Label({
          text: 'Focus Performance Baseline',
          width: 1760,
        }).translation([80, 48]),
        Label({
          text: 'No-threshold timing of public focus operations over a bounded tree of ordinary Hosanna views.',
          width: 1760,
        }).translation([80, 94]),
        Button({
          id: 'focusPerformanceRun',
          text: isCoreDeepEqualAutoRun
            ? 'Run DeepEqual A/B'
            : 'Run Focus Baseline',
          width: 360,
          height: 54,
        })
          .translation([80, 142])
          .isInitialFocus()
          .onClick(() => {
            if (isCoreDeepEqualAutoRun) {
              this.runDeepEqualPerformance();
            } else {
              this.runBaseline();
            }
          }),
        Label({
          id: 'focusPerformanceStatus',
          text: this.runState,
          width: 640,
          height: 44,
        }).translation([470, 154]),
        Label({
          id: 'focusPerformanceResult',
          text: this.reportText,
          width: 1760,
          height: 180,
          maxLines: 10,
          wrap: true,
        }).translation([80, 220]),
        ...(isCoreDeepEqualAutoRun ? [] : [this.makeBenchmarkTree()]),
      ]),
    ];
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase !== ViewPhase.Mounted) {
      return;
    }

    this.runState = 'ready';
    if (
      !this.hasAutoRun &&
      this.shouldAutoRunDeepEqualPerformance()
    ) {
      // The integration harness triggers the focused run control after the
      // debugger connects, so the result and logs cannot race app discovery.
      return;
    } else if (!this.hasAutoRun && this.shouldAutoRun()) {
      this.hasAutoRun = true;
      this.runBaseline();
    }
  }

  private makeBenchmarkTree(): ViewStruct<ViewState> {
    return Group([
      this.makeBranch('left', 80),
      this.makeBranch('right', 1020),
      HGroup([
        this.makeBenchmarkButton('focusPerfNearestLeft', 'Nearest L'),
        this.makeBenchmarkButton('focusPerfNearestMiddle', 'Nearest M'),
        this.makeBenchmarkButton('focusPerfNearestRight', 'Nearest R'),
      ])
        .id('focusPerfNearestGroup')
        .itemSpacing(18)
        .focusEntryStrategy(GroupFocusEntryStrategy.Nearest)
        .translation([500, 730]),
      this.makeBenchmarkButton('focusPerfNearestOrigin', 'Nearest origin')
        .translation([900, 850]),
    ]).id('focusPerformanceTree');
  }

  private makeBranch(
    side: 'left' | 'right',
    x: number
  ): ViewStruct<ViewState> {
    const prefix = side === 'left' ? 'focusPerfLeft' : 'focusPerfRight';
    const first = this.makeBenchmarkButton(
      `${prefix}Primary`,
      `${side} primary`
    );
    if (side === 'left') {
      first.nextFocusMap({ right: 'focusPerfLeftSibling' });
    }

    const innerViews: ViewStruct<ViewState>[] = [
      VGroup([
          HGroup([
            first,
            this.makeBenchmarkButton(
              `${prefix}Sibling`,
              `${side} sibling`
            ),
            this.makeBenchmarkButton(`${prefix}Top2`, `${side} top 2`),
            this.makeBenchmarkButton(`${prefix}Top3`, `${side} top 3`),
          ])
            .id(`${prefix}TopRow`)
            .itemSpacing(10),
          HGroup([
            this.makeBenchmarkButton(`${prefix}Bottom0`, `${side} bottom 0`),
            this.makeBenchmarkButton(`${prefix}Bottom1`, `${side} bottom 1`),
            this.makeBenchmarkButton(`${prefix}Bottom2`, `${side} bottom 2`),
            this.makeBenchmarkButton(`${prefix}Deep`, `${side} deep`),
          ])
            .id(`${prefix}BottomRow`)
            .itemSpacing(10),
      ])
        .id(`${prefix}Stack`)
        .itemSpacing(10),
    ];
    // A wide ordinary-view tail makes the old recursive containment search
    // measurable without involving CollectionView or synthetic SG internals.
    for (
      let index = 0;
      index < FOCUS_PERFORMANCE_NOISE_VIEW_COUNT;
      index++
    ) {
      innerViews.push(
        Group([]).id(`${prefix}Noise${index}`)
      );
    }

    return Group([
      Group(innerViews).id(`${prefix}Inner`),
    ])
      .id(`${prefix}Branch`)
      .translation([x, 470]);
  }

  private makeBenchmarkButton(
    id: string,
    text: string
  ): ViewStruct<ViewState> {
    return Button({
      id,
      text,
      width: 210,
      height: 48,
    });
  }

  private runBaseline(): void {
    if (this.isRunning) {
      return;
    }
    if (this.viewPhase !== ViewPhase.Mounted) {
      this.runState = 'not-mounted';
      return;
    }

    this.isRunning = true;
    this.runState = 'running';
    try {
      const report = runFocusPerformanceBaseline(
        this.makeBenchmarkContext()
      );
      this.reportText = serializeFocusPerformanceBaseline(report);
      console.info(`FOCUS_PERFORMANCE_BASELINE_V1:${JSON.stringify(report)}`);
      this.runState = 'complete';
    } catch (error) {
      this.reportText =
        `${FOCUS_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
          schemaVersion: 1,
          suite: 'focus-performance-baseline-v1',
          runStatus: 'harness-error',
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
          scenarios: [],
          harnessError: String(error),
        })}`;
      console.error(`FOCUS_PERFORMANCE_BASELINE_V1_ERROR:${String(error)}`);
      this.runState = 'harness-error';
    } finally {
      this.isRunning = false;
      const runButton = this.getSubView<BaseView<ViewState>>(
        'focusPerformanceRun',
        true
      );
      if (runButton) {
        this.focusManager.setFocus(runButton, true);
      }
    }
  }

  private runDeepEqualPerformance(): void {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;
    this.runState = 'core-deep-equal-running';
    try {
      const report = runCoreDeepEqualPerformanceAB();
      this.reportText =
        `${CORE_DEEP_EQUAL_PERFORMANCE_AB_LOG_PREFIX}` +
        `${JSON.stringify(report)}`;
      console.info(this.reportText);
      this.runState = 'core-deep-equal-complete';
    } catch (error) {
      const errorMessage =
        (error as { message?: unknown })?.message ?? String(error);
      this.reportText =
        `${CORE_DEEP_EQUAL_PERFORMANCE_AB_LOG_PREFIX}` +
        `${JSON.stringify({
          schemaVersion: 1,
          suite: 'core-deep-equal-performance-ab-v1',
          runStatus: 'harness-error',
          scenarios: [],
          harnessError: errorMessage,
        })}`;
      console.info(this.reportText);
      console.error(
        `CORE_DEEP_EQUAL_PERFORMANCE_AB_V1_ERROR:${String(errorMessage)}`
      );
      this.runState = 'core-deep-equal-harness-error';
    } finally {
      this.isRunning = false;
    }
  }

  private makeBenchmarkContext(): FocusPerformanceBaselineContext {
    const directionalSource = this.requireView('focusPerfLeftPrimary');
    // The owning screen reaches Mounted as soon as its descendant instances
    // exist; a descendant's initial pending state can still be awaiting its
    // first normal state pass at that boundary. Commit this one bounded fixture
    // outside the timed samples so nextFocusMap resolution measures the authored
    // map rather than the surrounding renderer's initial scheduling latency.
    directionalSource.applyStateChanges();

    const nearestGroup = this.requireView<HGroupView>(
      'focusPerfNearestGroup'
    );
    // onViewPhaseChange(Mounted) occurs after the child instances exist but can
    // precede their owning screen's first layout pass. Prepare this bounded
    // fixture through the public layout API so nearest-entry timing always uses
    // the authored child positions; this setup is outside every timed sample.
    nearestGroup.measure();
    nearestGroup.layoutChildren();

    return {
      focusManager: this.focusManager,
      sameTarget: this.requireView('focusPerfLeftPrimary'),
      siblingTarget: this.requireView('focusPerfLeftSibling'),
      crossBranchTarget: this.requireView('focusPerfRightPrimary'),
      containmentBranch: this.requireView('focusPerfLeftBranch'),
      containmentSuccessTarget: this.requireView(
        `focusPerfLeftNoise${FOCUS_PERFORMANCE_NOISE_VIEW_COUNT - 1}`
      ),
      containmentFailureTarget: this.requireView(
        `focusPerfRightNoise${FOCUS_PERFORMANCE_NOISE_VIEW_COUNT - 1}`
      ),
      directionalSource,
      directionalExpectedTarget: this.requireView('focusPerfLeftSibling'),
      nearestGroup,
      nearestOrigin: this.requireView('focusPerfNearestOrigin'),
      nearestExpectedTarget: this.requireView('focusPerfNearestRight'),
    };
  }

  private requireView<T extends BaseView<ViewState> = BaseView<ViewState>>(
    id: string
  ): T {
    const result = this.getSubView<T>(id, true);
    if (!result) {
      throw new Error(`Focus performance fixture is missing view: ${id}`);
    }
    return result;
  }

  private shouldAutoRun(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = (app?.launchArgs as Record<string, unknown> | undefined)
      ?.focusPerformanceAutoRun;
    return value === true || value === 'true' || value === '1';
  }

  private shouldAutoRunDeepEqualPerformance(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = (app?.launchArgs as Record<string, unknown> | undefined)
      ?.coreDeepEqualPerformanceAutoRun;
    return value === true || value === 'true' || value === '1';
  }
}
