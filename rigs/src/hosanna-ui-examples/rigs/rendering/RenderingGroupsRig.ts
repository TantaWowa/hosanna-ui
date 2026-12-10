// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RenderingGroupsRigViewStruct, RenderingGroupsRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/RenderingGroupsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RenderingGroupsRigState } from '@hs-generated/hosanna-ui-examples/rigs/rendering/RenderingGroupsRig-generated-struct';
export { RenderingGroupsRigViewStruct, RenderingGroupsRig };

import {
  SGHorizontalAlignment,
  SGVerticalAlignment,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const FONT_REGULAR = 'pkg:/assets/fonts/Poppins-Regular.ttf,20';
const FONT_TITLE = 'pkg:/assets/fonts/Poppins-Medium.ttf,28';
const PANEL_WIDTH = 520;
const PANEL_HEIGHT = 390;

@view('RenderingGroupsRig')
export class RenderingGroupsRigView extends BaseExampleScreenView<RenderingGroupsRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {

    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111FFF' }),
        Label({
          id: 'renderingGroupsTitle',
          text: 'HGroup, VGroup and GridGroup measurement + alignment',
          width: 1760,
          height: 52,
          color: '#FFFFFFFF',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,34',
        }).translation([80, 28]),
        this.panel('AUTO VGROUP · 180 × 200', 80, 110, this.autoVGroup()),
        this.panel('AUTO HGROUP · 360 × 90', 700, 110, this.autoHGroup()),
        this.panel('AUTO GRID · 340 × 156', 1320, 110, this.autoGrid()),
        this.panel('FIXED VGROUP · CENTER / BOTTOM', 80, 570, this.fixedVGroup()),
        this.panel('FIXED HGROUP · RIGHT / CENTER', 700, 570, this.fixedHGroup()),
        this.panel('FIXED GRID · CENTER / BOTTOM', 1320, 570, this.fixedGrid()),
      ]).id('renderingGroupsRoot'),
    ];
  }

  private panel(
    title: string,
    x: number,
    y: number,
    content: ViewStruct<ViewState>,
    panelWidth = PANEL_WIDTH,
  ): ViewStruct<ViewState> {
    const isCompact = panelWidth < PANEL_WIDTH;
    return Group([
      Rectangle({ width: panelWidth, height: PANEL_HEIGHT, color: '#101C2CFF' }),
      Label({
        text: title,
        width: panelWidth - 40,
        height: isCompact ? 40 : 48,
        color: '#CFE5FFFF',
        fontKey: isCompact ? 'pkg:/assets/fonts/Poppins-Medium.ttf,21' : FONT_TITLE,
      }).translation([20, 16]),
      Rectangle({ width: panelWidth - 56, height: PANEL_HEIGHT - 94, color: '#263850FF' })
        .translation([28, 74]),
      content
        .translation([28, 74]),
    ])
      .width(panelWidth)
      .height(PANEL_HEIGHT)
      .translation([x, y]);
  }

  private autoVGroup(scale = 1): ViewStruct<ViewState> {
    return VGroup([
      this.block('renderingAutoV0', 120, 40, '#FF5263FF', '120×40', scale),
      this.block('renderingAutoV1', 180, 60, '#49D6C8FF', '180×60', scale),
      this.block('renderingAutoV2', 90, 80, '#FFCB47FF', '90×80', scale),
    ])
      .id('renderingAutoVGroup')
      .itemSpacing(10 * scale);
  }

  private autoHGroup(scale = 1): ViewStruct<ViewState> {
    return HGroup([
      this.block('renderingAutoH0', 100, 70, '#FF5263FF', '100', scale),
      this.block('renderingAutoH1', 150, 40, '#49D6C8FF', '150', scale),
      this.block('renderingAutoH2', 80, 90, '#FFCB47FF', '80', scale),
    ])
      .id('renderingAutoHGroup')
      .itemSpacing(15 * scale);
  }

  private autoGrid(scale = 1): ViewStruct<ViewState> {
    return GridGroup(Array.from({ length: 6 }, (_, index) =>
      this.block(
        `renderingAutoGrid${index}`,
        100,
        70,
        index % 2 === 0 ? '#7C68EEFF' : '#3FB7E9FF',
        String(index + 1),
        scale,
      )))
      .id('renderingAutoGridGroup')
      .columns(3)
      .itemSpacing([20 * scale, 16 * scale]);
  }

  private fixedVGroup(scale = 1): ViewStruct<ViewState> {
    return VGroup([
      this.block('renderingFixedV0', 120, 40, '#FF5263FF', '120×40', scale),
      this.block('renderingFixedV1', 180, 60, '#49D6C8FF', '180×60', scale),
      this.block('renderingFixedV2', 90, 80, '#FFCB47FF', '90×80', scale),
    ])
      .id('renderingFixedVGroup')
      .width(320 * scale)
      .height(230 * scale)
      .itemSpacing(10 * scale)
      .horizAlignment(SGHorizontalAlignment.Center)
      .vertAlignment(SGVerticalAlignment.Bottom);
  }

  private fixedHGroup(scale = 1): ViewStruct<ViewState> {
    return HGroup([
      this.block('renderingFixedH0', 100, 70, '#FF5263FF', '100', scale),
      this.block('renderingFixedH1', 150, 40, '#49D6C8FF', '150', scale),
      this.block('renderingFixedH2', 80, 90, '#FFCB47FF', '80', scale),
    ])
      .id('renderingFixedHGroup')
      .width(420 * scale)
      .height(200 * scale)
      .itemSpacing(15 * scale)
      .horizAlignment(SGHorizontalAlignment.Right)
      .vertAlignment(SGVerticalAlignment.Center);
  }

  private fixedGrid(scale = 1): ViewStruct<ViewState> {
    return GridGroup(Array.from({ length: 6 }, (_, index) =>
      this.block(
        `renderingFixedGrid${index}`,
        100,
        70,
        index % 2 === 0 ? '#7C68EEFF' : '#3FB7E9FF',
        String(index + 1),
        scale,
      )))
      .id('renderingFixedGridGroup')
      .columns(3)
      .width(420 * scale)
      .height(240 * scale)
      .itemSpacing([20 * scale, 16 * scale])
      .horizAlignment(SGHorizontalAlignment.Center)
      .vertAlignment(SGVerticalAlignment.Bottom);
  }

  private block(
    id: string,
    width: number,
    height: number,
    color: string,
    text: string,
    scale = 1,
  ): ViewStruct<ViewState> {
    const renderedWidth = width * scale;
    const renderedHeight = height * scale;
    let fontKey = FONT_REGULAR;
    if (scale !== 1) {
      const fontSize = Math.round(Math.max(13, 20 * scale));
      fontKey = `pkg:/assets/fonts/Poppins-Regular.ttf,${fontSize}`;
    }
    return Group([
      Rectangle({ width: renderedWidth, height: renderedHeight, color }),
      Label({
        text,
        width: renderedWidth,
        height: renderedHeight,
        color: '#07111FFF',
        fontKey,
        horizontalAlignment: SGHorizontalAlignment.Center,
        verticalAlignment: SGVerticalAlignment.Center,
      }),
    ]).id(id).width(renderedWidth).height(renderedHeight);
  }
}
