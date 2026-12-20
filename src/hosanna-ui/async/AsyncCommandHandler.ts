import { AsyncCommand, IAsyncCommandHandler, ITaskConfigJson, ITickable } from './AsyncApi';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { AsyncCommandQueue } from './AsyncCommandQueue';
import type { ISystemDeviceInfoEventData, ISystemEvent } from '../hosanna-api';
import type { IHosannaCurrentDesignResolution } from '../lib/HosannaDeviceUpdateManager';

/**
 * AsyncCommandHandler manages multiple task pools, each with its own AsyncCommandQueue.
 *
 * @remarks
 * - Distributes commands to appropriate task pools based on command.taskId
 * - Creates and manages multiple AsyncCommandQueue instances (one per task pool)
 * - Handles command routing, cancellation, pausing, resuming, and completion
 * - Integrates with a timer service for periodic queue processing
 * - Implements ITickable for frame-based updates
 */
export class AsyncCommandHandler implements IAsyncCommandHandler, ITickable {

  /** Injected timer service for scheduling ticks. */
  @inject({ eager: true }) protected timerService!: TimerService;

  /** Map of command queues by task pool ID. */
  private commandQueuesByTaskId: Map<string, AsyncCommandQueue> = new Map();

  /** Last device-info event seen before or after task creation, replayed into new task pools. */
  private lastSystemDeviceInfoEvent?: ISystemEvent<ISystemDeviceInfoEventData>;

  /** Last design-resolution transaction seen before or after task creation, replayed into new task pools. */
  private lastCurrentDesignResolution?: IHosannaCurrentDesignResolution;

  /** Tracks whether lastCurrentDesignResolution has been intentionally set, including undefined. */
  private hasCurrentDesignResolution = false;

  /** Handler identifier. */
  id = 'AsyncCommandHandler';
  // The UI queue requests a frame on work, instead of keeping the display awake.
  readonly ticksOnDemand = true;

  /**
   * Constructs a new AsyncCommandHandler.
   */
  constructor() {
    console.info('Created AsyncCommandHandler');
  }

  /*******************************************************************
   * Initialization
   *******************************************************************/

  /**
   * Starts the handler and creates task pools based on configuration.
   * @param taskConfig Task pool configuration mapping pool IDs to task counts.
   */
  start(taskConfig: ITaskConfigJson) {
    this.createTaskPools(taskConfig);
    this.timerService.registerTickable(this);
  }

  /**
   * Creates task pools based on configuration, one AsyncCommandQueue per pool.
   * @param taskConfig Task pool configuration mapping pool IDs to task counts.
   */
  createTaskPools(taskConfig: ITaskConfigJson) {
    console.info('[AsyncCommandHandler] Creating task pools from config:', taskConfig);
    console.info('[AsyncCommandHandler] Config type:', typeof taskConfig, 'isArray:', Array.isArray(taskConfig));
    console.info('[AsyncCommandHandler] Config keys:', Object.keys(taskConfig || {}));

    // Validate taskConfig
    if (!taskConfig || typeof taskConfig !== 'object' || Array.isArray(taskConfig)) {
      console.error('[AsyncCommandHandler] ❌ Invalid taskConfig, using default: { default: 1 }');
      taskConfig = { default: 1 };
    }

    // Ensure default pool exists
    if (!taskConfig['default'] || typeof taskConfig['default'] !== 'number' || taskConfig['default'] <= 0) {
      console.warn('[AsyncCommandHandler] No valid "default" pool found in config, adding default pool with 1 task');
      taskConfig['default'] = 1;
    }

    // Create a queue for each task pool
    for (const [taskPoolId, taskCount] of Object.entries(taskConfig)) {
      // hs:disable-next-line HS-1105
      // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
      const count = typeof taskCount === 'number' ? taskCount : parseInt(String(taskCount), 10);

      if (isNaN(count) || count <= 0) {
        console.warn(`[AsyncCommandHandler] Skipping task pool "${taskPoolId}" with invalid count: ${taskCount} (parsed as ${count})`);
        continue;
      }

      const queue = new AsyncCommandQueue(taskPoolId, this.timerService);
      try {
        queue.createTasks(count);
        this.commandQueuesByTaskId.set(taskPoolId, queue);
        console.info(`[AsyncCommandHandler] ✅ Created task pool "${taskPoolId}" with ${count} task(s)`);
      } catch (error) {
        console.error(`[AsyncCommandHandler] ❌ Failed to create tasks for pool "${taskPoolId}":`, error);
        // Still add the queue even if task creation failed - commands can be queued but won't execute until tasks are created
        this.commandQueuesByTaskId.set(taskPoolId, queue);
        console.warn(`[AsyncCommandHandler] ⚠️ Added queue "${taskPoolId}" without tasks - commands will queue but won't execute`);
      }
    }

    // CRITICAL: Ensure default queue exists even if creation failed
    if (!this.commandQueuesByTaskId.has('default')) {
      console.error('[AsyncCommandHandler] ❌ CRITICAL: Default queue was not created! Creating empty queue as fallback');
      const defaultQueue = new AsyncCommandQueue('default', this.timerService);
      this.commandQueuesByTaskId.set('default', defaultQueue);
      console.warn('[AsyncCommandHandler] ⚠️ Created fallback default queue (no tasks)');
    }

    console.info(`[AsyncCommandHandler] ✅ Created ${this.commandQueuesByTaskId.size} task pool(s) successfully`);
    console.info(`[AsyncCommandHandler] Queue IDs:`, Array.from(this.commandQueuesByTaskId.keys()));

    this.replayDeviceUpdatesToTasks();

    // Process any commands that were queued before the handler was initialized
    this.processPreInitQueuedCommands();
  }

  /**
   * Processes commands that were queued before the handler was initialized.
   */
  private processPreInitQueuedCommands() {
    try {
      const globalAA = GetGlobalAA();
      if (!globalAA.__hs_pre_init_commands) {
        return;
      }

      const queuedCommands = globalAA.__hs_pre_init_commands as AsyncCommand[];
      if (!Array.isArray(queuedCommands) || queuedCommands.length === 0) {
        return;
      }

      const count = queuedCommands.length;
      console.info(`[AsyncCommandHandler] Processing ${count} pre-init queued command(s)`);

      // Process each queued command
      for (const command of queuedCommands) {
        try {
          this.handleCommand(command);
        } catch (error) {
          console.error(`[AsyncCommandHandler] Failed to process queued command ${command.id}:`, error);
          // Reject the promise to prevent it from hanging forever
          if (command.promise) {
            command.promise.reject(error instanceof Error ? error : new Error(String(error)));
          }
          // Continue processing remaining commands
        }
      }

      // Clear the queue after processing
      globalAA.__hs_pre_init_commands = [];
      console.info(`[AsyncCommandHandler] ✅ Processed ${count} pre-init queued command(s)`);
    } catch (error) {
      console.error('[AsyncCommandHandler] Error processing pre-init queued commands:', error);
    }
  }

  /*******************************************************************
   * Public API
   *******************************************************************/

  /** Strict callers can check a named pool without changing legacy fallback routing. */
  hasTaskPool(taskId: string): boolean {
    return this.commandQueuesByTaskId.has(taskId);
  }

  /**
   * Handles a new AsyncCommand by routing it to the appropriate task pool queue.
   * @param command The AsyncCommand to handle.
   */
  handleCommand(command: AsyncCommand) {
    const taskId = command.taskId || 'default';
    const queue = this.commandQueuesByTaskId.get(taskId);

    if (!queue) {
      console.warn(`[AsyncCommandHandler] No queue found for taskId "${taskId}", routing to default pool`);
      const defaultQueue = this.commandQueuesByTaskId.get('default');
      if (defaultQueue) {
        defaultQueue.handleCommand(command);
      } else {
        console.error(`[AsyncCommandHandler] No default queue available for command ${command.id} - rejecting promise`);
        // Reject the promise to prevent it from hanging forever
        if (command.promise) {
          command.promise.reject(new Error(`No queue available for taskId "${taskId}" and no default queue found`));
        }
      }
      return;
    }

    queue.handleCommand(command);
  }

  /**
   * Cancels a command by routing to the appropriate queue.
   * @param command The AsyncCommand to cancel.
   */
  cancelCommand(command: AsyncCommand) {
    const taskId = command.taskId || 'default';
    const queue = this.commandQueuesByTaskId.get(taskId);

    if (!queue) {
      console.warn(`[AsyncCommandHandler] No queue found for taskId "${taskId}" when cancelling command ${command.id}`);
      return;
    }

    queue.cancelCommand(command);
  }

  /**
   * Broadcasts a roDeviceInfoEvent update to every task queue.
   * @param event The device info event to apply in task IoC containers.
   */
  broadcastSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): void {
    this.lastSystemDeviceInfoEvent = event;
    for (const queue of this.commandQueuesByTaskId.values()) {
      queue.broadcastSystemDeviceInfoEvent(event);
    }
  }

  /**
   * Broadcasts a currentDesignResolution transaction to every task queue.
   * @param update The design resolution update to apply in task IoC containers.
   */
  broadcastCurrentDesignResolution(update: IHosannaCurrentDesignResolution | undefined): void {
    this.lastCurrentDesignResolution = update;
    this.hasCurrentDesignResolution = true;
    for (const queue of this.commandQueuesByTaskId.values()) {
      queue.broadcastCurrentDesignResolution(update);
    }
  }

  /**
   * Pauses a running command by routing to the appropriate queue.
   * @param command The AsyncCommand to pause.
   */
  pauseCommand(command: AsyncCommand) {
    const taskId = command.taskId || 'default';
    const queue = this.commandQueuesByTaskId.get(taskId);

    if (!queue) {
      console.warn(`[AsyncCommandHandler] No queue found for taskId "${taskId}" when pausing command ${command.id}`);
      return;
    }

    queue.pauseCommand(command);
  }

  /**
   * Resumes a paused command by routing to the appropriate queue.
   * @param command The AsyncCommand to resume.
   */
  resumeCommand(command: AsyncCommand) {
    const taskId = command.taskId || 'default';
    const queue = this.commandQueuesByTaskId.get(taskId);

    if (!queue) {
      console.warn(`[AsyncCommandHandler] No queue found for taskId "${taskId}" when resuming command ${command.id}`);
      return;
    }

    queue.resumeCommand(command);
  }

  /*******************************************************************
   * Command Management and Dispatching
   *******************************************************************/

  /**
   * Processes all command queues, dispatching pending commands to tasks.
   */
  private processCommandQueues() {
    for (const queue of this.commandQueuesByTaskId.values()) {
      queue.processCommandQueue();
    }
  }

  private replayDeviceUpdatesToTasks(): void {
    for (const queue of this.commandQueuesByTaskId.values()) {
      if (this.lastSystemDeviceInfoEvent || this.hasCurrentDesignResolution) {
        queue.broadcastDeviceUpdateSnapshot(
          this.lastSystemDeviceInfoEvent,
          this.hasCurrentDesignResolution ? this.lastCurrentDesignResolution : undefined,
          this.hasCurrentDesignResolution
        );
      }
    }
  }

  /*******************************************************************
   * ITickable implementation
   *******************************************************************/

  /**
   * Processes each command queue every frame, preserving its existing batch
   * boundary without adding a multi-frame delay between queue drains.
   * @param delta The time delta since the last tick.
   */
  _tick(delta: number): void {
    try {
      this.processCommandQueues();
    } catch (error) {
      console.error('Error in AsyncCommandHandler _tick:', error);
      // const scene = GetGlobalAA().scene;
      // const viewManager = scene.boundView.viewManager as ViewManager;
      // if(viewManager) {
      //   viewManager.registerControlWithError({error: error as Error,errorType:DebugErrorType.GeneralAsyncError}, scene.boundView);
      // }
    }
  }
}
