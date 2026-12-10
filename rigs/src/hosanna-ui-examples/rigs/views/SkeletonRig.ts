// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SkeletonRigViewStruct, SkeletonRig } from '@hs-generated/hosanna-ui-examples/rigs/views/SkeletonRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SkeletonRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/SkeletonRig-generated-struct';
export { SkeletonRigViewStruct, SkeletonRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Mask } from '@hs-src/hosanna-ui/views/groups/Mask';
import { SkeletonRectangle } from '@hs-src/hosanna-ui/views/lib/skeleton/SkeletonRectangle';
import { SkeletonCircle } from '@hs-src/hosanna-ui/views/lib/skeleton/SkeletonCircle';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('SkeletonRig')
export class SkeletonRigView extends BaseExampleScreenView<SkeletonRigState> {
  @state isSkeleton: boolean = true;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#000000',
      }),

      HGroup([
        Label({
          text: 'Skeleton Rig ',
        }),

        Label({
          text: 'loaded',
        })

      ])
        .translation([0, 60])
        .width(1920)
        .horizAlignment(SGHorizontalAlignment.Center),

      VGroup([
        HGroup([
          Mask([
            Image({
              imageUri: 'https://picsum.photos/500/300',
              width: 120,
              height: 120,
            }),
          ])
            .maskUri('pkg:/assets/images/circle_120.png')
            .maskSize([120, 120]),

          Spacer({ width: 20 }),

          Label({
            text: 'Some title',
            width: 200,
            height: 60,
          }),
        ])
          .vertAlignment(SGVerticalAlignment.Center)
          .height(120),

        Spacer({ height: 20 }),

        Label({
          text: `Ribeye meatloaf chislic, shoulder kielbasa cupim tongue bacon picanha bresaola andouille. T-bone turducken corned beef bacon kielbasa chuck buffalo.`,
          fontKey: 'Smallest,30',
          width: 500,
          height: 120,
          numLines: 3,
          wrap: true,
          color: '#ff0000',
        }),

        Spacer({ height: 20 }),

        Rectangle({
          width: 400,
          height: 5,
          color: '#ff0000',
        }),

        Spacer({ height: 20 }),

        Image({
          width: 500,
          height: 300,
          imageUri: 'https://picsum.photos/500/300',
        }),
      ])
        .id('contentContainer')
        .canReceiveFocus(false)
        .isSkeleton(this.isSkeleton)
        .translation([300, 300]),

      Button({
        text: this.isSkeleton ? 'Loading...' : 'Reload data',
        width: 300,
        height: 60,
        translation: [1200, 600],
      })
        .isInitialFocus()
        .onClick(this.loadData.bind(this)),
    ];
  }

  protected override getSkeletonViews(): ViewStruct<ViewState>[] {
    return [
      //buildsketon views
      SkeletonCircle({ translation: [0, 0], radius: 60 }),
      SkeletonRectangle({ translation: [140, 30], width: 200, height: 60 }),
      SkeletonRectangle({ translation: [0, 140], width: 500, height: 30 }), // Line 1
      SkeletonRectangle({ translation: [0, 180], width: 500, height: 30 }), // Line 2
      SkeletonRectangle({ translation: [0, 220], width: 400, height: 30 }), // Line 3 (shorter to simulate possible text wrapping)
      SkeletonRectangle({ translation: [0, 280], width: 400, height: 5 }),
      SkeletonRectangle({ translation: [0, 300], width: 500, height: 300 }),
    ];
  }

  onDidAddToAggregateView(view: IAggregateView): void {
    console.info('SkeletonRigView added to aggregate view', view);
    this.loadData();
  }

  private loadData() {
    //! Simulate a data loading delay
    this.isSkeleton = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scope = {} as any;
    scope.timerId = setTimeout(() => {
      this.isSkeleton = false;
      clearTimeout(scope.timerId);
    }, 3000); //! change this to the desired delay
  }
}
