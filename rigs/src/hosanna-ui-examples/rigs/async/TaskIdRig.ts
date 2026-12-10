// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TaskIdRigViewStruct, TaskIdRig } from '@hs-generated/hosanna-ui-examples/rigs/async/TaskIdRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TaskIdRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/TaskIdRig-generated-struct';
export { TaskIdRigViewStruct, TaskIdRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

import { BaseExampleScreenView } from '../BaseExampleScreen';
import { TaskIdRigCommands } from '@hs-generated-async/AsyncManagerCommands';

export interface TaskResult {
  taskId: string;
  commandId: string;
  status: string;
  taskPoolId?: string;
  actualTaskId?: string;
  duration?: number;
}

@view('TaskIdRig')
export class TaskIdRigView extends BaseExampleScreenView<TaskIdRigState> {

  @state loadingState = 'idle';
  @state results: Array<TaskResult> = [];
  @state loadCount = 0;

  private makeRequest(taskId: string, commandId: string, message?: string) {
    this.loadingState = 'loading';

    return this.dispatch<{ taskId: string; message: string; duration: number }>(
      //50 50 chance it's 5 seconds or 3 seconds
      TaskIdRigCommands.WaitRandomSeconds,
      { message: message || `Command ${commandId}` },
      undefined,
      taskId
    )
      .then<void>((response: { taskId: string; message: string; duration: number }) => {
        // Extract task pool ID from task ID (e.g., "analytics-1" -> "analytics")
        const taskPoolId = taskId.includes('-') ? taskId.split('-')[0] : taskId;
        const actualTaskId = response.taskId;

        const newResult: TaskResult = {
          taskId,
          commandId,
          status: `✅ Completed (${response.duration}ms)`,
          taskPoolId,
          actualTaskId,
          duration: response.duration
        };
        this.results = [newResult].concat(this.results);
        this.loadCount++;
        console.info('====LOADED COUNT:', this.loadCount);
        this.loadingState = this.loadCount == 5 ? 'loaded' : 'loading';
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .catch((reason: any): void => {
        const taskPoolId = taskId.includes('-') ? taskId.split('-')[0] : taskId;
        const newResult: TaskResult = {
          taskId,
          commandId,
          status: `❌ Error: ${reason}`,
          taskPoolId
        };
        this.results = this.results.concat([newResult]);
        this.loadingState = 'loaded';
        this.loadCount++;
        this.loadingState = this.loadCount == 5 ? 'loaded' : 'loading';
        console.info('====LOADED COUNT:', this.loadCount);
      });
  }

  private runAllRequests() {
    this.results = [];
    this.loadingState = 'loading';

    // Make requests to different task pools to test pooling
    const requests = [
      { taskId: 'default', commandId: 'cmd-1', message: 'Default pool command 1' },
      { taskId: 'analytics', commandId: 'cmd-2', message: 'Analytics pool command 1' },
      { taskId: 'analytics', commandId: 'cmd-3', message: 'Analytics pool command 2' },
      { taskId: 'storeOnly', commandId: 'cmd-4', message: 'StoreOnly pool command 1' },
      { taskId: 'default', commandId: 'cmd-5', message: 'Default pool command 2' },
    ];

    const promises = requests.map(req => this.makeRequest(req.taskId, req.commandId, req.message));

    Promise.all(promises).then(() => {
      this.loadingState = 'loaded';
    });
  }

  private testGetTaskId(taskId: string) {
    return this.dispatch<{ taskId: string; taskNodeId: string }>(
      TaskIdRigCommands.GetTaskId,
      undefined,
      undefined,
      taskId
    )
      .then<void>((response: { taskId: string; taskNodeId: string }) => {
        const taskPoolId = taskId.includes('-') ? taskId.split('-')[0] : taskId;
        const newResult: TaskResult = {
          taskId,
          commandId: 'GetTaskId',
          status: `✅ TaskId: ${response.taskId}, NodeId: ${response.taskNodeId}`,
          taskPoolId,
          actualTaskId: response.taskId
        };
        this.results = this.results.concat([newResult]);
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .catch((reason: any): void => {
        const taskPoolId = taskId.includes('-') ? taskId.split('-')[0] : taskId;
        const newResult: TaskResult = {
          taskId,
          commandId: 'GetTaskId',
          status: `❌ Error: ${reason}`,
          taskPoolId
        };
        this.results = this.results.concat([newResult]);
      });
  }

  private runDebugCommands() {
    this.results = [];
    this.loadingState = 'loading';

    // Test GetTaskId on different pools
    const debugRequests = [
      { taskId: 'default' },
      { taskId: 'analytics' },
      { taskId: 'storeOnly' },
    ];

    const promises = debugRequests.map(req => this.testGetTaskId(req.taskId));

    Promise.all(promises).then(() => {
      this.loadingState = 'loaded';
    });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Task ID Rig: Multiple Task Pools Demo'
        }),
        Spacer({
          height: 50
        }),
        Label({
          text: 'This rig demonstrates routing async commands to different task pools.\n' +
            'Each command specifies a taskId (default, analytics, storeOnly) and\n' +
            'will be routed to the corresponding task pool as configured in app.config.json.\n' +
            'Commands wait 5 seconds to test pooling behavior. Check the console logs\n' +
            'to see which task pool (taskId) each command executes on.',
          numLines: 6,
          width: 1000
        }),
        Spacer({
          height: 30
        }),
        HGroup([
          Button({
            text: 'Run All Commands',
            styleKey: 'controls.Button.primary',
            width: 250,
            height: 50
          }).isInitialFocus()
            .onClick(() => this.runAllRequests()),
          Button({
            text: 'Debug: Get Task IDs',
            styleKey: 'controls.Button.secondary',
            width: 250,
            height: 50
          })
            .onClick(() => this.runDebugCommands()),
        ]).itemSpacing(20),
        Spacer({
          height: 30
        }),
        Label({
          text: `State: ${this.loadingState} ${this.loadCount}`
        }),
        Spacer({
          height: 20
        }),
        Label({
          text: 'Results: ' + this.loadCount + ' loaded',
          styleKey: 'controls.Label.cellHeading'
        }),
        Spacer({
          height: 10
        }),
        Label({
          text: this.results.length === 0
            ? 'No results yet. Click a button to run commands.'
            : this.results.map((result) => {
              const pool = result.taskPoolId || result.taskId;
              const requested = result.taskId;
              const actual = result.actualTaskId || 'N/A';
              const command = result.commandId;
              const status = result.status;
              return `Pool: ${pool} | Requested: ${requested} | Actual: ${actual} | Command: ${command} | ${status}`;
            }).join('\n'),
          width: 1800,
          wrap: true
        })
      ])
    ];
  }
}
