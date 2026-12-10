// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewModelPerformanceRigViewStruct, ViewModelPerformanceRig } from '@hs-generated/hosanna-ui-examples/rigs/viewmodel/ViewModelPerformanceRig-generated-struct';

export { ViewModelPerformanceRigViewStruct, ViewModelPerformanceRig };

import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ViewModelRigModelScreen } from './ViewModelRigModelScreen';
import { ViewModelRigPlayerState } from './ViewModelRigPlayerState';
import { ViewModelRigRegularScreen } from './ViewModelRigRegularScreen';
import { ViewModelRigSearchViewModel } from './ViewModelRigSearchViewModel';
import {
  VIEW_MODEL_PERFORMANCE_PREFIX,
  ViewModelPerformanceContext,
  ViewModelPerformanceScenario,
  ViewModelPerformanceVariantReport,
  getViewModelPerformancePlatform,
  getViewModelPerformanceScenarioIds,
  runViewModelPerformanceScenario,
  summarizeViewModelPerformance,
} from './viewmodel-performance';
import { VIEW_MODEL_RIG_VISIBLE_RESULTS } from './viewmodel-rig-data';
import { IViewModelRigScreen, VIEW_MODEL_RIG_SCREEN_ID } from './viewmodel-rig-views';

const MANUAL_QUERIES = ['h', 'ho', 'hom', 'home', 'st', ''];

export interface ViewModelPerformanceRigState extends ViewState {
  variant?: string;
  runState?: string;
  reportText?: string;
  isReportVisible?: boolean;
}

/**
 * Hosts one search-style screen in two forms, regular Hosanna and ViewModel
 * driven, and times the same scenarios against each.
 *
 * This view stands in for whatever owns screen models in an app: it creates
 * the ViewModel and the shared player observable and passes them down.
 */
@view('ViewModelPerformanceRig')
export class ViewModelPerformanceRigView
  extends BaseExampleScreenView<ViewModelPerformanceRigState> {
  @state variant = 'regular';
  @state runState = 'waiting-for-mount';
  @state reportText = '';
  @state isReportVisible = false;

  private playerState = new ViewModelRigPlayerState();
  private searchViewModel = new ViewModelRigSearchViewModel();
  private hasAttachedPlayer = false;
  private hasAutoRun = false;
  private manualQueryIndex = 0;
  private manualHighlight = 0;

  private isRunning = false;
  private pendingVariants: string[] = [];
  private pendingScenarios: string[] = [];
  private completedScenarios: ViewModelPerformanceScenario[] = [];
  private reports: ViewModelPerformanceVariantReport[] = [];

  protected override getViews(): ViewStruct<ViewState>[] {
    const views: ViewStruct<ViewState>[] = [
      this.variant === 'viewModel'
        ? ViewModelRigModelScreen({
          id: VIEW_MODEL_RIG_SCREEN_ID,
          viewModel: this.searchViewModel,
        })
        : ViewModelRigRegularScreen({
          id: VIEW_MODEL_RIG_SCREEN_ID,
          playerState: this.playerState,
        }),
      HGroup([
        this.makeControl('viewModelRigShowRegular', 'Regular', () => this.showVariant('regular')),
        this.makeControl('viewModelRigShowModel', 'ViewModel', () => this.showVariant('viewModel')),
        this.makeControl('viewModelRigType', 'Type', () => this.typeNext()),
        this.makeControl('viewModelRigHighlight', 'Highlight', () => this.highlightNext()),
        this.makeControl('viewModelRigPlayer', 'Player +10s', () => this.advancePlayer()),
        this.makeControl('viewModelRigRun', 'Run both', () => this.startRun()).isInitialFocus(),
      ])
        .id('viewModelRigControls')
        .itemSpacing(8)
        .translation([820, 30]),
      Label({
        id: 'viewModelRigRunState',
        text: this.runState,
        width: 1040,
        height: 40,
      }).translation([820, 100]),
    ];

    if (this.isReportVisible) {
      views.push(
        Rectangle({ color: '#000000', opacity: 0.92, width: 1760, height: 620 })
          .translation([80, 290])
      );
      views.push(
        Label({
          id: 'viewModelRigReport',
          text: this.reportText,
          width: 1700,
          height: 580,
          wrap: true,
          maxLines: 14,
        }).translation([110, 310])
      );
    }

    return [Group(views)];
  }

  private makeControl(id: string, text: string, onClick: () => void): ViewStruct<ViewState> {
    return Button({ id, text, width: 165, height: 54 }).onClick(() => {
      onClick();
    });
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase !== ViewPhase.Mounted) {
      return;
    }
    if (!this.hasAttachedPlayer) {
      this.hasAttachedPlayer = true;
      this.searchViewModel.attachPlayerState(this.playerState);
    }
    // A state change made inside the mount callback is not rendered, so report readiness on the next tick.
    setTimeout(() => {
      this.runState = 'ready';
    }, 0);
    if (!this.hasAutoRun && this.shouldAutoRun()) {
      this.hasAutoRun = true;
      setTimeout(() => {
        this.startRun();
      }, 1000);
    }
  }

  override onUnmount(): void {
    this.searchViewModel.dispose();
    super.onUnmount();
  }

  /*******************************************************************
   * Manual controls
   *******************************************************************/

  private showVariant(variant: string): void {
    if (this.isRunning) {
      return;
    }
    this.isReportVisible = false;
    this.variant = variant;
  }

  private typeNext(): void {
    const screen = this.getScreen();
    if (!screen || this.isRunning) {
      return;
    }
    this.isReportVisible = false;
    screen.rigChangeQuery(MANUAL_QUERIES[this.manualQueryIndex % MANUAL_QUERIES.length]);
    this.manualQueryIndex++;
  }

  private highlightNext(): void {
    const screen = this.getScreen();
    if (!screen || this.isRunning) {
      return;
    }
    this.manualHighlight = (this.manualHighlight + 1) % VIEW_MODEL_RIG_VISIBLE_RESULTS;
    screen.rigMoveHighlight(this.manualHighlight);
  }

  private advancePlayer(): void {
    if (this.isRunning) {
      return;
    }
    this.playerState.position = (this.playerState.position + 10) % this.playerState.duration;
  }

  /*******************************************************************
   * Benchmark run: one scenario per timer callback, so the render thread
   * is released between scenarios.
   *******************************************************************/

  private startRun(): void {
    if (this.isRunning) {
      return;
    }
    if (this.viewPhase !== ViewPhase.Mounted) {
      this.runState = 'not-mounted';
      return;
    }
    this.isRunning = true;
    this.isReportVisible = false;
    this.reports = [];
    this.pendingVariants = ['regular', 'viewModel'];
    this.beginNextVariant();
  }

  private beginNextVariant(): void {
    if (this.pendingVariants.length === 0) {
      this.finishRun();
      return;
    }
    const variant = this.pendingVariants[0];
    this.pendingVariants = this.pendingVariants.slice(1);
    this.pendingScenarios = getViewModelPerformanceScenarioIds().slice();
    this.completedScenarios = [];

    // Both variants start from the same shared state.
    this.playerState.position = 0;
    this.searchViewModel.selectFilter('all');
    this.searchViewModel.changeQuery('');
    this.searchViewModel.moveHighlight(0);

    this.variant = variant;
    this.runState = `${variant}: mounting`;
    setTimeout(() => {
      this.prepareVariant();
    }, 600);
  }

  private prepareVariant(): void {
    const screen = this.getScreen();
    if (!screen) {
      this.failRun('screen-not-mounted');
      return;
    }
    screen.rigSelectFilter('all');
    screen.rigChangeQuery('ho');
    screen.rigMoveHighlight(0);
    this.runState = `${this.variant}: prepared`;
    setTimeout(() => {
      this.runNextScenario();
    }, 300);
  }

  private runNextScenario(): void {
    const context = this.makeContext();
    if (!context) {
      this.failRun('screen-not-mounted');
      return;
    }

    if (this.pendingScenarios.length === 0) {
      this.reports.push({
        variant: this.variant,
        renderCount: context.screen.renderCount,
        observableUpdateCount: context.screen.observableUpdateCount,
        scenarios: this.completedScenarios,
      });
      this.beginNextVariant();
      return;
    }

    const id = this.pendingScenarios[0];
    this.pendingScenarios = this.pendingScenarios.slice(1);
    try {
      this.completedScenarios.push(runViewModelPerformanceScenario(context, id));
    } catch (error) {
      this.failRun(`${id}: ${String(error)}`);
      return;
    }
    this.runState = `${this.variant}: ${id} done`;
    setTimeout(() => {
      this.runNextScenario();
    }, 50);
  }

  private finishRun(): void {
    const report = {
      schemaVersion: 1,
      suite: 'viewmodel-performance-v1',
      runStatus: 'complete',
      platform: getViewModelPerformancePlatform(),
      viewModelPlayerUpdateCount: this.searchViewModel.playerUpdateCount,
      viewModelLifecycle: this.searchViewModel.viewLifecycle.join(','),
      variants: this.reports,
    };
    console.info(`${VIEW_MODEL_PERFORMANCE_PREFIX}${JSON.stringify(report)}`);
    this.reportText = summarizeViewModelPerformance(this.reports);
    this.isReportVisible = true;
    this.runState = 'complete';
    this.isRunning = false;
  }

  private failRun(message: string): void {
    console.error(`VIEWMODEL_PERFORMANCE_V1_ERROR:${message}`);
    console.info(`${VIEW_MODEL_PERFORMANCE_PREFIX}${JSON.stringify({
      schemaVersion: 1,
      suite: 'viewmodel-performance-v1',
      runStatus: 'harness-error',
      platform: getViewModelPerformancePlatform(),
      harnessError: message,
      variants: this.reports,
    })}`);
    this.reportText = `Harness error: ${message}`;
    this.isReportVisible = true;
    this.runState = 'harness-error';
    this.isRunning = false;
  }

  private getScreenView(): BaseView<ViewState> | undefined {
    return this.getSubView<BaseView<ViewState>>(VIEW_MODEL_RIG_SCREEN_ID, true);
  }

  private getScreen(): IViewModelRigScreen | undefined {
    const screenView = this.getScreenView();
    if (!screenView) {
      return undefined;
    }
    return screenView as unknown as IViewModelRigScreen;
  }

  private makeContext(): ViewModelPerformanceContext | undefined {
    const screenView = this.getScreenView();
    if (!screenView) {
      return undefined;
    }
    return {
      screen: screenView as unknown as IViewModelRigScreen,
      screenView,
      viewManager: AppUtils.resolve<ViewManager>('viewManager'),
      playerState: this.playerState,
    };
  }

  private shouldAutoRun(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = (app?.launchArgs as Record<string, unknown> | undefined)
      ?.viewModelPerformanceAutoRun;
    return value === true || value === 'true' || value === '1';
  }
}
