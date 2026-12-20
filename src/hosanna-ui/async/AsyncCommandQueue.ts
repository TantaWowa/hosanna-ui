import { AsyncCommand, type AsyncCommandEventCallback, IAsyncCommand, IAsyncEvent, AsyncCommandState } from './AsyncApi';
import { AsyncEventType } from './AsyncApi';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IROSGNodeEvent, ISGNTask, TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsInternalCommand, ISystemDeviceInfoEventData, ISystemEvent } from '../hosanna-api';
import type { IHosannaCurrentDesignResolution } from '../lib/HosannaDeviceUpdateManager';
import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';

/**
 * AsyncCommandQueue manages a single task pool's queue, tasks, and command lifecycle.
 *
 * @remarks
 * - Each queue manages one task pool (e.g., "default", "analytics", "storeOnly")
 * - Handles command queueing, cancellation, pausing, resuming, and completion for its pool
 * - Uses round-robin scheduling to distribute commands across tasks in the pool
 */
export class AsyncCommandQueue {
  /** Identifier for this task pool (e.g., "default", "analytics"). */
  taskPoolId: string;

  /** Pool of ISGNTask worker tasks for this queue. */
  private tasks: ISGNTask[] = [];

  /** Tasks whose command observers are installed and ready to receive work. */
  private readyTaskIds: Map<string, boolean> = new Map();

  /** Queue of pending AsyncCommand instances. */
  private commandQueue: AsyncCommand[] = [];

  /** Map of running commands by their unique ID. */
  private runningCommandsById: Map<string, AsyncCommand> = new Map();

  /** Map of paused commands by their unique ID. */
  private pausedCommandsById: Map<string, AsyncCommand> = new Map();

  /** Index for round-robin task assignment. */
  private taskRoundRobinIndex = 0;

  /** Sequence used to make internal broadcast commands distinct for SG field observers. */
  private internalBroadcastSequence = 0;

  /**
   * Constructs a new AsyncCommandQueue for a specific task pool.
   * @param taskPoolId The identifier for this task pool.
   */
  constructor(taskPoolId: string, private uiTimers?: TimerService) {
    this.taskPoolId = taskPoolId;
    console.info(`Created AsyncCommandQueue for task pool: ${taskPoolId}`);
  }

  /**
   * Creates the specified number of ISGNTask workers for this queue.
   * @param count Number of tasks to create.
   */
  createTasks(count: number) {
    console.info(`[AsyncCommandQueue:${this.taskPoolId}] Creating ${count} task(s)...`);
    const platform = AppUtils.getPlatform();
    console.info(`[AsyncCommandQueue:${this.taskPoolId}] Platform detected: ${platform}`);

    for (let i = 0; i < count; i++) {
      let task!: ISGNTask;

      if (platform === PlatformType.Web || platform === PlatformType.Roku) {
        console.info(`[AsyncCommandQueue:${this.taskPoolId}] Creating AsyncManagerTask for platform: ${platform}`);
        try {
          task = CreateObject<ISGNTask>('roSGNode', 'AsyncManagerTask');
          console.info(`[AsyncCommandQueue:${this.taskPoolId}] ✅ Successfully created AsyncManagerTask instance:`, task);
        } catch (error) {
          console.error(`[AsyncCommandQueue:${this.taskPoolId}] ❌ Failed to create AsyncManagerTask:`, error);
          throw error;
        }
      } else {
        console.error(`[AsyncCommandQueue:${this.taskPoolId}] ❌ Platform not supported: ${platform}`);
        throw new Error(`Platform ${platform} is not supported for AsyncCommandQueue`);
      }

      if (!task) {
        console.error(`[AsyncCommandQueue:${this.taskPoolId}] ❌ Task is undefined/null after creation attempt`);
        throw new Error('Failed to create AsyncManagerTask - task is undefined');
      }

      // Task IDs follow format: "{taskPoolId}-{index}" (e.g., "analytics-1", "analytics-2")
      task.id = `${this.taskPoolId}-${i}`;
      console.info(`[AsyncCommandQueue:${this.taskPoolId}] Setting task ${task.id} to run.`);
      task.functionName = 'HosannaTask_execute';
      task.observeFieldScoped('event', this.onTaskEvent.bind(this));
      this.tasks.push(task);
      try {
        task.control = TaskControl.Run;
      } catch (error) {
        this.tasks.pop();
        this.readyTaskIds.delete(task.id);
        task.unobserveFieldScoped('event');
        throw error;
      }
      console.info(`[AsyncCommandQueue:${this.taskPoolId}] Task ${task.id} configured - functionName: ${task.functionName}, control: ${task.control}`);

      console.info(`[AsyncCommandQueue:${this.taskPoolId}] ✅ Task ${task.id} added to tasks array (total: ${this.tasks.length})`);
    }

    console.info(`[AsyncCommandQueue:${this.taskPoolId}] ✅ Created ${this.tasks.length} task(s) successfully`);
  }

  /**
   * Handles a new AsyncCommand by adding it to the queue and marking it as pending.
   * @param command The AsyncCommand to handle.
   */
  handleCommand(command: AsyncCommand) {
    command.state = AsyncCommandState.Pending;
    this.commandQueue.push(command);
    this.uiTimers?.frameClock?.requestFrame();
  }

  /**
   * Cancels a command by removing it from the queue or sending a cancel command to its task.
   * @param command The AsyncCommand to cancel.
   */
  cancelCommand(command: AsyncCommand) {
    // Pending also covers the current frame's snapshot during a synchronous
    // completion. Detach before a Task or promise callback can run again.
    if (command.state !== AsyncCommandState.Pending && !this.runningCommandsById.has(command.id) &&
        !this.pausedCommandsById.has(command.id)) return;
    const task = command.assignedTask;
    this.cancelPendingCommand(command);
    this.runningCommandsById.delete(command.id);
    this.pausedCommandsById.delete(command.id);
    command.state = AsyncCommandState.Cancelled;
    command.assignedTask = undefined;
    command.callback = undefined;
    try {
      if (task) {
        const cancel: IAsyncCommand<unknown> = { id: command.id, scope: HsInternalCommand.AsyncCancel, handler: '' };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (task as any).command = cancel;
      }
    } finally {
      if (command.promise) command.promise.reject(new Error(`Task command ${command.command} cancelled`));
    }
  }

  /**
   * Pauses a running command, moving it to the paused map.
   * @param command The AsyncCommand to pause.
   */
  pauseCommand(command: AsyncCommand) {
    this.runningCommandsById.delete(command.id);
    this.pausedCommandsById.set(command.id, command);
    console.info(`[AsyncCommandQueue:${this.taskPoolId}] Command ${command.id} paused.`);
  }

  /**
   * Resumes a paused command, returning it to the queue.
   * @param command The AsyncCommand to resume.
   */
  resumeCommand(command: AsyncCommand) {
    if (this.pausedCommandsById.has(command.id)) {
      this.pausedCommandsById.delete(command.id);
      this.handleCommand(command); // Reassign the command
      console.info(`[AsyncCommandQueue:${this.taskPoolId}] Command ${command.id} resumed.`);
    }
  }

  /**
   * Processes the command queue, dispatching all pending commands to tasks.
   */
  processCommandQueue() {
    // A Roku task can start after render-side work is queued. Keep commands here
    // until observers exist, so device broadcasts cannot overwrite pending work.
    if (this.readyTaskIds.size < this.tasks.length) {
      return;
    }
    if (this.commandQueue.length > 0) {
      const commandsToProcess = [...this.commandQueue]; // Copy array before clearing
      this.commandQueue = [];
      for (const command of commandsToProcess) {
        if (command.state !== AsyncCommandState.Cancelled) this.dispatchCommand(command);
      }
    }
  }

  /**
   * Gets the number of tasks in this queue's pool.
   * @returns The number of tasks.
   */
  getTaskCount(): number {
    return this.tasks.length;
  }

  /**
   * Gets all tasks in this queue's pool.
   * @returns Array of tasks.
   */
  getTasks(): ISGNTask[] {
    return [...this.tasks];
  }

  /**
   * Applies a roDeviceInfoEvent update to every task in this pool.
   * @param event The device info event to broadcast.
   */
  broadcastSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): void {
    this.broadcastInternalCommand(HsInternalCommand.SystemDeviceInfoEvent, { event });
  }

  /**
   * Applies a currentDesignResolution transaction to every task in this pool.
   * @param update The design resolution update to broadcast.
   */
  broadcastCurrentDesignResolution(update: IHosannaCurrentDesignResolution | undefined): void {
    this.broadcastInternalCommand(HsInternalCommand.CurrentDesignResolutionChanged, { update });
  }

  /**
   * Applies the latest render-side device state snapshot to every task in this pool.
   * @param event The last device info event, if one has been seen.
   * @param update The last design resolution update, if one has been seen.
   * @param hasCurrentDesignResolution Whether a design resolution transaction has been seen.
   */
  broadcastDeviceUpdateSnapshot(
    event: ISystemEvent<ISystemDeviceInfoEventData> | undefined,
    update: IHosannaCurrentDesignResolution | undefined,
    hasCurrentDesignResolution: boolean
  ): void {
    this.broadcastInternalCommand(HsInternalCommand.DeviceUpdateSnapshot, {
      event,
      update,
      hasCurrentDesignResolution,
    });
  }

  /*******************************************************************
   * Private Methods
   *******************************************************************/

  /**
   * Sends an internal command directly to every task without entering the work queue.
   * @param scope The internal command scope.
   * @param args The payload to apply task-side.
   */
  private broadcastInternalCommand(scope: HsInternalCommand, args: unknown): void {
    for (const task of this.tasks) {
      this.internalBroadcastSequence += 1;
      const command: IAsyncCommand<unknown> = {
        id: `${this.taskPoolId}-internal-${this.internalBroadcastSequence}`,
        scope,
        handler: '',
        taskId: this.taskPoolId,
        args,
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (task as any).command = command;
    }
  }

  /**
   * Removes a pending command from the queue if present.
   * @param command The AsyncCommand to remove.
   * @returns True if the command was removed, false otherwise.
   */
  private cancelPendingCommand(command: AsyncCommand) {
    const index = this.commandQueue.findIndex((cmd) => cmd.id === command.id);
    if (index >= 0) {
      console.info(`[AsyncCommandQueue:${this.taskPoolId}] Command ${command.id} removed from pending queue.`);
      this.commandQueue.splice(index, 1);
      return true;
    }
    return false;
  }

  /**
   * Dispatches a command to the next available task.
   * @param command The AsyncCommand to dispatch.
   */
  private dispatchCommand(command: AsyncCommand) {
    if (this.tasks.length === 0) {
      command.state = AsyncCommandState.Failed;
      command.callback = undefined;
      console.error(`[AsyncCommandQueue:${this.taskPoolId}] No tasks available to dispatch command ${command.id} - rejecting promise`);
      // Reject the promise to prevent it from hanging forever
      if (command.promise) {
        command.promise.reject(new Error(`No tasks available in task pool "${this.taskPoolId}" to execute command ${command.id}`));
      } else {
        console.error(`[AsyncCommandQueue:${this.taskPoolId}] Command ${command.id} has no promise to reject!`);
      }
      // Remove from running commands if it was added
      this.runningCommandsById.delete(command.id);
      return;
    }

    const handlingTask = this.getNextFreeTask();
    const taskCommand = this.getTaskCommand(command, handlingTask);

    // Store the command in the running commands map
    command.state = AsyncCommandState.Running;
    this.runningCommandsById.set(command.id, command);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (handlingTask as any).command = taskCommand;
  }

  /**
   * Prepares the task command object and assigns the command to a task.
   * @param command The AsyncCommand to assign.
   * @param task The ISGNTask to assign to.
   * @returns The task command object.
   */
  private getTaskCommand(command: AsyncCommand, task: ISGNTask): IAsyncCommand<unknown> {
    const taskCommand = command.getTaskCommand();
    taskCommand.handler = command._handler;
    command.assignedTask = task;
    console.info(`[AsyncCommandQueue:${this.taskPoolId}] Command ${command.id} assigned to task ${task.id}`);
    return taskCommand;
  }

  /**
   * Gets the next available task using round-robin scheduling.
   * @returns The next ISGNTask.
   */
  private getNextFreeTask(): ISGNTask {
    this.taskRoundRobinIndex = (this.taskRoundRobinIndex + 1) % this.tasks.length;
    return this.tasks[this.taskRoundRobinIndex];
  }

  /**
   * Observer callback for task events. Handles command completion, failure, or cancellation.
   * @param event The task event containing the async event data.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private onTaskEvent(event: IROSGNodeEvent<IAsyncEvent<any>>) {
    this.uiTimers?.frameClock?.requestFrame();
    const asyncEvent = event.getData();
    if (asyncEvent.type === AsyncEventType.TaskReady) {
      if (this.tasks.some(task => task.id === asyncEvent.id)) {
        this.readyTaskIds.set(asyncEvent.id, true);
      }
      return;
    }
    const commandId = asyncEvent.id;
    const command = this.runningCommandsById.get(commandId);

    if (command) {
      const state = asyncEvent.state;
      if (state !== AsyncCommandState.Completed && state !== AsyncCommandState.Failed &&
          state !== AsyncCommandState.Cancelled && state !== AsyncCommandState.Terminated) {
        if (command.callback) command.callback(asyncEvent);
        return;
      }

      this.runningCommandsById.delete(commandId);
      command.state = state;
      command.assignedTask = undefined;
      const callback: AsyncCommandEventCallback | undefined = command.callback;
      command.callback = undefined;
      try {
        if (callback) callback(asyncEvent);
      } finally {
        if (state === AsyncCommandState.Completed) command.promise!.resolve(asyncEvent.data);
        else command.promise!.reject(asyncEvent.data);
      }
    } else {
      console.warn(`[AsyncCommandQueue:${this.taskPoolId}] No command found with id: ${commandId} in running commands map`);
    }
  }
}
