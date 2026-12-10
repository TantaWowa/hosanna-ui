// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DataPostProcessingRigViewStruct, DataPostProcessingRig } from '@hs-generated/hosanna-ui-examples/rigs/async/DataPostProcessingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DataPostProcessingRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/DataPostProcessingRig-generated-struct';
export { DataPostProcessingRigViewStruct, DataPostProcessingRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';

import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

@view('DataPostProcessingRig')
export class DataPostProcessingRigView extends BaseExampleScreenView<DataPostProcessingRigState> {
  @state isLoading: boolean = false;
  @state result?: JsonData;
  @state update = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([
        Button({
          id: 'low-load-button',
          text: 'Without post-processing',
          onClick: () => this.loadData()
        }),

        Button({
          id: 'mid-load-button',
          text: 'Mid load',
          onClick: () => this.loadData()
        }),

        Button({
          id: 'heavy-load-button',
          text: 'Heavy load',
          onClick: () => this.loadData()
        }),
      ])
        .translation([250, 150]),

      Label({
        text: this.isLoading ? 'Loading...' : JSON.stringify(this.result ?? ''),
        translation: [250, 200]
      }),
    ];
  }

  private loadData() {
    this.isLoading = true;

    const url = 'https://jsonplaceholder.typicode.com/posts?userId=1';

    return this.dispatch<IHsFetchResponse>(Http.Get, {
      url,
    })
      .then<void>((response: IHsFetchResponse) => {
        console.info('Data loaded successfully:', response);
        // this.result = JSON.stringify(response);
        this.result = response.json as JsonData;
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .catch((reason: any): void => {
        console.error('Error loading data:', reason);
      })
      .finally(() => {
        this.isLoading = false;
        this.update++;
      });
  }
}