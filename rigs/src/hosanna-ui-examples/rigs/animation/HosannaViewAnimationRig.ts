// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HosannaViewAnimationRigViewStruct, HosannaViewAnimationRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/HosannaViewAnimationRig-generated-struct';

export { HosannaViewAnimationRigViewStruct, HosannaViewAnimationRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface HosannaViewAnimationRigState extends ViewState { }

@view('HosannaViewAnimationRig')
export class HosannaViewAnimationRigView extends BaseExampleScreenView<HosannaViewAnimationRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    const controlRow = HGroup([
      Label({
        id: 'title',
        text: 'HosannaViewAnimator: Animate 20 Buttons',
      }),
      Spacer({ width: 30 }),
      Button({ id: 'hideAll', text: 'Hide All', width: 180, height: 48 })
        .onClick(this.onHideAll.bind(this)),
      Button({ id: 'showAll', text: 'Show All', width: 180, height: 48 })
        .onClick(this.onShowAll.bind(this)),
      Button({ id: 'cycleColors', text: 'Cycle Colors', width: 180, height: 48 })
        .onClick(this.onCycleColors.bind(this)),
    ]).itemSpacing(18).vertAlignment(SGVerticalAlignment.Center);

    const buttons: ViewStruct<ViewState>[] = [];
    for (let i = 1; i <= 20; i++) {
      buttons.push(
        Button({
          id: `btn${i}`,
          text: `Button ${i}`,
          width: 260,
          height: 60,
        })
      );
    }

    const grid = GridGroup(buttons).columns(4).itemSpacing(18);

    return [
      VGroup([
        controlRow,
        Spacer({ height: 30 }),
        grid,
      ])
        .translation([60, 60])
        .itemSpacing(24),
    ];
  }

  private onHideAll(_event: ButtonEvent) {
    const anims: Record<string, Partial<ViewState>> = {};
    for (let i = 1; i <= 20; i++) {
      anims[`btn${i}`] = {
        labelOpacity: 0.0,
        backgroundColor: '#696969',
      } as unknown as Partial<ViewState>;
    }
    this.animateViews(anims, 400);
  }

  private onShowAll(_event: ButtonEvent) {
    const anims: Record<string, Partial<ViewState>> = {};
    for (let i = 1; i <= 20; i++) {
      anims[`btn${i}`] = {
        labelOpacity: 1.0,
        backgroundColor: '#ff0000',
      } as unknown as Partial<ViewState>;
    }
    this.animateViews(anims, 400);
  }

  private onCycleColors(_event: ButtonEvent) {
    const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff'];
    const anims: Record<string, Partial<ViewState>> = {};
    for (let i = 1; i <= 20; i++) {
      const colorIndex = (i - 1) % colors.length;
      anims[`btn${i}`] = {
        backgroundColor: colors[colorIndex],
      } as unknown as Partial<ViewState>;
    }
    // Example: Using onCompleted callback to log when animation finishes
    this.animateViews(anims, 600, () => {
      console.info('[HosannaViewAnimationRig] Color cycle animation completed!');
    });
  }
}
