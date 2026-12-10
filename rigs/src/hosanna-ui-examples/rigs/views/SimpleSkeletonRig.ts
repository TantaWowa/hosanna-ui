// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleSkeletonRigViewStruct, SimpleSkeletonRig } from '@hs-generated/hosanna-ui-examples/rigs/views/SimpleSkeletonRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SimpleSkeletonRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/SimpleSkeletonRig-generated-struct';
export { SimpleSkeletonRigViewStruct, SimpleSkeletonRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { SkeletonRectangle } from '@hs-src/hosanna-ui/views/lib/skeleton/SkeletonRectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SimpleSkeletonRig')
export class SimpleSkeletonRigView extends BaseExampleScreenView<SimpleSkeletonRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        text: 'loaded',
      })
    ]
  }

  override getSkeletonViews(): ViewStruct<ViewState>[] {
    return [
      SkeletonRectangle({ translation: [0, 0], width: 60, height: 30 })
    ];
  }

  onDidAddToAggregateView(view: IAggregateView): void {
    console.info('SkeletonRigView added to aggregate view', view);
    this.loadData();
  }

  private loadData() {
    this.isSkeleton = true;
    //! Simulate a data loading delay
    setTimeout(() => {
      this.isSkeleton = false;
    }, 3000); //! change this to the desired delay
  }
}