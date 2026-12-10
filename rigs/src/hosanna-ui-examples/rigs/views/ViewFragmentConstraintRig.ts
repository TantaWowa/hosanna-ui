// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentConstraintRigViewStruct, ViewFragmentConstraintRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentConstraintRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentConstraintRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentConstraintRig-generated-struct';
export { ViewFragmentConstraintRigViewStruct, ViewFragmentConstraintRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { FragmentConstraintEditor } from './FragmentConstraintEditor';
import { createConstraintRigFixtures, IConstraintRigFixture } from './ViewFragmentConstraintFixtures';

@view('ViewFragmentConstraintRig')
export class ViewFragmentConstraintRigView extends BaseExampleScreenView<ViewFragmentConstraintRigState> {
  private fixtures: IConstraintRigFixture[] = createConstraintRigFixtures();

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'ViewFragment Constraints', width: 900, height: 32, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' }),
        FragmentConstraintEditor({
          id: 'fragmentConstraintEditor',
          fixtures: this.fixtures,
          isSelected: true,
        }).isInitialFocus(),
      ])
        .translation([60, 50])
        .itemSpacing(10),
    ];
  }
}
