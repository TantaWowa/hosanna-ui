import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { CollectionViewView } from './CollectionView';
import { ICollectionView, ICollectionViewDataSourceRow, ICollectionViewRowSettings, RenderEvent } from './CollectionViewAPI';
import { EPGProgramLayout } from './EPGProgramLayout';
import { IEPGProgramItem, IEPGView } from './EPGViewApi';

// Note: A single monolithic EPG CustomViewRow is possible but loses virtualization and
// complicates focus; this row-based approach keeps pooling and per-row virtualization.
export class EPGProgramRow extends BaseCollectionViewRow<EPGProgramLayout> {
  isVariableWidth = false;

  protected override configure(content: ICollectionViewDataSourceRow): void {
    super.configure(content);
    this.isVariableWidth = content.settings?.isVariableWidth ?? false;
  }

  protected override createLayout() {
    this.layout = new EPGProgramLayout();
  }

  override getCellWidthForIndex(index: number): number {
    return this.isVariableWidth ? this.layout?.widths[index] ?? this.cellSize[0] : this.cellSize[0];
  }

  override mount(view: ICollectionView, content: ICollectionViewDataSourceRow) {
    super.mount(view, content);
    this.configure(content);
  }

  override render(event: RenderEvent): void {
    const settings: ICollectionViewRowSettings = this.content.settings || {};

    const timelineRef = settings.timelineRef as { x: number } | undefined;
    if (timelineRef && typeof timelineRef.x === 'number') {
      event.virtualX = timelineRef.x;
      this.layout.virtualPosition = timelineRef.x;
    }
    super.render(event);
  }

  override animateBetweenIndexesUsingTime(event: RenderEvent) {
    super.animateBetweenIndexesUsingTime(event);

    const settings: ICollectionViewRowSettings = this.content.settings || {};
    const timelineRef = settings.timelineRef as { x: number } | undefined;
    const x = this.layout.virtualPosition;
    if (timelineRef) timelineRef.x = x;
    (this.parent as IEPGView).onTimelineXChanged(x);
    (this.parent as CollectionViewView).refreshVisibleRows();
  }

  //TODO - optimize this
  override getItemIndexWhenEnteringRowVertically(direction: number): number {
    console.info('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically, direction:', direction);
    const previousRowIndex = this.index - direction;
    console.debug('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: previous row index', previousRowIndex);


    const collectionView = this.parent as ICollectionView;
    if (!collectionView) {
      console.warn('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: no parent collection view');
      return this.focusedIndex;
    }

    const previousRow = collectionView.getRowForIndex(previousRowIndex);
    if (!previousRow) {
      console.warn('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: no previous row found');
      return this.focusedIndex;
    }

    const previousFocusedItemIndex = previousRow.focusedIndex;
    console.debug('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: previous focused item index', previousFocusedItemIndex);

    const previousLayout = (previousRow as BaseCollectionViewRow<BaseCollectionViewLayout>).layout as EPGProgramLayout;

    const previousItemStartX = previousLayout.getHorizontalVirtualPositionForIndex?.(previousFocusedItemIndex) ?? 0;
    console.debug('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: previous item start X', previousItemStartX);

    const previousItemWidth = previousLayout.widths?.[previousFocusedItemIndex] ?? 0;
    let previousItemCenterX = previousItemStartX + (previousItemWidth / 2);
    if (this.isVariableWidth) {
      const virtualX = previousLayout.virtualPosition;
      const visibleStart = Math.max(previousItemStartX, virtualX);
      const visibleEnd = Math.min(previousItemStartX + previousItemWidth,
        virtualX + previousRow.viewportWidth - previousRow.xOffset);
      const focusX = collectionView.getFocusedCellXPosition() - previousRow.xOffset + virtualX;
      previousItemCenterX = visibleEnd > visibleStart
        ? Math.max(visibleStart, Math.min(focusX, visibleEnd - 0.001)) : previousItemCenterX;
    }

    const currentItems = (this.content.items ?? []) as IEPGProgramItem[];
    const itemCount = currentItems.length;
    if (itemCount === 0) {
      console.warn('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: no current items found');
      return this.focusedIndex;
    }

    const layout = this.layout;
    const startXs = layout.startXs;
    const widths = layout.widths;
    for (let i = 0; i < itemCount; i++) {
      const itemStartX = startXs[i];
      const itemEndX = itemStartX + (widths[i] ?? 0);
      if (previousItemCenterX >= itemStartX && previousItemCenterX < itemEndX) {
        console.info('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: found item at index', i);
        layout.correctHorizontalPositionWhenEnteringRowVertically(i);
        return i;
      }
    }

    let closestIndex = 0;
    let minDistance = Math.abs(startXs[0] - previousItemStartX);

    for (let i = 1; i < itemCount; i++) {
      const itemStartX = startXs[i];
      const distance = Math.abs(itemStartX - previousItemStartX);
      if (distance < minDistance) {
        minDistance = distance;
        closestIndex = i;
      }
    }

    console.debug('[EPGProgramLayout] getItemIndexWhenEnteringRowVertically: closest item at index', closestIndex);
    layout.correctHorizontalPositionWhenEnteringRowVertically(closestIndex);
    return closestIndex;

  }
}
