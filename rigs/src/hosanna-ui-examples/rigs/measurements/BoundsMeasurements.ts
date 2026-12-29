// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { BoundsMeasurementsViewStruct, BoundsMeasurements } from '@hs-generated/hosanna-ui-examples/rigs/measurements/BoundsMeasurements-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { BoundsMeasurementsState } from '@hs-generated/hosanna-ui-examples/rigs/measurements/BoundsMeasurements-generated-struct';
export { BoundsMeasurementsViewStruct, BoundsMeasurements };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';


@view('BoundsMeasurements')
export class BoundsMeasurementsView extends BaseExampleScreenView<BoundsMeasurementsState> {

  @state test1: string = '...';
  @state test2: string = '...';


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        id: 'testLabel1',
        text: `Native measurements time: ${this.test1}`,
        color: '#FF0000',
        translation: [100, 100],
      }),

      Label({
        id: 'testLabel2',
        text: `Hosanna measurements time: ${this.test2}`,
        color: '#FF0000',
        translation: [100, 150],
      }),

      Group([
        HGroup([
          VGroup([
            Label({
              id: 'measuredLabel1',
              text: 'Measured Label',
              color: '#FF0000',
              width: 800,
              height: 100
            }),

            Label({
              id: 'plainLabel1',
              text: 'Label',
              color: '#FF0000',
            })
          ])
            .id('container')
            .itemSpacing(10),
          VGroup([
            Label({
              id: 'measuredLabel2',
              text: 'Measured Label',
              color: '#FF0000',
              width: 800,
              height: 100
            }),

            Label({
              id: 'plainLabel2',
              text: 'Label',
              color: '#FF0000',
            })
          ])
            .id('container2')
            .itemSpacing(10),

          VGroup([
            Label({
              id: 'measuredLabel3',
              text: 'Measured Label',
              color: '#FF0000',
              width: 800,
              height: 100
            }),

            Label({
              id: 'plainLabel3',
              text: 'Label',
              color: '#FF0000',
            })
          ])
            .id('container3')
            .itemSpacing(10)
        ])
          .translation([100, 200])
      ])
        .translation([100, 200])

    ];
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    if (phase === ViewPhase.Mounted) {
      this.runMeasurementsTest();
    }
  }

  private runMeasurementsTest() {
    // run measuremets comparison test
    const view = this.getSubView<BaseView<ViewState>>('container');
    if (view) {
      // THis is is not valid now coz we use only hosanna measurements
      // this.measurementUtils.readyForBoundingMeasurements(view, this)
      //   .then(() => {
      //     const start1 = Date.now();
      //     view._isBoundingRectNative = true;
      //     console.time('test1')
      //     for (let i = 0; i < 1000; i++) {
      //       view.getBoundsInParent(this);
      //       view.getBoundsInApp();
      //     }
      //     console.timeEnd('test1')
      //     const end1 = Date.now();

      //     const start2 = Date.now();
      //     view._isBoundingRectNative = false;
      //     console.time('test2')
      //     for (let i = 0; i < 1000; i++) {
      //       view.getBoundsInParent(this);
      //       view.getBoundsInApp();
      //     }
      //     console.timeEnd('test2')
      //     const end2 = Date.now();

      //     // console
      //     this.test1 = ((end1 - start1)).toString() ?? '0';
      //     this.test2 = ((end2 - start2)).toString() ?? '0';
      //   })
      //   .catch((error) => {
      //     console.error('readyForBoundingMeasurements, error: ', error);
      //   });
    }
  }

}