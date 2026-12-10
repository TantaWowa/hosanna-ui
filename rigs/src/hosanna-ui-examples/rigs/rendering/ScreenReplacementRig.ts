// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScreenReplacementRigViewStruct, ScreenReplacementRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/ScreenReplacementRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ScreenReplacementRigState } from '@hs-generated/hosanna-ui-examples/rigs/rendering/ScreenReplacementRig-generated-struct';

export { ScreenReplacementRigViewStruct, ScreenReplacementRig };

import { layoutState, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ScreenReplacementDetailRig } from './ScreenReplacementDetailRig';

interface ScreenReplacementItem {
  id: string;
  title: string;
  imageUrl: string;
}

@view('ScreenReplacementRig')
export class ScreenReplacementRigView extends BaseExampleScreenView<ScreenReplacementRigState> {
  @state private selectedTab = 'featured';
  @layoutState private contentState = 'empty';
  @state private dataSource = new CollectionViewDataSource([]);

  protected override showUniversalBackButton = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const margin = 64;
    const top = 108;
    const buttonWidth = 260;
    const buttonStyleKey = 'controls.Button.springboard';
    return [
      Group([
        Rectangle({ width, height, color: '#07111FFF' }),
        Label({
          id: 'screenReplacementTitle',
          text: 'SCREEN REPLACEMENT',
          width: width - margin * 2,
          height: 48,
          color: '#FFFFFFFF',
          fontKey: '~theme.fonts.heading-32',
        }).translation([margin, 28]),
        HGroup([
          Button({
            id: 'screenReplacementFeaturedTab',
            text: 'Featured',
            width: buttonWidth,
            height: 56,
          })
            .styleKey(buttonStyleKey)
            .onClick(() => this.selectTab('featured'))
            .isInitialFocus(),
          Button({
            id: 'screenReplacementLatestTab',
            text: 'Latest',
            width: buttonWidth,
            height: 56,
          }).styleKey(buttonStyleKey).onClick(() => this.selectTab('latest')),
        ]).itemSpacing(12).translation([margin, top]),
        Label({
          id: 'screenReplacementStatus',
          text: `${this.contentState}:${this.selectedTab}`,
          width: width - margin * 2,
          height: 34,
          color: '#7DD3FCFF',
          fontKey: '~theme.fonts.text-regular-16',
        }).translation([margin, top + 70]),
        this.contentState === 'empty'
          ? Label({
            id: 'screenReplacementEmpty',
            text: 'Deterministic empty state',
            width: width - margin * 2,
            height: 56,
            color: '#CBD5E1FF',
            fontKey: '~theme.fonts.text-regular-16',
          }).translation([margin, top + 120])
          : CollectionView({
            id: 'screenReplacementCollection',
            dataSource: this.dataSource,
            translation: [margin, top + 108],
          }).width(width - margin * 2).height(Math.max(220, height - top - 300)),
        Button({
          id: 'screenReplacementLoad',
          text: this.contentState === 'empty' ? 'Load local' : 'Reset',
          width: buttonWidth,
          height: 56,
        }).styleKey(buttonStyleKey).translation([margin, height - 150]).onClick(() => this.toggleContent()),
        Button({
          id: 'screenReplacementOpen',
          text: 'Open detail',
          width: buttonWidth,
          height: 56,
        })
          .styleKey(buttonStyleKey)
          .translation([margin + buttonWidth + 12, height - 150])
          .onClick(() => this.present(ScreenReplacementDetailRig())),
      ]).id('screenReplacementRoot').width(width).height(height),
    ];
  }

  private selectTab(section: string): void {
    this.selectedTab = section;
    if (this.contentState === 'loaded') {
      this.dataSource = this.makeDataSource(section);
    }
  }

  private toggleContent(): void {
    if (this.contentState === 'loaded') {
      this.contentState = 'empty';
      this.dataSource = new CollectionViewDataSource([]);
      return;
    }
    this.contentState = 'loaded';
    this.dataSource = this.makeDataSource(this.selectedTab);
  }

  private makeDataSource(section: string): CollectionViewDataSource {
    const items: ScreenReplacementItem[] = Array.from({ length: 2 }, (_, index) => ({
      id: `${section}-${index}`,
      title: `${section === 'featured' ? 'Featured' : 'Latest'} ${index + 1}`,
      imageUrl: 'pkg:/assets/images/hosanna-logo@res.jpg',
    }));
    const row: ICollectionViewDataSourceRow<
      { label: string },
      ScreenReplacementItem
    > = {
      id: `${section}-row`,
      settingsKey: 'rows.regular',
      data: { label: section === 'featured' ? 'Featured locally' : 'Latest locally' },
      items,
    };
    const dataSource = new CollectionViewDataSource([]);
    dataSource.appendRows([row], undefined, true);
    return dataSource;
  }
}
