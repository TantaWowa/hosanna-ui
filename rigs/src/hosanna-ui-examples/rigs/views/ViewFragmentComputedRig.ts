// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentComputedRigViewStruct, ViewFragmentComputedRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentComputedRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentComputedRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentComputedRig-generated-struct';
export { ViewFragmentComputedRigViewStruct, ViewFragmentComputedRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { FragmentComputedEditor } from './FragmentComputedEditor';
import { createComputedRigFixtures, IComputedRigFixture } from './ViewFragmentComputedFixtures';

@view('ViewFragmentComputedRig')
export class ViewFragmentComputedRigView extends BaseExampleScreenView<ViewFragmentComputedRigState> {
  private fixtures: IComputedRigFixture[] = createComputedRigFixtures();

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'ViewFragment Computed Variables', width: 900, height: 32, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' }),
        FragmentComputedEditor({
          id: 'fragmentComputedEditor',
          fixtures: this.fixtures,
          isSelected: true,
        }).isInitialFocus(),
      ])
        .translation([60, 50])
        .itemSpacing(10),
    ];
  }
}
