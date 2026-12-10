// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HeroRowViewStruct, HeroRow } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/HeroRow-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HeroRowState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/HeroRow-generated-struct';
export { HeroRowViewStruct, HeroRow };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { pushDetailsScreenForHibernateTest } from './CollectionViewMixedRowsRig';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';

@view('HeroRow')
export class HeroRowView extends BaseView<HeroRowState> {
  @state row?: ICollectionViewDataSourceRow;

  protected override getViews(): ViewStruct<ViewState>[] {

    return [
      Rectangle({
        id: 'bg',
        width: 1920,
        height: 1080,
        color: '#0fff0080'
      }),
      VGroup([
        Label({ text: 'Mixed-row hibernation proof' }),
      ]).translation([0, 0]),
      HGroup([
        Button({
          id: 'btn1',
          text: 'Open nested proof',
          width: 400,
          height: 100,
        })
          .onClick(() => pushDetailsScreenForHibernateTest(this))
          .isInitialFocus(),

        Button({
          id: 'btn2',
          text: 'Sibling focus proof',
          width: 400,
          height: 100,
        })
      ])
        .translation([760, 200]),

      VGroup([
        Label({ text: 'Return to verify collection reuse' }),
      ]).translation([0, 400]),
    ];
  }
}
