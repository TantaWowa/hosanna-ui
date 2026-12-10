// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentConstraintEfficientRigViewStruct, ViewFragmentConstraintEfficientRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentConstraintEfficientRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentConstraintEfficientRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ViewFragmentConstraintEfficientRig-generated-struct';
export { ViewFragmentConstraintEfficientRigViewStruct, ViewFragmentConstraintEfficientRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { FragmentConstraintEditor } from './FragmentConstraintEditor';
import { createEfficientConstraintRigFixtures, IConstraintRigFixture } from './ViewFragmentConstraintFixtures';

@view('ViewFragmentConstraintEfficientRig')
export class ViewFragmentConstraintEfficientRigView extends BaseExampleScreenView<ViewFragmentConstraintEfficientRigState> {
  private fixtures: IConstraintRigFixture[] = createEfficientConstraintRigFixtures();

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'ViewFragment Constraints Efficient', width: 900, height: 32, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff' }),
        FragmentConstraintEditor({
          id: 'fragmentConstraintEfficientEditor',
          fixtures: this.fixtures,
          isSelected: true,
        }).isInitialFocus(),
      ])
        .translation([60, 50])
        .itemSpacing(10),
    ];
  }
}
