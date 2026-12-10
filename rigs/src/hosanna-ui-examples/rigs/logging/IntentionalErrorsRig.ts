// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { IntentionalErrorsRigViewStruct, IntentionalErrorsRig } from '@hs-generated/hosanna-ui-examples/rigs/logging/IntentionalErrorsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { IntentionalErrorsRigState } from '@hs-generated/hosanna-ui-examples/rigs/logging/IntentionalErrorsRig-generated-struct';
export { IntentionalErrorsRigViewStruct, IntentionalErrorsRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollView, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { DebugErrorFieldOwner } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import type { IDebugErrorFieldMap } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';

@view('IntentionalErrorsRig')
export class IntentionalErrorsRigView extends BaseExampleScreenView<IntentionalErrorsRigState> {
  private _errorsRegistered = false;

  @state dataSource = new CollectionViewDataSource([
    {
      id: 'error-row',
      settingsKey: 'rows.list',
      items: [{ id: 'item1', title: 'Item with error', imageUrl: 'https://bad-uri.example/invalid.png' }] as unknown as IIdentifiable[],
      data: { label: 'Error row' },
    },
  ]);

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Label with intentional error 1', fontKey: 'Medium,24' }),
        Label({ text: 'Label with intentional error 2', fontKey: 'Medium,24' }),
        Label({ text: 'Label with type-mismatch style error', fontKey: 'Medium,24' }),
        Image({ imageUri: 'https://example.com/intentional-bad-uri.png' }),
        Button({ text: 'Button with intentional error' }).id('errorButton'),
        ScrollView([
          VGroup([
            Label({ text: 'Label inside ScrollView with error', fontKey: 'Medium,24' }),
          ]).itemSpacing(8),
        ])
          .id('errorScrollView')
          .verticalAlignment(ScrollVerticalAlignment.Top),
        CollectionView({ id: 'errorCollectionView' })
          .dataSource(this.dataSource)
          .scale([0.5, 0.5]),
      ])
        .translation([50, 80])
        .itemSpacing(24),
    ];
  }

  override layoutAt(
    x: number,
    y: number,
    parentWidth: number,
    parentHeight: number
  ): void {
    super.layoutAt(x, y, parentWidth, parentHeight);
    if (this._errorsRegistered) return;
    const group = this.children[0];
    if (!group?.children?.length) return;
    const kids = group.children as BaseView<ViewState>[];
    const labelErrorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'fontKey',
      [DebugErrorFieldOwner.SG]: 'font',
    };
    const imageErrorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'imageUri',
      [DebugErrorFieldOwner.SG]: 'uri',
    };
    const buttonErrorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'text,title',
      [DebugErrorFieldOwner.SG]: 'text',
    };
    const scrollViewErrorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'viewportWidth',
      [DebugErrorFieldOwner.SG]: 'viewportWidth',
    };
    const collectionViewErrorField: IDebugErrorFieldMap = {
      [DebugErrorFieldOwner.Hosanna]: 'dataSource',
      [DebugErrorFieldOwner.SG]: 'dataSource',
    };
    if (kids[0] && typeof kids[0].registerControlWithErrorMessage === 'function') {
      kids[0].registerControlWithErrorMessage('Intentional label error 1', labelErrorField);
    }
    if (kids[1] && typeof kids[1].registerControlWithErrorMessage === 'function') {
      kids[1].registerControlWithErrorMessage('Intentional label error 2', labelErrorField);
    }
    if (kids[2] && typeof kids[2].registerControlWithErrorMessage === 'function') {
      kids[2].registerControlWithErrorMessage('Intentional type mismatch (simulated)', labelErrorField);
    }
    if (kids[3] && typeof kids[3].registerControlWithErrorMessage === 'function') {
      kids[3].registerControlWithErrorMessage('Intentional poster/image error (bad uri)', imageErrorField);
    }
    if (kids[4] && typeof kids[4].registerControlWithErrorMessage === 'function') {
      kids[4].registerControlWithErrorMessage('Intentional button error', buttonErrorField);
    }
    if (kids[5] && typeof kids[5].registerControlWithErrorMessage === 'function') {
      kids[5].registerControlWithErrorMessage('Intentional ScrollView error', scrollViewErrorField);
    }
    if (kids[6] && typeof kids[6].registerControlWithErrorMessage === 'function') {
      kids[6].registerControlWithErrorMessage('Intentional CollectionView error', collectionViewErrorField);
    }
    if (kids[5]?.children?.length) {
      const scrollContent = kids[5].children[0];
      const scrollLabel = scrollContent?.children?.[0];
      if (scrollLabel && typeof scrollLabel.registerControlWithErrorMessage === 'function') {
        scrollLabel.registerControlWithErrorMessage('Intentional label error inside ScrollView', labelErrorField);
      }
    }
    this._errorsRegistered = true;
  }
}
