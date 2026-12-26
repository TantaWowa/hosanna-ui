/* eslint-disable @typescript-eslint/no-explicit-any */
import { HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { redactLogValue } from '@hs-src/hosanna-bridge-core/log-redaction';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ISGNTask } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IReusable } from '../hosanna-api';
import type { ISystemDeviceInfoEventData, ISystemEvent } from '../hosanna-api';
import type { IHosannaCurrentDesignResolution } from '../lib/HosannaDeviceUpdateManager';

/**
 * Interface for objects that can be ticked (updated) over time.
 */
export interface ITickable {
  /**
   * Called with the time delta to update the object.
   * @param delta The time delta since the last tick.
   */
  _tick(delta: number): void;
}

/**
 * Enum representing the possible states of an async command.
 */
export enum AsyncCommandState {
  Terminated = 'Terminated',
  Initializing = 'Initializing',
  Idle = 'Idle',
  Running = 'Running',
  Paused = 'Paused',
  Cancelled = 'Cancelled',
  Completed = 'Completed',
  Updated = 'Updated',
  Failed = 'Failed',
  Pending = 'Pending',
}

/** Internal task lifecycle notifications carried by the async event channel. */
export enum AsyncEventType {
  TaskReady = 'TaskReady',
}

/**
 * Callback type for async command events.
 */
export type AsyncCommandEventCallback = (event: IAsyncEvent<any>) => void;

export interface IAsyncTask extends ISGNTask {
  command?: IAsyncCommand<unknown>;
  event?: IAsyncEvent<unknown>;
}

let asyncCommandId = 0;

/**
 * Represents an asynchronous command with lifecycle management.
 *
 * @remarks
 * - Supports dispatch, cancel, pause, and resume operations.
 * - Integrates with async command handlers and cancellation tokens.
 * - Implements the IReusable interface for pooling.
 */
export class AsyncCommand implements IReusable {
  /** Callback for async command events. */
  onEventCallback?: AsyncCommandEventCallback;

  /** Unique identifier for the command. */
  id = ``;

  /** Internal unique identifier for the command. */
  _hid = ``;

  /** The command string, e.g., 'scope.command'. */
  command: string = '';

  /** The scope of the command, derived from the command string. */
  _scope: string = '';

  /** The handler name for the command, derived from the command string. */
  _handler: string = '';

  /** Arguments for the command. */
  args?: any;

  /** Callback for command completion or progress. */
  callback?: AsyncCommandEventCallback;

  /** Current state of the command. */
  state = AsyncCommandState.Initializing;

  /** Result of the command execution. */
  result: any;

  /** Progress value (0.0 to 1.0). */
  progress = 0.0;

  /** Internal async token for cancellation or tracking. */
  _asyncToken: any;

  /** Task assigned to this command, if any. */
  assignedTask?: IAsyncTask;

  /** Promise associated with the command's async operation. */
  promise?: HsPromise<unknown>;

  /** Task pool ID for routing this command to a specific task pool. Defaults to "default". */
  taskId: string = 'default';

  /**
   * Constructs a new AsyncCommand and assigns a unique ID.
   */
  constructor() {
    asyncCommandId++;
    this.id = `asyncCommand-${asyncCommandId}`;
  }

  /**
   * Dispatches the command for execution.
   * @param command The command string (e.g., 'scope.handler').
   * @param args Arguments for the command.
   * @param callback Callback for command events.
   * @param cancellationToken Optional cancellation token.
   */
  dispatch(command: string, args?: any, callback?: AsyncCommandEventCallback, cancellationToken?: HsCancellationToken) {
    console.info(`[AsyncCommand] dispatch() called - id: ${this.id}, command: ${command}, args:`, redactLogValue(args));
    this.command = command;
    const parts = command.split('.');
    this._scope = parts[0];
    this._handler = parts[1];
    this.args = args;
    this.callback = callback;
    this.promise = new HsPromise(undefined);
    if (cancellationToken) {
      cancellationToken.onCancel = this.cancel.bind(this);
    }

    // Lazily resolve the handler
    let asyncCommandHandler: IAsyncCommandHandler | undefined;
    try {
      asyncCommandHandler = AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler', false);
    } catch (_error) {
      // Handler not available yet - will queue
      asyncCommandHandler = undefined;
    }

    if (!asyncCommandHandler) {
      // Handler not initialized, queue the command for later dispatch
      console.info(`[AsyncCommand] Handler not initialized, queuing command for later dispatch - id: ${this.id}, command: ${command}`);
      const globalAA = GetGlobalAA();
      if (!globalAA.__hs_pre_init_commands) {
        globalAA.__hs_pre_init_commands = [];
      }
      (globalAA.__hs_pre_init_commands as AsyncCommand[]).push(this);
      return;
    }

    // Handler is available, dispatch immediately
    console.info(`[AsyncCommand] Calling asyncCommandHandler.handleCommand() - handler exists: ${!!asyncCommandHandler}`);
    asyncCommandHandler.handleCommand(this);
    console.info(`[AsyncCommand] handleCommand() returned`);
  }

  /**
   * Cancels the command.
   */
  cancel() {
    let asyncCommandHandler: IAsyncCommandHandler | undefined;
    try {
      asyncCommandHandler = AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler', false);
    } catch (_error) {
      asyncCommandHandler = undefined;
    }

    if (!asyncCommandHandler) {
      console.warn(`[AsyncCommand] Handler not initialized, cannot cancel command ${this.id}`);
      return;
    }

    asyncCommandHandler.cancelCommand(this);
  }

  /**
   * Pauses the command.
   */
  pause() {
    let asyncCommandHandler: IAsyncCommandHandler | undefined;
    try {
      asyncCommandHandler = AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler', false);
    } catch (_error) {
      asyncCommandHandler = undefined;
    }

    if (!asyncCommandHandler) {
      console.warn(`[AsyncCommand] Handler not initialized, cannot pause command ${this.id}`);
      return;
    }

    asyncCommandHandler.pauseCommand(this);
  }

  /**
   * Resumes the command.
   */
  resume() {
    let asyncCommandHandler: IAsyncCommandHandler | undefined;
    try {
      asyncCommandHandler = AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler', false);
    } catch (_error) {
      asyncCommandHandler = undefined;
    }

    if (!asyncCommandHandler) {
      console.warn(`[AsyncCommand] Handler not initialized, cannot resume command ${this.id}`);
      return;
    }

    asyncCommandHandler.resumeCommand(this);
  }

  /**
   * Returns a plain object representing the command for task assignment.
   * @returns The async command object.
   */
  getTaskCommand(): IAsyncCommand<unknown> {
    return {
      id: this.id,
      args: this.args,
      scope: this._scope,
      handler: this._handler,
      taskId: this.taskId,
    };
  }

  /**
   * IReusable implementation: cache key for pooling.
   */
  _cacheKey = 'AsyncCommand';

  /**
   * Called before the command is released back to the pool.
   */
  onWillRelease() {
    this.onEventCallback = undefined;
    this.command = '';
    this._scope = '';
    this._handler = '';
    this.args = undefined;
    this.taskId = 'default';
    this.callback = undefined;
    this.result = undefined;
    this.progress = 0;
    this._asyncToken = undefined;
    this.assignedTask = undefined;
    this.taskId = 'default';
    this.state = AsyncCommandState.Terminated;
  }

  /**
   * Called before the command is reused from the pool.
   */
  onWillReuse() {
    this.state = AsyncCommandState.Initializing;
  }
}

/**
 * Represents an event related to an async command.
 */
export interface IAsyncEvent<T> {
  /** Internal lifecycle event type; absent for command events. */
  type?: AsyncEventType;
  /** The unique ID of the command. */
  id: string;
  /** Optional event data. */
  data?: T;
  /** Optional progress value. */
  progress?: number;
  /** The state of the command at the time of the event. */
  state: AsyncCommandState;
}

/**
 * Represents a command to be executed asynchronously.
 */
export interface IAsyncCommand<T> {
  /** The unique ID of the command. */
  id: string;
  /** Arguments for the command. */
  args?: T;
  /** The scope of the command. */
  scope: string;
  /** The handler for the command. */
  handler: string;
  /** Optional task pool ID for routing to a specific task pool. */
  taskId?: string;
  /** Optional cancellation token. */
  cancellationToken?: HsCancellationToken;
}

/**
 * Interface for async command handlers.
 * Provides methods to start, handle, pause, resume, and cancel commands.
 */
export interface IAsyncCommandHandler extends ITickable {
  /**
   * Starts the handler with task pool configuration.
   * @param taskConfig Task pool configuration mapping pool IDs to task counts.
   */
  start(taskConfig: ITaskConfigJson): void;

  /**
   * Handles an incoming async command.
   * @param command The command to handle.
   */
  handleCommand(command: AsyncCommand): void;

  /**
   * Pauses an async command.
   * @param command The command to pause.
   */
  pauseCommand(command: AsyncCommand): void;

  /**
   * Resumes an async command.
   * @param command The command to resume.
   */
  resumeCommand(command: AsyncCommand): void;

  /**
   * Cancels an async command.
   * @param command The command to cancel.
   */
  cancelCommand(command: AsyncCommand): void;

  /**
   * Broadcasts a roDeviceInfoEvent update to every async task IoC universe.
   * @param event The device info system event to apply in each task.
   */
  broadcastSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): void;

  /**
   * Broadcasts a scene currentDesignResolution transaction to every async task IoC universe.
   * @param update The current design resolution update to apply in each task.
   */
  broadcastCurrentDesignResolution(update: IHosannaCurrentDesignResolution | undefined): void;
}

/**
 * Alias for a generic JSON data object.
 */
export type JsonData = Record<string, any>;

/**
 * Configuration for task pools, mapping task pool IDs to the number of tasks in each pool.
 * Example: { "default": 1, "analytics": 2, "storeOnly": 1 }
 */
export interface ITaskConfigJson {
  [taskPoolId: string]: number;
}
