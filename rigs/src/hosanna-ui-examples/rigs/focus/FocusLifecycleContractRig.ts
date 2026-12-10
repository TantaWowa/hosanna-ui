// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FocusLifecycleContractRigViewStruct, FocusLifecycleContractRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/FocusLifecycleContractRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FocusLifecycleContractRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/FocusLifecycleContractRig-generated-struct';

export {
  FocusLifecycleContractRigViewStruct,
  FocusLifecycleContractRig,
};

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import {
  FocusChildChangeEvent,
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('FocusLifecycleContractRig')
export class FocusLifecycleContractRigView
  extends BaseExampleScreenView<FocusLifecycleContractRigState> {
  @state private parentFocusCount = 0;
  @state private parentBlurCount = 0;
  @state private focusedChildChangeCount = 0;
  @state private lastFocusedChildId = 'none';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Focus lifecycle contract',
          width: 1200,
          height: 60,
        }),
        HGroup([
          VGroup([
            Button({
              id: 'focusLifecycleChildA',
              text: 'Child A',
              width: 320,
              height: 64,
            }),
            Button({
              id: 'focusLifecycleChildB',
              text: 'Child B',
              width: 320,
              height: 64,
            }),
            Button({
              id: 'focusLifecycleChildC',
              text: 'Child C',
              width: 320,
              height: 64,
            }),
          ])
            .id('focusLifecycleParent')
            .canReceiveFocus(true)
            .isInitialFocus()
            .itemSpacing(20)
            .nextFocusMap({ right: 'focusLifecycleExit' })
            .onFocus(() => {
              this.parentFocusCount++;
              const focusTarget = this.getSubView(
                this.lastFocusedChildId === 'none'
                  ? 'focusLifecycleChildA'
                  : this.lastFocusedChildId,
                true,
              );
              if (focusTarget) {
                this.focusManager.setFocus(focusTarget);
              }
            })
            .onBlur(() => {
              this.parentBlurCount++;
            })
            .onFocusedChildChange((event: FocusChildChangeEvent) => {
              this.focusedChildChangeCount++;
              this.lastFocusedChildId = event.focusTarget.id;
            }),
          Button({
            id: 'focusLifecycleExit',
            text: 'Outside parent',
            width: 360,
            height: 64,
          }).nextFocusMap({ left: 'focusLifecycleParent' }),
        ]).itemSpacing(160),
        HGroup([
          Label({
            id: 'focusLifecycleParentFocusCount',
            text: `Parent focus: ${this.parentFocusCount}`,
            width: 300,
          }),
          Label({
            id: 'focusLifecycleParentBlurCount',
            text: `Parent blur: ${this.parentBlurCount}`,
            width: 300,
          }),
          Label({
            id: 'focusLifecycleChildChangeCount',
            text: `Child changes: ${this.focusedChildChangeCount}`,
            width: 340,
          }),
          Label({
            id: 'focusLifecycleLastChild',
            text: `Last child: ${this.lastFocusedChildId}`,
            width: 500,
          }),
        ]).itemSpacing(24),
      ])
        .id('focusLifecycleContract')
        .itemSpacing(48)
        .translation([120, 100]),
    ];
  }
}
