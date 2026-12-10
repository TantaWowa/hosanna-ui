// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScrollerRigViewStruct, ScrollerRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/ScrollerRig-generated-struct';

export { ScrollerRigViewStruct, ScrollerRig }

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ScrollerRigState extends ViewState {
}

@view('ScrollerRig')
export class ScrollerRigView extends BaseExampleScreenView<ScrollerRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 1920;
    const heroHeight = 500;
    const tabWidth = 1820;
    const sideSpacer = 200;
    const cellSize = 400;
    const sectionSpacer = 200;

    return [
      ScrollView([
        VGroup([
          Rectangle({ id: 'hero', color: '#00ff00', width: contentWidth, height: heroHeight }),
          Spacer({ height: 100 }),
          Rectangle({ id: 'tab', color: '#00fff0', width: tabWidth, height: 100 }),
          HGroup([
            Button({ text: 'Episodes' }),
            Button({ text: 'Extras' }),
            Button({ text: 'Details' }),
          ])
            .isInitialFocus()
            .id('tabBar'),
          Spacer({ height: sectionSpacer }),
          HGroup([
            Rectangle({ id: 'episodesList', color: '#ff0000', width: cellSize, height: cellSize, canReceiveFocus: true }),
            Spacer({ width: sideSpacer }),
            VGroup([
              HGroup([
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
              ]).id('collectionViewRow1'),
              HGroup([
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
              ]).id('collectionViewRow2'),
              HGroup([
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
                Rectangle({ color: '#ff00ff', width: cellSize, height: cellSize, canReceiveFocus: true }),
                Spacer({ width: 20 }),
              ]).id('collectionViewRow3')
            ]).itemSpacing(20)
              // .focusMap({
              //   left: 'episodesList'
              // })
            .id('collectionView')
          ])
        ])
      ])
        .viewportWidth(contentWidth)
        .translation([0, 0])
        .verticalAlignment(ScrollVerticalAlignment.Top)
        .horizontalAlignment(ScrollHorizontalAlignment.None)
      // .onFocusedChildChange((event: FocusChildChangeEvent) => {
      //   this.focusId = event.childId;
      //   console.info('SCROLLABLE CHILD FOCUS CHANGE focus id');
      // })
    ];
  }

}
