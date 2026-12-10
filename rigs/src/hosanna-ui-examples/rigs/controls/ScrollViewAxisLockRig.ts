// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScrollViewAxisLockRig, ScrollViewAxisLockRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/controls/ScrollViewAxisLockRig-generated-struct';

export { ScrollViewAxisLockRig, ScrollViewAxisLockRigViewStruct };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import {
  ScrollHorizontalAlignment,
  ScrollVerticalAlignment,
  ScrollView,
} from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ScrollViewAxisLockRigState extends ViewState {}

@view('ScrollViewAxisLockRig')
export class ScrollViewAxisLockRigView extends BaseExampleScreenView<ScrollViewAxisLockRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const left = 80;
    const top = 60;
    const viewportWidth = 1760;
    const horizontalHeight = 260;
    const labelOffset = 72;
    const verticalTop = top + labelOffset + horizontalHeight + (80);
    const verticalScrollTop = verticalTop + labelOffset;
    const verticalHeight = 440;
    const horizontalItemWidth = 620;
    const verticalItemHeight = 180;

    return [
      Label({
        text: 'HORIZONTAL ONLY',
        width: viewportWidth,
        fontKey: '~theme.fonts.text-bold-28',
        wrap: true,
      }).translation([left, top]),

      Group([
        ScrollView([
          HGroup(this.createButtons('Horizontal', 5, horizontalItemWidth, horizontalHeight - 24, true))
            .itemSpacing(24),
        ])
          .id('horizontal-only-scroll-view')
          .viewportWidth(viewportWidth)
          .viewportHeight(horizontalHeight)
          .horizontalAlignment(ScrollHorizontalAlignment.Floating)
          .verticalAlignment(ScrollVerticalAlignment.None),
      ])
        .translation([left, top + labelOffset])
        .clippingRect([0, 0, viewportWidth, horizontalHeight]),

      Label({
        text: 'VERTICAL ONLY',
        width: viewportWidth,
        fontKey: '~theme.fonts.text-bold-28',
        wrap: true,
      }).translation([left, verticalTop]),

      Group([
        ScrollView([
          VGroup(this.createButtons('Vertical', 6, viewportWidth, verticalItemHeight, false))
            .itemSpacing(24),
        ])
          .id('vertical-only-scroll-view')
          .viewportWidth(viewportWidth)
          .viewportHeight(verticalHeight)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Top),
      ])
        .translation([left, verticalScrollTop])
        .clippingRect([0, 0, viewportWidth, verticalHeight]),
    ];
  }

  private createButtons(
    prefix: string,
    count: number,
    width: number,
    height: number,
    initialFocus: boolean,
  ): ViewStruct<ViewState>[] {
    const buttons: ViewStruct<ViewState>[] = [];
    for (let index = 0; index < count; index++) {
      const button = Button({
        id: `${prefix.toLowerCase()}-axis-item-${index + 1}`,
        text: `${prefix} ${index + 1}`,
        width,
        height,
      })
        .styleKey('controls.Button.primary')
        .isInitialFocus(initialFocus && index === 0);

      if (prefix === 'Horizontal') {
        button.nextFocusMap({ down: 'vertical-axis-item-1' });
      } else if (index === 0) {
        button.nextFocusMap({ up: 'horizontal-axis-item-1' });
      }

      buttons.push(button);
    }
    return buttons;
  }
}
