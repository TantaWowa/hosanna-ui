// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ReparentTransactionRigViewStruct, ReparentTransactionRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/ReparentTransactionRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ReparentTransactionRigState } from '@hs-generated/hosanna-ui-examples/rigs/rendering/ReparentTransactionRig-generated-struct';

export { ReparentTransactionRigViewStruct, ReparentTransactionRig };

import { layoutState, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const REPARENT_CHILD_COUNT = 24;

@view('ReparentTransactionRig')
export class ReparentTransactionRigView extends BaseExampleScreenView<ReparentTransactionRigState> {
  @layoutState private reversed = false;

  protected override showUniversalBackButton = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const margin = 64;
    const gutter = 32;
    const top = 116;
    const footerHeight = 96;
    const panelWidth = Math.floor((width - margin * 2 - gutter) / 2);
    const panelHeight = height - top - footerHeight - margin;
    const buttonStyleKey = 'controls.Button.springboard';
    const leftChildren: ViewStruct<ViewState>[] = [];
    const rightChildren: ViewStruct<ViewState>[] = [];

    for (let index = 0; index < REPARENT_CHILD_COUNT; index++) {
      const child = this.reparentChild(index, panelWidth, panelHeight);
      const belongsOnLeft = (index % 2 === 0) !== this.reversed;
      (belongsOnLeft ? leftChildren : rightChildren).push(child);
    }

    if (this.reversed) {
      leftChildren.reverse();
      rightChildren.reverse();
    }

    return [
      Group([
        Rectangle({ width, height, color: '#06101FFF' }),
        Label({
          id: 'reparentTitle',
          text: 'REPARENT TRANSACTION',
          width: width - margin * 2,
          height: 44,
          color: '#FFFFFFFF',
          fontKey: '~theme.fonts.heading-32',
        }).translation([margin, 34]),
        Label({
          id: 'reparentStatus',
          text: this.reversed ? 'phase-b' : 'phase-a',
          width: width - margin * 2,
          height: 32,
          color: '#7DD3FCFF',
          fontKey: '~theme.fonts.text-regular-16',
        }).translation([margin, 78]),
        this.parentPanel(
          'reparentParentA',
          'PARENT A',
          leftChildren,
          panelWidth,
          panelHeight,
          margin,
          top,
          '#153B5CFF',
        ),
        this.parentPanel(
          'reparentParentB',
          'PARENT B',
          rightChildren,
          panelWidth,
          panelHeight,
          margin + panelWidth + gutter,
          top,
          '#3D245CFF',
        ),
        Button({
          id: 'reparentToggle',
          text: this.reversed ? 'Restore' : 'Swap',
          width: Math.min(460, width - margin * 2),
          height: 64,
        })
          .styleKey(buttonStyleKey)
          .translation([margin, height - footerHeight])
          .onClick(() => this.reversed = !this.reversed)
          .isInitialFocus(),
      ]).id('reparentRoot').width(width).height(height),
    ];
  }

  private parentPanel(
    id: string,
    label: string,
    children: ViewStruct<ViewState>[],
    width: number,
    height: number,
    x: number,
    y: number,
    color: string,
  ): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width, height, color }),
      Label({
        text: label,
        width: width - 24,
        height: 28,
        color: '#E0F2FEFF',
        fontKey: '~theme.fonts.text-bold-18',
      }).translation([12, 8]),
      ...children,
    ]).id(id).width(width).height(height).translation([x, y]);
  }

  private reparentChild(
    index: number,
    panelWidth: number,
    panelHeight: number,
  ): ViewStruct<ViewState> {
    const columns = 3;
    const slot = Math.floor(index / 2);
    const rows = Math.ceil((REPARENT_CHILD_COUNT / 2) / columns);
    const cellGap = 9;
    const availableWidth = panelWidth - 24;
    const availableHeight = panelHeight - 48;
    const cellWidth = Math.floor((availableWidth - cellGap * (columns - 1)) / columns);
    const cellHeight = Math.floor((availableHeight - cellGap * (rows - 1)) / rows);
    const column = slot % columns;
    const row = Math.floor(slot / columns);

    return Group([
      Rectangle({
        width: cellWidth,
        height: cellHeight,
        color: index % 2 === 0 ? '#0EA5E9FF' : '#A855F7FF',
      }),
      Label({
        text: `${index + 1}`,
        width: cellWidth,
        height: cellHeight,
        color: '#FFFFFFFF',
        fontKey: '~theme.fonts.text-bold-18',
      }),
    ])
      .id(`reparentChild${index}`)
      .width(cellWidth)
      .height(cellHeight)
      .translation([
        12 + column * (cellWidth + cellGap),
        40 + row * (cellHeight + cellGap),
      ]);
  }
}
