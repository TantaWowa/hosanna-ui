// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DynamicBaseViewRigViewStruct, DynamicBaseViewRig } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicBaseViewRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DynamicBaseViewRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicBaseViewRig-generated-struct';
export { DynamicBaseViewRigViewStruct, DynamicBaseViewRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('DynamicBaseViewRig')
export class DynamicBaseViewRigView extends BaseExampleScreenView<DynamicBaseViewRigState> {
  @state items: string[] = ["one", "two"];
  private itemCount = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [VGroup([
      Spacer({ height: 100 }),
      Label({ text: 'DynamicBaseViewRig' }),
      HGroup([
        Button({ id: 'u1', text: 'Add Item' })
          .onClick(() => this.items = [...this.items, 'Item ' + this.itemCount++])
          .isInitialFocus(),
        Button({ id: 'u2', text: 'Remove Item' })
          .onClick(() => this.items = this.items.slice(0, -1))
      ]),
      Spacer({ height: 100 }),
      GridGroup(
        this.items.map((item) => Button({ text: item }))
      )
    ])];
  }
}