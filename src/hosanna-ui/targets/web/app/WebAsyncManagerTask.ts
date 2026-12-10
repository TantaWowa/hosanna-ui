import { WebSGTask } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGTask';
import { IROSGNodeEvent, TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AsyncManager, configureHosannaForAsyncTask } from '../../../async/AsyncManager';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import {
  IAsyncCommand,
  IAsyncEvent,
} from '@hs-src/hosanna-ui/async/AsyncApi';
import type { createWebTaskGlobalAA, runWithGlobalAA } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';

const webGlobals = globalThis as typeof globalThis & {
  hs_createWebTaskGlobalAA: typeof createWebTaskGlobalAA;
  hs_runWithGlobalAA: typeof runWithGlobalAA;
};

/**
 * WebAsyncManagerTask is a specialized SGTask for managing async commands and events on the web platform.
 *
 * @remarks
 * - Integrates with AsyncManager to handle async command execution and event dispatching.
 * - Observes the 'control' field to start the async manager when the task is set to run.
 * - Exposes 'command' and 'event' fields for communication with the async system.
 */
export class WebAsyncManagerTask extends WebSGTask {
  /**
   * The async command to be processed by the manager.
   */
  @sgField command?: IAsyncCommand<unknown>;

  /**
   * The async event to be sent or received by the manager.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @sgField event?: IAsyncEvent<any>;

  /**
   * The AsyncManager instance responsible for managing async commands and events.
   */
  private asyncManager?: AsyncManager;

  private hasStarted = false;

  private taskAA?: Record<string, unknown>;

  /**
   * Returns the subtype identifier for this task.
   */
  override get _subType(): string {
    return 'AsyncManagerTask';
  }

  /**
   * Constructs a new WebAsyncManagerTask and sets up field observation.
   */
  constructor() {
    super();
    this.observeFieldScoped('control', this.onTaskControl.bind(this));
  }

  /**
   * Handles changes to the 'control' field, starting the AsyncManager when set to run.
   * @param event The ROSG node event containing the TaskControl value.
   */
  onTaskControl(event: IROSGNodeEvent<TaskControl>) {
    if (event.getData() === TaskControl.Run) {
      if (this.hasStarted) {
        console.warn(`[WebAsyncManagerTask] AsyncManager already started - skipping (task id: ${this.id})`);
        return;
      }

      const appAA = GetGlobalAA();
      this.taskAA = webGlobals.hs_createWebTaskGlobalAA(this.id || 'unknown', appAA, this);
      this.runTaskScoped(() => {
        configureHosannaForAsyncTask(this);
        const asyncManager = new AsyncManager(this);
        if (typeof asyncManager.runWebLoop === 'function') {
          const runWebLoop = asyncManager.runWebLoop.bind(asyncManager);
          asyncManager.runWebLoop = () => this.runTaskScoped(runWebLoop);
        }
        this.asyncManager = asyncManager;
        asyncManager.run();
      });
      this.hasStarted = true;
    }
  }

  runTaskScoped<T>(callback: () => T): T {
    if (this.taskAA) {
      return webGlobals.hs_runWithGlobalAA(this.taskAA, callback);
    }
    return callback();
  }
}
