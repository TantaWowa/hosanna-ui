// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ComplexDynamicViewRigViewStruct, ComplexDynamicViewRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ComplexDynamicViewRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ComplexDynamicViewRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ComplexDynamicViewRig-generated-struct';
export { ComplexDynamicViewRigViewStruct, ComplexDynamicViewRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('ComplexDynamicViewRig')
export class ComplexDynamicViewRigView extends BaseExampleScreenView<ComplexDynamicViewRigState> {
  @state items: { t: string; i: number }[] = [];
  @state myName: string = 'not bob';

  protected override getViews(): ViewStruct<ViewState>[] {
    let name = 'bob';
    name += 'foo';
    return [VGroup([
      Spacer({ height: 100 }),
      Label({ text: this.myName }),
      HGroup([
        Button({ id: 'u1', text: 'Show 5 items' })
          .onClick(() => {
            this.myName = name;
            this.items = this.createItem(5);
          })
          .isInitialFocus(),
        Button({ id: 'u2', text: 'Show 10 items' })
          .onClick(() => this.items = this.createItem(10))
      ]),
      Spacer({ height: 100 }),

      this.createGrid()
    ])];
  }

  private viewId = 0;

  private createGrid() {
    return GridGroup(
      this.items.map(item => Button({ text: item.t, id: `dynamic-${item.i}` }))
    )
  }

  private createItem(count: number) {
    const items: { t: string; i: number }[] = [];
    for (let i = 0; i < count; i++) {
      this.viewId++;
      items.push({ t: `I ${i + 1} ${this.viewId}`, i: this.viewId });
    }
    return items;
  }
}