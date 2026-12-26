// hs:no-module
import { AsyncManager, configureHosannaForAsyncTask } from '../async/AsyncManager';
import type { IAsyncTask } from '../async/AsyncApi';
// hs:codebehind

declare function GetGlobalAA(): { top: IAsyncTask; asyncManager?: AsyncManager };

/**
 * This task can only be run on a real device.
 * On Web, we will instanatiate WebHosannaTask instead of this.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function HosannaTask_execute() {
  if (__DEV__) {
    hs_native_log('Executing hosanna task');
    hs_native_log('Setting up hosanna task services');
  }
  const task = GetGlobalAA();
  configureHosannaForAsyncTask(task.top);
  task.asyncManager = new AsyncManager(task.top);
  task.asyncManager.run();
}
