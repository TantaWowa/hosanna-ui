// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LeadingEdgeRailFocusRig, LeadingEdgeRailFocusRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/LeadingEdgeRailFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LeadingEdgeRailFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/LeadingEdgeRailFocusRig-generated-struct';
export { LeadingEdgeRailFocusRig, LeadingEdgeRailFocusRigViewStruct };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, ICollectionViewFocusIndicatorAppearance,
  IRowCallbacksProvider, RowCallbackType, RowFocusAnimationStrategy, VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'leadingEdgeRailCollection';
const DEFAULT_CARD_WIDTH = 240;
const LABEL_HORIZONTAL_PADDING = 48;
const RAIL_VIEWPORT_WIDTH = 1100;
const RAIL_VIEWPORT_HEIGHT = 600;
const RAIL_VIEWPORT_LEFT = 100;
const RAIL_CONTENT_LEFT = 100;
const LEADING_MARGIN_COLOR = '#78CDE8';

function getVariableCardWidth(index: number): number {
  return 180 + (index % 3) * 60;
}

@view('LeadingEdgeRailFocusRig')
export class LeadingEdgeRailFocusRigView extends BaseExampleScreenView<LeadingEdgeRailFocusRigState> {
  @inject() private rowCallbacksProvider!: IRowCallbacksProvider;

  protected override getInitialFocusId(): string {
    return COLLECTION_ID;
  }

  protected override getViews() {
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const mode = app?.launchArgs?.railVerticalAnimation;
    const verticalFocusAnimationType = mode === 'fixed' ? VerticalFocusAnimationType.Fixed
      : mode === 'floating' ? VerticalFocusAnimationType.Floating : VerticalFocusAnimationType.Hybrid;
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnVariableWidthContentReady,
      'leadingEdgeRigWidths',
      (row, content) => {
        const widths: number[] = [];
        const positions: number[] = [];
        let x = 0;
        for (let index = 0; index < content.items.length; index++) {
          const width = getVariableCardWidth(index);
          widths.push(width);
          positions.push(x);
          x += width + row.cellPadding;
        }
        return { widths, positions };
      },
    );
    return [
      Label({
        text: 'Leading edge rail focus',
        fontKey: '~theme.fonts.heading-32',
        width: 1100,
        height: 44,
        translation: [100, 36],
      }),
      Label({
        text: 'On Fixed width or Variable width, move Right to card 8. Leave with Up or Down, then return.\nFocus lands on card 6, the first full card inside the margins. The rail keeps its position.\nDefault remembers the last card. Short returns to card 1 without scrolling.',
        fontKey: '~theme.fonts.text-regular-24',
        width: 1280,
        height: 144,
        wrap: true,
        maxLines: 3,
        translation: [100, 92],
      }),
      Label({
        text: 'Leading margin',
        fontKey: '~theme.fonts.text-regular-16',
        color: LEADING_MARGIN_COLOR,
        width: 180,
        height: 26,
        translation: [RAIL_VIEWPORT_LEFT + RAIL_CONTENT_LEFT, 226],
      }),
      Group([
        Rectangle({
          width: RAIL_VIEWPORT_WIDTH,
          height: RAIL_VIEWPORT_HEIGHT,
          color: '#202B39',
        }),
        Rectangle({
          width: 2,
          height: RAIL_VIEWPORT_HEIGHT,
          color: LEADING_MARGIN_COLOR,
          translation: [RAIL_CONTENT_LEFT, 0],
        }),
        CollectionView({
          id: COLLECTION_ID,
          dataSource: new CollectionViewDataSource([
            this.makeRow('Default', 8, false),
            this.makeRow('Fixed width', 8, true),
            this.makeRow('Variable width', 8, true, true),
            this.makeRow('Short', 3, true),
            this.makeRow('End', 1, false),
          ]),
          verticalFocusAnimationType,
          viewportWidth: RAIL_VIEWPORT_WIDTH,
          viewportHeight: RAIL_VIEWPORT_HEIGHT,
          floatingFocusAreaHeight: RAIL_VIEWPORT_HEIGHT,
          rowSpacing: 12,
          focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.OnTop,
        }),
      ])
        .translation([RAIL_VIEWPORT_LEFT, 252])
        .clippingRect([0, 0, RAIL_VIEWPORT_WIDTH, RAIL_VIEWPORT_HEIGHT]),
    ];
  }

  private makeRow(label: string, count: number, leadingEdge: boolean, isVariableWidth = false): ICollectionViewDataSourceRow {
    const items = [];
    for (let index = 0; index < count; index++) {
      const cardWidth = isVariableWidth ? getVariableCardWidth(index) : DEFAULT_CARD_WIDTH;
      items.push({
        id: label + index,
        title: `${index + 1} · ${label}`,
        cardWidth,
        labelWidth: cardWidth - LABEL_HORIZONTAL_PADDING,
      });
    }
    return {
      id: label,
      data: { label },
      items,
      settings: {
        rowType: 'HorizontalRow',
        cellSettingsKey: 'cells.leadingEdgeRailFocus',
        cellSize: [DEFAULT_CARD_WIDTH, 90],
        height: 118,
        spacing: 20,
        contentOffset: [RAIL_CONTENT_LEFT, 0],
        screenPosition: [0, 80],
        viewportWidth: RAIL_VIEWPORT_WIDTH,
        floatingFocusAreaWidth: 1000,
        isVariableWidth,
        focusStrategy: leadingEdge ? CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem : undefined,
        focusSettings: {
          horizAnimSettings: RowFocusAnimationStrategy.Hybrid,
          feedbackOffsets: [0, 0, 0, 0],
          indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
        },
      },
      callbacks: isVariableWidth ? { onVariableWidthContentReady: 'leadingEdgeRigWidths' } : undefined,
    };
  }
}
