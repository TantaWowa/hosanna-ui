import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { taskNode } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGTask } from '@hs-src/hosanna-bridge-lib/node-library';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface IVendorAnalyticsTask extends ISGNNode {
  args: Record<string, unknown>;
  output: Record<string, unknown>;
}

/**
 * Sample task-node entry point. Settlement is exit: run() returns an
 * HsPromise; when it resolves the wrapper writes the value to top.output and
 * sets state to "done".
 *
 * Roku consumers:
 *   task = CreateObject("roSGNode", "VendorAnalyticsTask")
 *   task.observeField("output", "onAnalyticsOutput")
 *   task.args = { payload: { event: "launch" } }
 *   task.control = "RUN"
 */
@taskNode('VendorAnalyticsTask')
export class VendorAnalyticsTask extends HsSGTask<IVendorAnalyticsTask> {
  @inject() private timerService!: TimerService;

  run(): HsPromise<Record<string, unknown>> {
    const args = this.top.args ?? {};
    return new HsPromise<Record<string, unknown>>(resolve => {
      // simulate async delivery work; resolves on virtual TimerService time
      this.timerService.setTimeout(() => {
        resolve({ delivered: true, payload: args.payload });
      }, 50);
    });
  }
}
