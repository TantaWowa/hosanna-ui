// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HorizontalFocusStrategiesRigViewStruct, HorizontalFocusStrategiesRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/HorizontalFocusStrategiesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HorizontalFocusStrategiesRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/HorizontalFocusStrategiesRig-generated-struct';
export { HorizontalFocusStrategiesRigViewStruct, HorizontalFocusStrategiesRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import {
  ICollectionViewDataSourceRow,
  IRowCallbacksProvider,
  RowCallbackType,
  RowFocusAnimationStrategy,
  IBaseCollectionViewRow,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { moveToFirstItemInRow, moveToFirstRow } from '@hs-src/hosanna-list/CollectionViewUtils';

type HorizontalRowItem = { id: string; title: string; imageUrl: string };
type VariableWidthRowItem = { id: string; title: string };
type HorizontalRowData = { label: string; strategy: string };

/**
 * HorizontalFocusStrategiesRig — CollectionView with horizontal rows (10 items each)
 * for fixed, floating, and hybrid focus animation. Last row uses variable-width text cells.
 */
@view('HorizontalFocusStrategiesRig')
export class HorizontalFocusStrategiesRigView extends BaseExampleScreenView<HorizontalFocusStrategiesRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @inject() rowCallbacksProvider!: IRowCallbacksProvider;
  @inject() measurementUtils!: MeasurementUtils;

  private collectionViewId = 'collectionViewHorizontalFocusStrategies';

  constructor() {
    super();
    this.registerVariableWidthCallbacks();
    const rows: ICollectionViewDataSourceRow[] = [
      this.makeHorizontalRow('row-1-fixed', 'rows.regular', RowFocusAnimationStrategy.Fixed),
      this.makeHorizontalRow('row-2-floating', 'rows.floatingWithDefaultHeight', RowFocusAnimationStrategy.Floating),
      this.makeHorizontalRow('row-3-hybrid', 'rows.hybrid', RowFocusAnimationStrategy.Hybrid),
      this.makeHybridVariableWidthRow('row-4-hybrid-variable-width'),
      this.makeHorizontalRow('row-5-hybrid', 'rows.hybrid', RowFocusAnimationStrategy.Hybrid, 4),
      this.makeHybridVariableWidthRow('row-6-hybrid-variable-width', 2),
      this.makeHorizontalRow('row-7-fixed', 'rows.regular', RowFocusAnimationStrategy.Fixed),
      this.makeHorizontalRow('row-8-floating', 'rows.floatingWithDefaultHeight', RowFocusAnimationStrategy.Floating),
      this.makeHorizontalRow('row-9-fixed', 'rows.regular', RowFocusAnimationStrategy.Fixed),
    ];
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Horizontal focus strategies',
          height: 90,
          verticalAlignment: SGVerticalAlignment.Center,
        }),

        CollectionView({
          id: this.collectionViewId,
          dataSource: this.dataSource,
          verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
        }),
      ]),
    ];
  }

  private registerVariableWidthCallbacks(): void {
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnVariableWidthContentReady,
      'onVariableWidthContentReady',
      (row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => {
        const items = content.items ?? [];
        const widths: number[] = [];
        const positions: number[] = [];
        let currentPosition = 0;
        for (let i = 0; i < items.length; i++) {
          const width = this.calculateWidthForItem(items[i]);
          widths.push(width);
          positions.push(currentPosition);
          currentPosition += width + row.cellPadding;
        }
        return { widths, positions };
      },
    );
  }

  private calculateWidthForItem(item: JsonData): number {
    const padding = 24;
    const textSize = this.measurementUtils.getTextSize({
      text: item.title ?? '',
      fontKey: '',
      fontStyleKey: 'theme.fonts.heading-32',
      wrap: false,
      maxLines: 0,
      numLines: 0,
      size: [0, 0],
      lineSpacing: 0,
      monospacedDigits: false,
    });

    return textSize.width + 2 * padding;
  }

  private makeHorizontalRow(
    id: string,
    settingsKey: string,
    strategy: RowFocusAnimationStrategy,
    numberOfItems: number = 10,
  ): ICollectionViewDataSourceRow<HorizontalRowData, HorizontalRowItem> {
    return {
      id,
      settingsKey,
      items: this.makeItems(numberOfItems, id),
      data: { label: `${id} (${strategy})`, strategy },
    };
  }

  private makeHybridVariableWidthRow(
    id: string,
    numberOfItems: number = 10,
  ): ICollectionViewDataSourceRow<HorizontalRowData, VariableWidthRowItem> {
    const items: VariableWidthRowItem[] = [];
    for (let i = 0; i < numberOfItems; i++) {
      items.push({
        id: `${id}-item-${i}`,
        title: `Item ${i} - ${'W'.repeat(Math.random() * 10 + 1)}`,
        // title: `Item ${i} - ${'W'.repeat(i % 3 === 0 ? 14 : i % 3 === 1 ? 8 : 4)}`,
      });
    }

    return {
      id,
      settingsKey: 'rows.hybridVariableWidth',
      items,
      data: { label: `${id} (hybrid, variable width)`, strategy: RowFocusAnimationStrategy.Hybrid },
      callbacks: {
        onVariableWidthContentReady: 'onVariableWidthContentReady',
      },
    };
  }

  private makeItems(count: number, rowId: string): HorizontalRowItem[] {
    const items: HorizontalRowItem[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `${rowId}-item-${i}`,
        title: `Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`,
      });
    }
    return items;
  }

  override onInputEvent(event: HsInputEvent): void {
    if (!this.standardCollectionInputEventHandler(event, this.collectionViewId, false)) {
      super.onInputEvent(event);
    }
  }

  private standardCollectionInputEventHandler(
    event: HsInputEvent,
    collectionViewId: string,
    animated: boolean = false
  ): boolean {
    if (!event.isKeyPress || event.key !== Key.Back) {
      return false;
    }
    const cv = this.getSubView<CollectionViewView>(collectionViewId, true);
    if (!cv) return false;
    const ds = cv.getDataSource();
    const rows = ds?.getRows();
    if (!rows || rows.length === 0) return false;
    const moveOptions = { animated };
    if (moveToFirstItemInRow(cv, moveOptions)) {
      event.preventDefault = true;
      return true;
    }
    moveOptions.animated = true;
    if (moveToFirstRow(cv, moveOptions)) {
      event.preventDefault = true;
      return true;
    }
    return false;
  }
}
