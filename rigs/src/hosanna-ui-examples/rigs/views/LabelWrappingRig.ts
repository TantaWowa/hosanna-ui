// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LabelWrappingRigViewStruct, LabelWrappingRig } from '@hs-generated/hosanna-ui-examples/rigs/views/LabelWrappingRig-generated-struct';

export { LabelWrappingRigViewStruct, LabelWrappingRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { ScrollView, ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('LabelWrappingRig')
export class LabelWrappingRigView extends BaseExampleScreenView<ViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const topOffset = 140;
    const contentWidth = 1480;
    type LabelExampleState = {
      wrap?: boolean;
      maxLines?: number;
      ellipsisText?: string;
      ellipsizeOnBoundary?: boolean;
      fontKey: string;
      horizontalAlignment?: number;
      verticalAlignment?: number;
    };
    const examples: Array<{
      title: string;
      state: LabelExampleState;
      text: string;
      width: number;
      height: number;
    }> = [
      {
        title: 'No wrap (single line, clip)',
        state: {
          wrap: false,
          maxLines: 1,
          ellipsisText: '',
          ellipsizeOnBoundary: false,
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,24',
        },
        text: 'This is a very long line of text that should not wrap and will clip at the label width.',
        width: 420,
        height: 40,
      },
      {
        title: 'Wrap (multi-line)',
        state: { wrap: true, maxLines: 0, fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,22' },
        text: 'Wrapping text across multiple lines with different widths to demonstrate how wrapping behaves.',
        width: 380,
        height: 0,
      },
      {
        title: 'Max lines = 2 + ellipsis',
        state: {
          wrap: true,
          maxLines: 2,
          ellipsisText: '\u2026',
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,22',
        },
        text: 'This label should wrap but be constrained to two lines and then show an ellipsis at the end when the text is too long to fit within the allowed number of lines.',
        width: 500,
        height: 0,
      },
      {
        title: 'Ellipsis on boundary (no wrap)',
        state: {
          wrap: false,
          maxLines: 1,
          ellipsisText: '\u2026',
          ellipsizeOnBoundary: true,
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,32',
        },
        text: 'This should ellipsize exactly on the boundary and not wrap to the next line.',
        width: 420,
        height: 40,
      },
      {
        title: 'Three lines centered alignment',
        state: {
          wrap: true,
          maxLines: 3,
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,22',
          horizontalAlignment: 1,
          verticalAlignment: 1,
        },
        text: 'Center aligned multi-line text over three lines if needed. Different length content here to showcase alignment interactions with wrapping and line limits.',
        width: 520,
        height: 160,
      },
      {
        title: 'Small width with wrap',
        state: { wrap: true, maxLines: 0, fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,18' },
        text: 'Very small width forces more wrapping and taller label height.',
        width: 220,
        height: 0,
      },
      {
        title: 'Right aligned ellipsis boundary',
        state: {
          wrap: false,
          maxLines: 1,
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,24',
          ellipsisText: '\u2026',
          ellipsizeOnBoundary: true,
          horizontalAlignment: 2,
        },
        text: 'Right aligned with ellipsis at boundary to demonstrate truncation from the right side.',
        width: 460,
        height: 40,
      },
      ];

    const cells = examples.map((ex, index) =>
      VGroup([
        Label({
          id: `labelWrappingTitle${index}`,
          text: ex.title,
          color: '#cccccc',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,18',
          width: ex.width,
          height: 30,
        }).canReceiveFocus(true),
        Label({
          id: `labelWrappingBody${index}`,
          text: ex.text,
          color: '#ffffff',
          fontKey: ex.state.fontKey,
          width: ex.width,
          height: ex.height,
          wrap: ex.state.wrap,
          maxLines: ex.state.maxLines,
          ellipsisText: ex.state.ellipsisText,
          ellipsizeOnBoundary: ex.state.ellipsizeOnBoundary,
          horizontalAlignment: ex.state.horizontalAlignment,
          verticalAlignment: ex.state.verticalAlignment,
        }).canReceiveFocus(true)
      ]).itemSpacing(8)
    );

    return [
      ScrollView([
        GridGroup(cells)
          .columns(2)
          .itemSpacing([60, 40])
      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportHeight(900)
        .viewportWidth(contentWidth)
        .translation([220, topOffset])
    ];
  }
}
