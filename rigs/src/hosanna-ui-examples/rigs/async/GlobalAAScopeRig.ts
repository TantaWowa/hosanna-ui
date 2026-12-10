// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { GlobalAAScopeRigViewStruct, GlobalAAScopeRig } from '@hs-generated/hosanna-ui-examples/rigs/async/GlobalAAScopeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { GlobalAAScopeRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/GlobalAAScopeRig-generated-struct';
export { GlobalAAScopeRigViewStruct, GlobalAAScopeRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { TaskIdRigCommands } from '@hs-generated-async/AsyncManagerCommands';
import { GlobalAAScopeProbeResult } from './TaskIdRigCommands';

export interface ScopeProbeResultRow {
  label: string;
  status: string;
  detail: string;
}

@view('GlobalAAScopeRig')
export class GlobalAAScopeRigView extends BaseExampleScreenView<GlobalAAScopeRigState> {
  @state rows: ScopeProbeResultRow[] = [];
  @state runState = 'idle';
  @state runCount = 0;

  private ensureStringField(node: ISGNNode, fieldName: string): void {
    if (!node.hasField(fieldName)) {
      node.addField(fieldName, 'string', false);
    }
  }

  private readIOCValue(fieldName: string): string | undefined {
    try {
      return AppUtils.resolve<string>(fieldName, false);
    } catch {
      return undefined;
    }
  }

  private row(label: string, pass: boolean, detail: string): ScopeProbeResultRow {
    return {
      label,
      status: pass ? 'PASS' : 'FAIL',
      detail,
    };
  }

  private isTaskLocalValue(
    renderAfter: string | undefined,
    expectedRenderValue: string,
    taskBefore: string | undefined,
    taskAfter: string | undefined,
    taskValue: string
  ): boolean {
    return renderAfter === expectedRenderValue && taskBefore !== expectedRenderValue && taskAfter === taskValue;
  }

  private runProbe(): void {
    this.runState = 'running';
    this.runCount++;
    this.rows = [
      {
        label: 'Task boundary probe',
        status: 'RUNNING',
        detail: `Run ${this.runCount}`,
      },
    ];

    const fieldName = 'scopeProbeValue';
    const renderAAValue = `render-aa-${this.runCount}`;
    const renderIOCValue = `render-ioc-${this.runCount}`;
    const renderGlobalValue = `render-global-${this.runCount}`;
    const renderSceneValue = `render-scene-${this.runCount}`;
    const firstTaskValue = `task-first-${this.runCount}`;
    const secondTaskValue = `task-second-${this.runCount}`;
    const renderAAValueAfterCallback = `render-aa-callback-${this.runCount}`;
    const renderIOCValueAfterCallback = `render-ioc-callback-${this.runCount}`;
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    const globalNode = globalAA.global as ISGNNode | undefined;
    const sceneNode = globalAA.scene as ISGNNode | undefined;

    if (!globalNode || !sceneNode) {
      this.rows = [this.row('Setup', false, `global=${String(!!globalNode)} scene=${String(!!sceneNode)}`)];
      this.runState = 'failed';
      return;
    }

    globalAA[fieldName] = renderAAValue;
    AppUtils.register(fieldName, renderIOCValue);
    this.ensureStringField(globalNode, fieldName);
    globalNode.setField(fieldName, renderGlobalValue);
    this.ensureStringField(sceneNode, fieldName);
    sceneNode.setField(fieldName, renderSceneValue);

    this.dispatch<GlobalAAScopeProbeResult>(
      TaskIdRigCommands.ProbeGlobalAAScope,
      { fieldName, taskValue: firstTaskValue }
    ).then<void>((firstResponse) => {
      globalAA[fieldName] = renderAAValueAfterCallback;
      AppUtils.register(fieldName, renderIOCValueAfterCallback);

      this.dispatch<GlobalAAScopeProbeResult>(
        TaskIdRigCommands.ProbeGlobalAAScope,
        { fieldName, taskValue: secondTaskValue }
      ).then<void>((secondResponse) => {
        const renderAAAfter = (GetGlobalAA() as Record<string, unknown>)[fieldName] as string | undefined;
        const renderIOCAfter = this.readIOCValue(fieldName);
        const globalAfter = globalNode.getField<string>(fieldName);
        const sceneAfter = sceneNode.getField<string>(fieldName);

        const rows = [
          this.row(
            'First dispatch GlobalAA is task-local',
            firstResponse.taskAAValueBefore !== renderAAValue
            && firstResponse.taskAAValueAfter === firstTaskValue,
            `renderSeed=${renderAAValue} taskBefore=${String(firstResponse.taskAAValueBefore)} taskAfter=${String(firstResponse.taskAAValueAfter)}`
          ),
          this.row(
            'First dispatch IoC is task-local',
            firstResponse.taskIOCValueBefore !== renderIOCValue
            && firstResponse.taskIOCValueAfter === firstTaskValue,
            `renderSeed=${renderIOCValue} taskBefore=${String(firstResponse.taskIOCValueBefore)} taskAfter=${String(firstResponse.taskIOCValueAfter)}`
          ),
          this.row(
            'Render callback GlobalAA stayed render-only',
            this.isTaskLocalValue(
              renderAAAfter,
              renderAAValueAfterCallback,
              secondResponse.taskAAValueBefore,
              secondResponse.taskAAValueAfter,
              secondTaskValue
            ) && secondResponse.taskAAValueBefore === firstTaskValue,
            `render=${String(renderAAAfter)} secondTaskBefore=${String(secondResponse.taskAAValueBefore)} secondTaskAfter=${String(secondResponse.taskAAValueAfter)}`
          ),
          this.row(
            'Render callback IoC stayed render-only',
            this.isTaskLocalValue(
              renderIOCAfter,
              renderIOCValueAfterCallback,
              secondResponse.taskIOCValueBefore,
              secondResponse.taskIOCValueAfter,
              secondTaskValue
            ) && secondResponse.taskIOCValueBefore === firstTaskValue,
            `render=${String(renderIOCAfter)} secondTaskBefore=${String(secondResponse.taskIOCValueBefore)} secondTaskAfter=${String(secondResponse.taskIOCValueAfter)}`
          ),
          this.row(
            'Second dispatch reused task-local state',
            firstResponse.taskId === secondResponse.taskId
            && secondResponse.taskAAValueBefore === firstTaskValue
            && secondResponse.taskIOCValueBefore === firstTaskValue,
            `firstTask=${firstResponse.taskId} secondTask=${secondResponse.taskId}`
          ),
          this.row(
            'm.global field is shared',
            firstResponse.globalValueFromRender === renderGlobalValue
            && secondResponse.globalValueFromRender === `${firstTaskValue}:global`
            && secondResponse.globalValueAfterTask === `${secondTaskValue}:global`
            && globalAfter === secondResponse.globalValueAfterTask,
            `firstSaw=${firstResponse.globalValueFromRender} secondSaw=${secondResponse.globalValueFromRender} renderAfter=${globalAfter}`
          ),
          this.row(
            'scene field is shared',
            firstResponse.sceneValueFromRender === renderSceneValue
            && secondResponse.sceneValueFromRender === `${firstTaskValue}:scene`
            && secondResponse.sceneValueAfterTask === `${secondTaskValue}:scene`
            && sceneAfter === secondResponse.sceneValueAfterTask,
            `firstSaw=${firstResponse.sceneValueFromRender} secondSaw=${secondResponse.sceneValueFromRender} renderAfter=${sceneAfter}`
          ),
        ];

        this.rows = rows;
        this.runState = rows.every((result) => result.status === 'PASS') ? 'passed' : 'failed';
      })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .catch((reason: any): void => {
          this.rows = [this.row('Second task command', false, String(reason))];
          this.runState = 'failed';
        });
    })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .catch((reason: any): void => {
        this.rows = [this.row('Task command', false, String(reason))];
        this.runState = 'failed';
      });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Task Boundary Rig',
          styleKey: 'controls.Label.cellHeading',
        }),
        Spacer({ height: 24 }),
        Label({
          text: `State: ${this.runState}`,
          width: 1000,
        }),
        Spacer({ height: 20 }),
        HGroup([
          Button({
            id: 'runTaskBoundaryProbe',
            text: 'Run Boundary Probe',
            styleKey: 'controls.Button.primary',
            width: 260,
            height: 50,
          }).isInitialFocus().onClick(() => this.runProbe()),
        ]),
        Spacer({ height: 28 }),
        ...this.rows.map((result) => VGroup([
          Label({
            text: `${result.status} - ${result.label}`,
            width: 1400,
          }),
          Label({
            text: result.detail,
            width: 1400,
            numLines: 2,
          }),
          Spacer({ height: 14 }),
        ])),
      ]),
    ];
  }
}
