// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PostProcessFunctionRigViewStruct, PostProcessFunctionRig } from '@hs-generated/hosanna-ui-examples/rigs/async/PostProcessFunctionRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PostProcessFunctionRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/PostProcessFunctionRig-generated-struct';
export { PostProcessFunctionRigViewStruct, PostProcessFunctionRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

// Simple global counter to prove post-process function was called.
// On Roku, store on global node (roSGNode) - it's shared across threads. globalAA is not.
const GLOBAL_STORAGE_KEY = '__hs_postProcessFunctionRig_callCount';

function getCallCount(): number {
  const globalAA = GetGlobalAA();
  const globalNode = globalAA.global as ISGNNode;
  if (!globalNode.hasField(GLOBAL_STORAGE_KEY)) {
    globalNode.addField(GLOBAL_STORAGE_KEY, 'int', false);
    globalNode.setField(GLOBAL_STORAGE_KEY, 0);
  }

  return globalNode.getField<number>(GLOBAL_STORAGE_KEY);
}

function incrementCallCount(): number {
  const globalAA = GetGlobalAA();
  const globalNode = globalAA.global as ISGNNode;
  if (!globalNode.hasField(GLOBAL_STORAGE_KEY)) {
    globalNode.addField(GLOBAL_STORAGE_KEY, 'int', false);
    globalNode.setField(GLOBAL_STORAGE_KEY, 0);
  }
  const newCount = globalNode.getField<number>(GLOBAL_STORAGE_KEY) + 1;
  globalNode.setField(GLOBAL_STORAGE_KEY, newCount);
  return newCount;
}

/**
 * Post-processing function for PostProcessFunctionRig HTTP responses.
 * This is an exported function (required for AsyncFunctionPointer) that proves
 * the post-process function was called by incrementing a global counter.
 *
 * IMPORTANT: AsyncFunctionPointer must be an exported function, not an inline
 * or anonymous function, because it needs to be serialized by name for platforms
 * like Roku/BrightScript. And it should not have a bind call on it. Linter will enforce this.
 *
 * @param response - The HTTP response to process
 */
export function handlePostProcessFunctionRigResponse(
  response: IHsFetchResponse
): void {
  const callCount = incrementCallCount();
  console.info('[PostProcessFunctionRig] Post-processing function called! Call count:', callCount, 'Response:', response);
}

@view('PostProcessFunctionRig')
export class PostProcessFunctionRigView extends BaseExampleScreenView<PostProcessFunctionRigState> {
  @state isLoadingWithPostProcess: boolean = false;
  @state isLoadingWithPromise: boolean = false;
  @state resultWithPostProcess?: JsonData;
  @state resultWithPromise?: JsonData;
  @state postProcessCallCount: number = 0;
  @state promiseCallCount: number = 0;

  /**
   * Load data using postProcessFunction - demonstrates automatic post-processing
   */
  private loadDataWithPostProcess() {
    this.isLoadingWithPostProcess = true;
    this.resultWithPostProcess = undefined;

    const url = 'https://jsonplaceholder.typicode.com/posts?userId=1';

    // Using postProcessFunction - the function will be called automatically after success.
    // The post-process function is generic and just increments a global counter to prove it was called.
    const promise = this.dispatch<IHsFetchResponse>(Http.Get, {
      url,
      postProcessFunction: handlePostProcessFunctionRigResponse
    });
    // Handle errors separately (postProcessFunction only called on success)
    promise
      .then((response: IHsFetchResponse) => {
        // Update view state based on response
        if (response.ok && response.json) {
          this.resultWithPostProcess = response.json as JsonData;
        }
        // Read the call count from global storage to display
        this.postProcessCallCount = getCallCount();
        this.isLoadingWithPostProcess = false;
      })
      .catch((reason: unknown) => {
        console.error('[PostProcessFunctionRig] Request failed:', reason);
        this.isLoadingWithPostProcess = false;
      });
  }

  /**
   * Load data using traditional promise chain - for comparison
   */
  private loadDataWithPromise() {
    this.isLoadingWithPromise = true;
    this.resultWithPromise = undefined;
    this.promiseCallCount = 0;

    const url = 'https://jsonplaceholder.typicode.com/posts?userId=1';

    // Traditional promise chain approach
    return this.dispatch<IHsFetchResponse>(Http.Get, {
      url
    })
      .then<void>((response: IHsFetchResponse) => {
        console.info('[PostProcessFunctionRig] Promise chain processed response:', response);
        this.promiseCallCount++;
        if (response.ok && response.json) {
          this.resultWithPromise = response.json as JsonData;
          // Extract first post title as example
          const first: unknown = Array.isArray(response.json) ? response.json[0] : response.json;
          if (first && typeof first === 'object' && !Array.isArray(first) && 'title' in first && first.title) {
            console.info('[PostProcessFunctionRig] Processed post title:', first.title);
          }
        }
      })
      .catch((reason: unknown) => {
        console.error('[PostProcessFunctionRig] Request failed:', reason);
      })
      .finally(() => {
        this.isLoadingWithPromise = false;
      });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Post Process Function Demo',
          styleKey: 'controls.Label.cellHeading',
          width: 1000
        }),
        Spacer({ height: 20 }),
        Label({
          text: 'Compare postProcessFunction vs Promise Chain approaches',
          width: 1000
        }),
        Spacer({ height: 30 }),

        HGroup([
          VGroup([
            Label({
              text: 'With postProcessFunction',
              styleKey: 'controls.Label.cellHeading',
              width: 400
            }),
            Spacer({ height: 10 }),
            Button({
              text: 'Load Data',
              styleKey: 'controls.Button.primary',
              width: 400,
              height: 50
            }).onClick(() => this.loadDataWithPostProcess()),
            Spacer({ height: 10 }),
            Label({
              text: this.isLoadingWithPostProcess ? 'Loading...' : `Status: ${this.resultWithPostProcess ? 'Loaded' : 'Idle'}`,
              width: 400
            }),
            Label({
              text: `Post-process calls: ${this.postProcessCallCount}`,
              width: 400
            }),
            Label({
              text: this.resultWithPostProcess
                ? `Posts: ${Array.isArray(this.resultWithPostProcess) ? this.resultWithPostProcess.length : 1}`
                : 'No data',
              width: 400
            })
          ]),

          Spacer({ width: 50 }),

          VGroup([
            Label({
              text: 'With Promise Chain',
              styleKey: 'controls.Label.cellHeading',
              width: 400
            }),
            Spacer({ height: 10 }),
            Button({
              text: 'Load Data',
              styleKey: 'controls.Button.primary',
              width: 400,
              height: 50
            }).onClick(() => this.loadDataWithPromise()),
            Spacer({ height: 10 }),
            Label({
              text: this.isLoadingWithPromise ? 'Loading...' : `Status: ${this.resultWithPromise ? 'Loaded' : 'Idle'}`,
              width: 400
            }),
            Label({
              text: `Promise calls: ${this.promiseCallCount}`,
              width: 400
            }),
            Label({
              text: this.resultWithPromise
                ? `Posts: ${Array.isArray(this.resultWithPromise) ? this.resultWithPromise.length : 1}`
                : 'No data',
              width: 400
            })
          ])
        ]),

        Spacer({ height: 30 }),

        Label({
          text: 'Note: postProcessFunction is automatically called after successful HTTP response',
          width: 1000,
        })
      ])
        .translation([100, 100])
    ];
  }
}
