// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { Picker, PickerViewStruct } from '@hs-generated/hosanna-ui/views/controls/Picker-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { PickerState } from '@hs-generated/hosanna-ui/views/controls/Picker-generated-struct';
export { Picker, PickerViewStruct };

import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionView, CollectionViewEvent, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { arraysEqual } from '../lib/utils';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';

export interface PickerSelectionEvent extends ViewEvent<PickerView> {
  index: number;
  item: string;
}

@view('Picker')
export class PickerView extends BaseView<PickerState, ISGNGroup> {
  @state items: string[] = [];
  @state selectedIndex = -1;
  @state enabled = true;
  @state rowHeight = 48;
  @state rowSettingsKey = 'rows.picker';
  @state onSelectionChange?: ViewEventHandler<PickerSelectionEvent>;

  protected defaultStyleKey = 'controls.Picker.default';
  compositeView = true;
  canReceiveNativeFocus = false;
  private applyingSelection = false;
  private dataSource = new CollectionViewDataSource([]);
  private fallbackItems?: string[];
  private fallbackWidth = -1;
  private fallbackRowHeight = -1;
  private fallbackSettingsKey = '';
  private fallbackSelectedIndex = -2;
  private pendingFallbackSelection = false;

  protected override getViews(): ViewStruct<ViewState>[] | undefined {
    this.synchronizeSelectedIndex();
    this.synchronizeFallbackData();
    return [CollectionView({
      id: 'pickerItems',
      dataSource: this.dataSource,
      width: this.width,
      height: this.height,
      viewportWidth: this.width,
      viewportHeight: this.height,
      floatingFocusAreaHeight: this.height,
      clippingRect: [0, 0, this.width, this.height],
      canReceiveFocus: this.enabled,
      onItemSelected: this.onFallbackSelection.bind(this),
      onItemFocus: this.onFallbackSelection.bind(this),
      onLayoutSettled: this.synchronizeFallbackSelection.bind(this),
    }).isInitialFocus()];
  }

  override applyStateChanges(nextState?: PickerState): void {
    super.applyStateChanges(nextState);
    // Selection-only updates do not cause CollectionView to schedule another layout event.
    this.synchronizeFallbackSelection();
  }

  private onFallbackSelection(event: CollectionViewEvent): void {
    if (!this.applyingSelection && !this.pendingFallbackSelection && event.itemIndex !== undefined) this.selectIndex(event.itemIndex);
  }

  private selectIndex(index: number): void {
    if (!this.enabled || index < 0 || index >= this.items.length || index !== Math.floor(index) || index === this.selectedIndex) return;
    this.fallbackSelectedIndex = index;
    this.selectedIndex = index;
    this.onSelectionChange?.({ type: 'selectionChange', view: this, index, item: this.items[index] });
  }

  private synchronizeSelectedIndex(): number {
    const index = this.items.length === 0 ? -1 : Math.max(0, Math.min(Math.floor(this.selectedIndex), this.items.length - 1));
    if (index !== this.selectedIndex) {
      // Composition is already applying this state; a pending-only write would be cleared afterward.
      this.state.selectedIndex = index;
      this.selectedIndex = index;
    }
    return index;
  }

  private synchronizeFallbackData(): void {
    const index = this.synchronizeSelectedIndex();
    if (index !== this.fallbackSelectedIndex) {
      this.fallbackSelectedIndex = index;
      this.pendingFallbackSelection = true;
    }
    const layoutChanged = this.width !== this.fallbackWidth ||
      this.rowHeight !== this.fallbackRowHeight || this.rowSettingsKey !== this.fallbackSettingsKey;
    if (this.fallbackItems && !layoutChanged && arraysEqual(this.items, this.fallbackItems)) return;
    const previousItems = this.fallbackItems;
    this.fallbackItems = this.items;
    this.fallbackWidth = this.width;
    this.fallbackRowHeight = this.rowHeight;
    this.fallbackSettingsKey = this.rowSettingsKey;
    this.pendingFallbackSelection = true;
    const row = this.dataSource.getRow(0);
    if (row && previousItems && this.items.length > 0 && !layoutChanged) {
      const commonCount = Math.min(previousItems.length, this.items.length);
      for (let itemIndex = 0; itemIndex < commonCount; itemIndex++) {
        if (previousItems[itemIndex] !== this.items[itemIndex]) {
          const item = { id: `${itemIndex}`, title: this.items[itemIndex] };
          this.dataSource.updateItem('pickerOptions', itemIndex, item);
        }
      }
      if (this.items.length > previousItems.length) {
        this.dataSource.appendItemsToRow('pickerOptions', this.items.slice(previousItems.length).map((title, index) => ({
          id: `${previousItems.length + index}`, title,
        })));
      } else if (this.items.length < previousItems.length) {
        this.dataSource.removeItemsFromRow('pickerOptions', this.items.length, previousItems.length - 1);
      }
      this.dataSource.applyUpdates();
      return;
    }
    this.dataSource.replaceAllRows(this.items.length === 0 ? [] : [{
      id: 'pickerOptions',
      data: {},
      settingsKey: this.rowSettingsKey,
      settingsOverrides: { cellSize: [this.width, this.rowHeight] },
      items: this.items.map((title, index) => ({ id: `${index}`, title })),
    }]);
  }

  private synchronizeFallbackSelection(): void {
    if (!this.pendingFallbackSelection) return;
    const index = this.synchronizeSelectedIndex();
    if (index < 0) {
      this.pendingFallbackSelection = false;
      return;
    }
    const collection = this.getSubView('pickerItems') as CollectionViewView | undefined;
    // Initial composition can precede the child's renderer and rows; layoutSettled retries then.
    if (!collection || !collection.renderer || !collection.getRowForIndex(0)) return;
    this.pendingFallbackSelection = false;
    this.applyingSelection = true;
    try {
      collection.jumpToRow(0, index, true);
    } finally {
      this.applyingSelection = false;
    }
  }
}
