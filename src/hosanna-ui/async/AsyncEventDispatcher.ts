/**
 * AsyncEventDispatcher is responsible for dispatching async events to the AsyncManager.
 *
 * @remarks
 * - Used to send async events across task boundaries or to other targets.
 * - Integrates with the AsyncManager to deliver events to the appropriate task node.
 */
import { IAsyncEvent } from './AsyncApi';
import { AsyncManager } from './AsyncManager';

/**
 * Dispatches async events to the associated AsyncManager.
 */
export class AsyncEventDispatcher {
  /** Reference to the AsyncManager instance. */
  manager: AsyncManager;

  /**
   * Constructs a new AsyncEventDispatcher.
   * @param manager The AsyncManager instance to dispatch events to.
   */
  constructor(manager: AsyncManager)
  {
    this.manager = manager;
  }

  /**
   * Dispatches an async event to the manager's task node.
   * @param event The async event to dispatch.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dispatch(event: IAsyncEvent<any>) {
    // Replace with actual dispatch logic over task boundary or other target
    console.info(`Dispatching event: ${event.id} with state ${event.state}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this.manager.taskNode as any).event = event;
  }
}
