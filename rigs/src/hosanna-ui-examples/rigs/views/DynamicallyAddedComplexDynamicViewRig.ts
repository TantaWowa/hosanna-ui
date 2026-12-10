// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DynamicallyAddedComplexDynamicViewRigViewStruct, DynamicallyAddedComplexDynamicViewRig } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicallyAddedComplexDynamicViewRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DynamicallyAddedComplexDynamicViewRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicallyAddedComplexDynamicViewRig-generated-struct';
export { DynamicallyAddedComplexDynamicViewRigViewStruct, DynamicallyAddedComplexDynamicViewRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('DynamicallyAddedComplexDynamicViewRig')
export class DynamicallyAddedComplexDynamicViewRigView extends BaseExampleScreenView<DynamicallyAddedComplexDynamicViewRigState> {
  @state items: string[] = [];
  @state isShowingGroup = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [VGroup([
      Spacer({ height: 100 }),
      Label({ text: 'DynamicBaseViewRig' }),
      Button({ text: 'Show Group' })
        .onClick(() => this.isShowingGroup = !this.isShowingGroup)
        .isInitialFocus(),
      (this.isShowingGroup ?
        VGroup([HGroup([
          Button({ text: 'Show 5 items' })
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .onClick(() => this.items = this.createItem(5) as any),
          Button({ text: 'Show 10 items' })
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .onClick(() => this.items = this.createItem(10) as any)
        ]),
        this.createGrid()
        ])
        : Spacer({}).id('nothing')),
      Spacer({ height: 100 }),


    ])];
  }

  private viewId = 0;

  private createGrid() {
    return GridGroup(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.items.map((item: any) => Button({ text: item.t }))
    )
  }

  private createItem(count: number) {
    const items = [];
    for (let i = 0; i < count; i++) {
      this.viewId++;
      items.push({ t: `I ${i + 1} ${this.viewId}`, i: this.viewId });
    }
    return items;
  }
}