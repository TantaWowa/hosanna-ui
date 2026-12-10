import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { commandCategory, AbstractAsyncHandler, command } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface GlobalAAScopeProbeArgs {
  fieldName: string;
  taskValue: string;
}

export interface GlobalAAScopeProbeResult {
  taskId: string;
  fieldName: string;
  taskAAValueBefore?: string;
  taskAAValueAfter?: string;
  taskIOCValueBefore?: string;
  taskIOCValueAfter?: string;
  globalValueFromRender?: string;
  globalValueAfterTask?: string;
  sceneValueFromRender?: string;
  sceneValueAfterTask?: string;
}

/**
 * TaskIdRigCommands provides async command handlers for testing task pooling.
 *
 * @remarks
 * - Commands use setTimeout to simulate async operations without HTTP requests.
 * - Useful for testing task pool routing and command queuing.
 * - Includes debug methods to inspect the current task ID.
 */
@commandCategory('TaskIdRigCommands')
export class TaskIdRigCommands extends AbstractAsyncHandler {
  /**
   * Waits for 5 seconds before completing the command.
   * Useful for testing task pooling and command queuing.
   * @param command The async command.
   */
  @command('Wait5Seconds')
  wait5Seconds(command: IAsyncCommand<{ message?: string }>) {
    const message = command.args?.message || 'Waited 5 seconds';
    const taskId = this.manager.taskId;

    console.info(`[TaskIdRigCommands] Wait5Seconds started on taskId: ${taskId}, commandId: ${command.id}`);

    setTimeout(() => {
      console.info(`[TaskIdRigCommands] Wait5Seconds completed on taskId: ${taskId}, commandId: ${command.id}`);
      this.complete({
        id: command.id,
        data: {
          taskId,
          message,
          duration: 5000,
        },
        state: AsyncCommandState.Completed,
      });
    }, 5000);
  }
  /**
   * Waits for random seconds before completing the command.
   * Useful for testing task pooling and command queuing.
   * @param command The async command.
   */
  @command('WaitRandomSeconds')
  waitRandomSeconds(command: IAsyncCommand<{ message?: string }>) {
    const message = command.args?.message || 'Waited random seconds';
    const taskId = this.manager.taskId;
    const startTime = HsDate.now();
    // Random duration between 1-8 seconds (1000-8000ms)
    const duration = Math.random() * 7000 + 1000;

    // hs:disable-next-line HS-1105
    console.info(`[TaskIdRigCommands] WaitRandomSeconds started at ${new HsDate().toISOString()} on taskId: ${taskId}, commandId: ${command.id}, will wait: ${duration.toFixed(2)}ms`);

    setTimeout(() => {
      const actualDuration = HsDate.now() - startTime;
      console.info(`[TaskIdRigCommands] WaitRandomSeconds completed at ${new HsDate().toISOString()} on taskId: ${taskId}, commandId: ${command.id}, actualDuration: ${actualDuration}ms`);
      this.complete({
        id: command.id,
        data: {
          taskId,
          message,
          duration: actualDuration,
        },
        state: AsyncCommandState.Completed,
      });
    }, duration);
  }

  /**
   * Waits for 3 seconds before completing the command.
   * Useful for testing task pooling with different durations.
   * @param command The async command.
   */
  @command('Wait3Seconds')
  wait3Seconds(command: IAsyncCommand<{ message?: string }>) {
    const message = command.args?.message || 'Waited 3 seconds';
    const taskId = this.manager.taskId;

    console.info(`[TaskIdRigCommands] Wait3Seconds started on taskId: ${taskId}, commandId: ${command.id}`);

    setTimeout(() => {
      console.info(`[TaskIdRigCommands] Wait3Seconds completed on taskId: ${taskId}, commandId: ${command.id}`);
      this.complete({
        id: command.id,
        data: {
          taskId,
          message,
          duration: 3000,
        },
        state: AsyncCommandState.Completed,
      });
    }, 3000);
  }

  /**
   * Debug method that immediately returns the current task ID.
   * Useful for verifying task pool routing.
   * @param command The async command.
   */
  @command('GetTaskId')
  getTaskId(command: IAsyncCommand<void>) {
    const taskId = this.manager.taskId;

    console.info(`[TaskIdRigCommands] GetTaskId called on taskId: ${taskId}, commandId: ${command.id}`);

    this.complete({
      id: command.id,
      data: {
        taskId,
        taskNodeId: this.manager.taskNode.id,
      },
      state: AsyncCommandState.Completed,
    });
  }

  /**
   * Debug method that returns task pool information.
   * @param command The async command.
   */
  @command('GetTaskInfo')
  getTaskInfo(command: IAsyncCommand<void>) {
    const taskId = this.manager.taskId;
    const taskNode = this.manager.taskNode;

    console.info(`[TaskIdRigCommands] GetTaskInfo called on taskId: ${taskId}, commandId: ${command.id}`);

    this.complete({
      id: command.id,
      data: {
        taskId,
        taskNodeId: taskNode.id,
        taskNodeType: taskNode.subtype(),
      },
      state: AsyncCommandState.Completed,
    });
  }

  @command('ProbeGlobalAAScope')
  probeGlobalAAScope(command: IAsyncCommand<GlobalAAScopeProbeArgs>) {
    const fieldName = command.args?.fieldName ?? 'scopeProbeValue';
    const taskValue = command.args?.taskValue ?? 'task-value';
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    const globalNode = globalAA.global as ISGNNode | undefined;
    const sceneNode = globalAA.scene as ISGNNode | undefined;
    const taskAAValueBefore = globalAA[fieldName] as string | undefined;
    const taskIOCValueBefore = this.readIOCValue(fieldName);
    const globalValueFromRender = globalNode?.getField<string>(fieldName);
    const sceneValueFromRender = sceneNode?.getField<string>(fieldName);

    globalAA[fieldName] = taskValue;
    AppUtils.register(fieldName, taskValue);
    this.ensureStringField(globalNode, fieldName);
    this.ensureStringField(sceneNode, fieldName);
    globalNode?.setField(fieldName, `${taskValue}:global`);
    sceneNode?.setField(fieldName, `${taskValue}:scene`);

    this.complete({
      id: command.id,
      data: {
        taskId: this.manager.taskId,
        fieldName,
        taskAAValueBefore,
        taskAAValueAfter: globalAA[fieldName] as string | undefined,
        taskIOCValueBefore,
        taskIOCValueAfter: this.readIOCValue(fieldName),
        globalValueFromRender,
        globalValueAfterTask: globalNode?.getField<string>(fieldName),
        sceneValueFromRender,
        sceneValueAfterTask: sceneNode?.getField<string>(fieldName),
      } satisfies GlobalAAScopeProbeResult,
      state: AsyncCommandState.Completed,
    });
  }

  private readIOCValue(fieldName: string): string | undefined {
    try {
      return AppUtils.resolve<string>(fieldName, false);
    } catch {
      return undefined;
    }
  }

  private ensureStringField(node: ISGNNode | undefined, fieldName: string): void {
    if (node && !node.hasField(fieldName)) {
      node.addField(fieldName, 'string', false);
    }
  }
}
