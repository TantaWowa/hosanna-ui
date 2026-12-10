// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SceneGraphFieldContractRigViewStruct, SceneGraphFieldContractRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SceneGraphFieldContractRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SceneGraphFieldContractRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SceneGraphFieldContractRig-generated-struct';

export {
  SceneGraphFieldContractRigViewStruct,
  SceneGraphFieldContractRig,
};

import { AppUtils } from '@hs-src/hosanna-bridge-lib/AppUtils';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import {
  IHosannaView,
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  runSceneGraphFieldContract,
  serializeSceneGraphFieldContract,
  SG_FIELD_CONTRACT_PREFIX,
} from './scenegraph-field-contract';
import {
  runSceneGraphPerformanceBaseline,
  serializeSceneGraphPerformanceBaseline,
  SG_PERFORMANCE_BASELINE_PREFIX,
} from './scenegraph-performance-baseline';

@view('SceneGraphFieldContractRig')
export class SceneGraphFieldContractRigView
  extends BaseExampleScreenView<SceneGraphFieldContractRigState> {
  @state runState = 'idle';
  @state performanceRunState = 'idle';
  @state reportText = `${SG_FIELD_CONTRACT_PREFIX}${JSON.stringify({
    schemaVersion: 1,
    suite: 'safe-v1',
    runStatus: 'idle',
    semanticStatus: 'not-compared',
    appFacingImplementation: 'hosanna-roku-web',
    provenance: {
      platform: AppUtils.getPlatform(),
    },
    nativeRoku: {
      available: false,
      implementation: 'not-applicable',
      suite: 'safe-v1',
      cases: [],
    },
    comparisons: [],
    cases: [],
  })}`;
  @state performanceReportText =
    `${SG_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
      schemaVersion: 1,
      suite: 'scenegraph-baseline-v1',
      runStatus: 'idle',
      scenarios: [],
    })}`;

  private hasAutoRun = false;
  private hasPerformanceAutoRun = false;

  override onMount(
    parent: IHosannaView<ViewState> | BaseApp,
    childIndex = -1
  ): void {
    super.onMount(parent, childIndex);
    if (!this.hasAutoRun && this.shouldAutoRun('sgFieldContractAutoRun')) {
      this.hasAutoRun = true;
      this.runContract();
    }
    if (
      !this.hasPerformanceAutoRun &&
      this.shouldAutoRun('sgPerformanceAutoRun')
    ) {
      this.hasPerformanceAutoRun = true;
      this.runPerformanceBaseline();
    }
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'SceneGraph Field Contract',
          width: 1760,
        }),
        Label({
          text: 'Records safe field, observer, copy, batching, and update behavior without asserting a platform contract.',
          width: 1760,
          wrap: true,
        }),
        Spacer({ height: 18 }),
        Button({
          id: 'sceneGraphFieldContractRun',
          text: 'Run Safe Contract',
          width: 420,
          height: 54,
        })
          .isInitialFocus()
          .onClick(() => this.runContract()),
        Label({
          id: 'sceneGraphFieldContractStatus',
          text: this.runState,
          width: 1760,
        }),
        Spacer({ height: 18 }),
        Label({
          id: 'sceneGraphFieldContractResult',
          text: this.reportText,
          width: 1760,
          height: 360,
          maxLines: 20,
          wrap: true,
        }),
        Spacer({ height: 18 }),
        Button({
          id: 'sceneGraphPerformanceRun',
          text: 'Run Performance Baseline',
          width: 420,
          height: 54,
        })
          .onClick(() => this.runPerformanceBaseline()),
        Label({
          id: 'sceneGraphPerformanceStatus',
          text: this.performanceRunState,
          width: 1760,
        }),
        Label({
          id: 'sceneGraphPerformanceResult',
          text: this.performanceReportText,
          width: 1760,
          height: 300,
          maxLines: 18,
          wrap: true,
        }),
      ])
        .itemSpacing(8)
        .translation([80, 60]),
    ];
  }

  private runContract(): void {
    this.runState = 'running';
    try {
      const report = runSceneGraphFieldContract();
      this.reportText = serializeSceneGraphFieldContract(report);
      console.info(`SG_FIELD_CONTRACT_V1:${JSON.stringify(report)}`);
      this.runState = 'complete';
    } catch (error) {
      const errorMessage =
        (error as { message?: unknown })?.message ?? String(error);
      this.reportText = `${SG_FIELD_CONTRACT_PREFIX}${JSON.stringify({
        schemaVersion: 1,
        suite: 'safe-v1',
        runStatus: 'harness-error',
        semanticStatus: 'not-compared',
        appFacingImplementation: 'hosanna-roku-web',
        provenance: {
          platform: AppUtils.getPlatform(),
        },
        nativeRoku: {
          available: false,
          implementation: 'not-applicable',
          suite: 'safe-v1',
          cases: [],
        },
        comparisons: [],
        cases: [],
        harnessError: errorMessage,
      })}`;
      console.error(`SG_FIELD_CONTRACT_V1_ERROR:${String(errorMessage)}`);
      this.runState = 'harness-error';
    }
  }

  private runPerformanceBaseline(): void {
    this.performanceRunState = 'running';
    try {
      const report = runSceneGraphPerformanceBaseline();
      this.performanceReportText =
        serializeSceneGraphPerformanceBaseline(report);
      console.info(`SG_PERFORMANCE_BASELINE_V1:${JSON.stringify(report)}`);
      this.performanceRunState = 'complete';
    } catch (error) {
      const errorMessage =
        (error as { message?: unknown })?.message ?? String(error);
      this.performanceReportText =
        `${SG_PERFORMANCE_BASELINE_PREFIX}${JSON.stringify({
          schemaVersion: 1,
          suite: 'scenegraph-baseline-v1',
          runStatus: 'harness-error',
          scenarios: [],
          harnessError: errorMessage,
        })}`;
      console.error(
        `SG_PERFORMANCE_BASELINE_V1_ERROR:${String(errorMessage)}`
      );
      this.performanceRunState = 'harness-error';
    }
  }

  private shouldAutoRun(field: string): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = (app?.launchArgs as Record<string, unknown> | undefined)
      ?.[field];
    return value === true || value === 'true' || value === '1';
  }
}
