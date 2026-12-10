// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentInlineConstraintRigViewStruct, ViewFragmentInlineConstraintRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentInlineConstraintRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentInlineConstraintRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentInlineConstraintRig-generated-struct';
export { ViewFragmentInlineConstraintRigViewStruct, ViewFragmentInlineConstraintRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { FragmentConstraintEditor } from './FragmentConstraintEditor';
import { createInlineConstraintRigFixtures, IConstraintRigFixture } from './ViewFragmentConstraintFixtures';

@view('ViewFragmentInlineConstraintRig')
export class ViewFragmentInlineConstraintRigView extends BaseExampleScreenView<ViewFragmentInlineConstraintRigState> {
  private fixtures: IConstraintRigFixture[] = createInlineConstraintRigFixtures();

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'ViewFragment Inline Constraints', width: 900, height: 32, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' }),
        FragmentConstraintEditor({
          id: 'fragmentInlineConstraintEditor',
          fixtures: this.fixtures,
          isSelected: true,
        }).isInitialFocus(),
      ])
        .translation([60, 50])
        .itemSpacing(10),
    ];
  }
}
