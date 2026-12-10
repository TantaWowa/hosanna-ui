// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterEffectConfigRigViewStruct, PosterEffectConfigRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectConfigRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { PosterEffectConfigRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterEffectConfigRig-generated-struct';
export { PosterEffectConfigRigViewStruct, PosterEffectConfigRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ISGNEffect, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';

@view('PosterEffectConfigRig')
export class PosterEffectConfigRigView extends BaseExampleScreenView<PosterEffectConfigRigState> {
  @state private effectStyleKey = 'rigRounded';
  @state private generation = 0;
  @state private capability = 'Checking Effect support';
  private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    this.dataSource.appendRows([{ id: 'effectCells', settingsKey: 'rows.effectRig', data: {}, items: this.items() }], undefined, true);
  }

  override onAppear(): void {
    super.onAppear();
    const poster = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    this.capability = !poster.hasField('effect') ? 'Effect unavailable on this OS'
      : CreateObject<ISGNEffect>('roSGNode', 'Effect').supported ? 'Effect.supported: true' : 'Effect.supported: false';
  }

  private items(): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let index = 0; index < 24; index++) items.push({
      id: `effect-${this.generation}-${index}`, title: `Cell ${index + 1} / set ${this.generation}`,
      imageUrl: 'pkg:/assets/images/rigs/paris.jpg',
    });
    return items;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#10243A' }),
      Label({ text: 'Poster Effect config parity', width: 1700, height: 70, fontKey: 'LargeBold,42' }).translation([120,80]),
      Label({ id: 'posterEffectMode', text: `Image style: ${this.effectStyleKey || 'none'} | 24 pooled cells | set ${this.generation}`, width: 1700, height: 50, fontKey: 'Medium,25' }).translation([120,160]),
      Label({ id: 'posterEffectCapability', text: this.capability, width: 1700, height: 40, fontKey: 'Medium,24' }).translation([120,210]),
      Image({ id: 'posterEffectImage', width: 300, height: 170, imageUri: 'pkg:/assets/images/rigs/paris.jpg', effectStyleKey: this.effectStyleKey }).styleKey('controls.Image.effectRig').translation([120,270]),
      Rectangle({ id: 'posterEffectRectangle', width: 300, height: 170, color: '#00C8FF', effectStyleKey: 'rigAsymmetric' }).translation([530,270]),
      Rectangle({ id: 'posterEffectPill', width: 300, height: 170, color: '#00C8FF', effectStyleKey: 'rigPill' }).translation([940,270]),
      Rectangle({ id: 'posterEffectCircle', width: 170, height: 170, color: '#00C8FF', effectStyleKey: 'rigCircle' }).translation([1350,270]),
      Label({ text: 'Image config', width: 360, height: 50, fontKey: 'Medium,25' }).translation([120,470]),
      Label({ text: 'Asymmetric rectangle', width: 360, height: 50, fontKey: 'Medium,25' }).translation([530,470]),
      Label({ text: 'Pill', width: 360, height: 50, fontKey: 'Medium,25' }).translation([940,470]),
      Label({ text: 'Circle', width: 360, height: 50, fontKey: 'Medium,25' }).translation([1350,470]),
      VGroup([
        CollectionView({ id: 'posterEffectCells', width: 1680, height: 270, dataSource: this.dataSource }).styleKey('controls.CollectionView.effectRig'),
        HGroup([
          Button({ id: 'posterEffectChange', text: 'Change image', width: 330, height: 64 }).isInitialFocus().onClick(() => { this.effectStyleKey = this.effectStyleKey === 'rigRounded' ? 'rigAsymmetric' : 'rigRounded'; }),
          Button({ id: 'posterEffectClear', text: 'Clear effect', width: 330, height: 64 }).onClick(() => { this.effectStyleKey = ''; }),
          Button({ id: 'posterEffectRebind', text: 'Rebind cells', width: 330, height: 64 }).onClick(() => {
            this.generation++;
            this.dataSource.replaceAllRows([{ id: 'effectCells', settingsKey: 'rows.effectRig', data: {}, items: this.items() }]);
          }),
        ]).height(64).itemSpacing(50),
      ]).itemSpacing(60).translation([120,570]),
      Label({ text: 'Up to cells, Left/Right to scroll; focus changes the image border through app config.', width: 1680, height: 48, fontKey: 'Medium,24' }).translation([120,1000]),
    ];
  }
}
