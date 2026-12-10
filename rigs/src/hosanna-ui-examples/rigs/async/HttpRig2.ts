// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HttpRig2ViewStruct, HttpRig2 } from '@hs-generated/hosanna-ui-examples/rigs/async/HttpRig2-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HttpRig2State } from '@hs-generated/hosanna-ui-examples/rigs/async/HttpRig2-generated-struct';
export { HttpRig2ViewStruct, HttpRig2 };


import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { runInParallel, runSequentially } from '@hs-src/hosanna-bridge-core/Promises';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

@view('HttpRig2')
export class HttpRig2View extends BaseExampleScreenView<HttpRig2State> {

  @state loadingState: 'idle' | 'loading' | 'loaded' = 'idle';
  @state requestResults: JsonData[] = [];

  private runVariantTests(mode: 'parallel' | 'sequential') {
    this.loadingState = 'loading';
    this.requestResults = [];

    const methodUrlMap: Record<string, string> = {
      'Http.Get': 'https://jsonplaceholder.typicode.com/posts',
      'Http.Post': 'https://jsonplaceholder.typicode.com/posts',
      'Http.Patch': 'https://jsonplaceholder.typicode.com/posts/1',
      'Http.Put': 'https://jsonplaceholder.typicode.com/posts/1',
      'Http.Delete': 'https://jsonplaceholder.typicode.com/posts/1',
    };

    const methods = Object.keys(methodUrlMap) as (keyof typeof methodUrlMap)[];

    const variants = [
      { name: 'Default', append: '', useJson: false },
      { name: 'WithQuery', append: '?userId=1', useJson: false },
      { name: 'WithJson', append: '', useJson: true },
      { name: 'FailCase', append: 'x', useJson: true }
    ];

    const tasks = methods.flatMap((method) => {
      const baseUrl = methodUrlMap[method];

      return variants.map((variant) => {
        return () => {
          const url = (method === 'Http.Delete' && variant.name === 'FailCase')
            ? 'https://httpbingo.org/status/404'
            : baseUrl + variant.append;

          const body = variant.useJson
            ? { title: 'foo', body: 'bar', userId: 1 }
            : undefined;

          return this.dispatch<IHsFetchResponse>(method, { url, body })
            .then((response) => {
              this.requestResults.push({
                method: `${method} (${variant.name})`,
                url,
                status: response.ok ? 'ok' : `fail (${response.status})`
              });
            })
            .catch((reason) => {
              this.requestResults.push({
                method: `${method} (${variant.name})`,
                url,
                status: `fail (${reason})`
              });
            });
        };
      });
    });

    const runner = mode === 'parallel' ? runInParallel : runSequentially;
    return runner(tasks).then(() => {
      this.loadingState = 'loaded';
    });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'HTTP Rig 2: All Methods with Variants (Query, JSON, Error)',
          styleKey: 'controls.Label.cellHeading',
          width: 1000
        }),
        Spacer({ height: 30 }),
        HGroup([
          Button({
            text: 'Execute All Variants in Parallel',
            styleKey: 'controls.Button.primary',
            width: 500,
            height: 50
          }).onClick(() => this.runVariantTests('parallel')),

          Button({
            text: 'Execute All Variants Sequentially',
            styleKey: 'controls.Button.primary',
            width: 500,
            height: 50
          }).onClick(() => this.runVariantTests('sequential')),
        ]),

        Spacer({ height: 20 }),

        Label({
          text: `State: ${this.loadingState}`,
          width: 1000
        }),

        Spacer({ height: 20 }),

        Label({
          text: 'Results:',
          styleKey: 'controls.Label.cellHeading'
        }),

        ...this.requestResults.map((result) =>
          HGroup([
            Label({ text: result.method, width: 350 }),
            Label({ text: result.url, width: 800 }),
            Label({ text: result.status, width: 800 })
          ]).itemSpacing(20)
        )
      ])
    ];
  }
}
