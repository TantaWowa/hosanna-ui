// hs:no-module
import { AsyncManager, configureHosannaForAsyncTask } from '../async/AsyncManager';
// hs:codebehind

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
  // @ts-ignore - platform/config-dependent: reference to this here
  configureHosannaForAsyncTask(this.top);
  // @ts-ignore - platform/config-dependent: reference to this here
  this.asyncManager = new AsyncManager(this.top);
  // @ts-ignore - platform/config-dependent: reference to this here
  this.asyncManager.run();
}
