// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SafeAreaContainedRigViewStruct, SafeAreaContainedRig } from '@hs-generated/hosanna-ui-examples/rigs/device/SafeAreaContainedRig-generated-struct';

export { SafeAreaContainedRigViewStruct, SafeAreaContainedRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SafeAreaContainedRig')
export class SafeAreaContainedRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const contentWidth = Math.min(620, Math.max(280, width - 48));

    return [
      Group([
        Rectangle({ color: '#19244A', width, height }),
        Rectangle({ color: '#2647A8', width, height: Math.round(height * 0.42) }),
        VGroup([
          Label({
            text: 'CONTAINED',
            color: '#8FB6FF',
            width: contentWidth,
            height: 36,
            fontKey: '~theme.fonts.text-bold-18',
          }),
          Label({
            text: 'Black outside. Everything inside.',
            color: '#FFFFFF',
            width: contentWidth,
            height: 88,
            wrap: true,
            fontKey: '~theme.fonts.heading-32',
          }),
          Label({
            text: 'Use this for screens that should not draw beneath a notch, status bar, home indicator, or system gesture edge.',
            color: '#D7E3FF',
            width: contentWidth,
            height: 108,
            wrap: true,
            fontKey: '~theme.fonts.text-regular-16',
          }),
          Button({
            id: 'safeAreaContainedAction',
            text: 'All content is safe',
            width: contentWidth,
            height: 58,
          }).isInitialFocus(),
        ])
          .itemSpacing(18)
          .translation([Math.round((width - contentWidth) / 2), Math.round(height * 0.16)]),
      ]).width(width).height(height),
    ];
  }
}
