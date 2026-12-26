import type { IAsyncCommandDispatcher } from '@hs-src/hosanna-bridge-core/AsyncApi';
import type { ISystemDeviceInfoEventData, ISystemEvent } from '../hosanna-api';
import type { IHosannaCurrentDesignResolution } from '../lib/HosannaDeviceUpdateManager';

export { AsyncCommand, AsyncCommandState, AsyncEventType } from '@hs-src/hosanna-bridge-core/AsyncApi';
export type { AsyncCommandEventCallback, IAsyncCommand, IAsyncEvent, IAsyncTask } from '@hs-src/hosanna-bridge-core/AsyncApi';
export type { JsonData } from '@hs-src/hosanna-bridge-core/brs-api';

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
 * Interface for async command handlers.
 * Provides methods to start, handle, pause, resume, and cancel commands.
 */
export interface IAsyncCommandHandler extends ITickable, IAsyncCommandDispatcher {
  /**
   * Starts the handler with task pool configuration.
   * @param taskConfig Task pool configuration mapping pool IDs to task counts.
   */
  start(taskConfig: ITaskConfigJson): void;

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
 * Configuration for task pools, mapping task pool IDs to the number of tasks in each pool.
 * Example: { "default": 1, "analytics": 2, "storeOnly": 1 }
 */
export interface ITaskConfigJson {
  [taskPoolId: string]: number;
}
