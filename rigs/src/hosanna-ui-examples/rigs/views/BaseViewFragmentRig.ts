// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { BaseViewFragmentRigViewStruct, BaseViewFragmentRig } from '@hs-generated/hosanna-ui-examples/rigs/views/BaseViewFragmentRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { BaseViewFragmentRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/BaseViewFragmentRig-generated-struct';
export { BaseViewFragmentRigViewStruct, BaseViewFragmentRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { FragmentView, FragmentViewView } from '@hs-src/hosanna-ui/views/controls/FragmentView';

@view('BaseViewFragmentRig')
export class BaseViewFragmentRigView extends BaseExampleScreenView<BaseViewFragmentRigState> {
  @state itemCount = 300;

  @state content?: Record<string, unknown>[];

  @state fragmentViewScale: [number, number] = [1, 1];

  protected override getViews(): ViewStruct<ViewState>[] {
    const views = this.createViews();
    return [
      VGroup([
        HGroup([
          Button({
            id: 'button-1',
            text: 'Set Content',
          })
            .isInitialFocus()
            .onClick(() => {
              console.info('Button 1 clicked');
              this.itemCount = 300;
              this.content = this.createContent();
              this.fragmentViewScale = [1, 1];
            }),

          Button({
            id: 'button-2',
            text: 'Change content',
          })
            .onClick(() => {
              console.info('Button 2 clicked');
              this.itemCount = 2;
              this.content = this.createContent2();
              this.fragmentViewScale = [1.2, 1.2];
            }),

          Button({
            id: 'button-3',
            text: 'Change content for 1st item',
          })
            .onClick(() => {
              console.info('Button 3 clicked');
              this.changeContentForFirstItem();
            })
        ])
          .id('buttonGroup'),

        ScrollView([
          VGroup(
            views
          )
            .itemSpacing(20)
        ])
          .verticalAlignment(ScrollVerticalAlignment.Top)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .nextFocusMap({
            up: 'buttonGroup'
          })
      ])
        .itemSpacing(15)
        .translation([120, 120])
    ];
  }

  private createViews(): ViewStruct<ViewState>[] {
    const items = [];
    const fragmentStyleKey = 'baseViewFragment.simple';
    for (let i = 0; i < this.itemCount; i++) {
      items.push(
        FragmentView({
          id: `baseViewFragment-${i}`,
          fragmentStyleKey: fragmentStyleKey,
          itemContent: this.content?.[i],
          canReceiveFocus: true,
          scale: this.fragmentViewScale,
        })
      );
    }
    return items;
  }

  private createContent(): Record<string, unknown>[] {
    const content = [];
    for (let i = 0; i < this.itemCount; i++) {
      content.push({
        id: `item-${i}`,
        title: `Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`
      });
    }
    setTimeout(() => {
      this.changeContentForFirstItem();
    }, 3000);
    return content;
  }

  private createContent2(): Record<string, unknown>[] {
    const content = [];
    for (let i = 0; i < this.itemCount; i++) {
      content.push({
        id: `item2-${i}`,
        title: ` ITEM ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i + 10}&q=95&w=360&h=360`
      });
    }
    return content;
  }

  private changeContentForFirstItem(): void {
    if (this.content && this.content.length > 0) {
      this.content[0] = {
        id: 'item-0-updated',
        title: 'Item 0 UPDATED',
        imageUrl: 'https://via.assets.so/movie.png?id=9999&q=95&w=360&h=360'
      };
    }

    //! trigger reactivity, but this is not the most efficient way for one item change
    // this.content = [...this.content];

    //! directly update the FragmentView content to avoid re-creating all items
    const viewFragment = this.getSubView<FragmentViewView>('baseViewFragment-0');
    if (viewFragment && this.content && this.content.length > 0) {
      viewFragment.updateData(this.content[0]);
    }
  }

}
