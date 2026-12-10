// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewVerticalLongPressScenarioViewStruct, CollectionViewVerticalLongPressScenario } from '@hs-generated/performance/scenarios/CollectionViewVerticalLongPressScenario-generated-struct';
export { CollectionViewVerticalLongPressScenarioViewStruct, CollectionViewVerticalLongPressScenario };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState, type HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { CollectionView, type CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { VerticalFocusAnimationType, type ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import {
  COLLECTION_VIEW_ID,
  CollectionViewHorizontalScrollScenarioView,
} from './CollectionViewHorizontalScrollScenario';

type PerformanceItem = { id: string; title: string; tabId?: string };

const ROW_COUNT = 10;
const START_ROW_INDEX = 2;
let configuredAnimationType = VerticalFocusAnimationType.Floating;
let configuredScenarioId = 'cv-vertical-longpress-floating';
let configuredFocusableHeaders = false;

export function configureVerticalLongPressScenario(
  scenarioId: string,
  animationType: VerticalFocusAnimationType,
  focusableHeaders = false,
): void {
  configuredScenarioId = scenarioId;
  configuredAnimationType = animationType;
  configuredFocusableHeaders = focusableHeaders;
}

@view('CollectionViewVerticalLongPressScenario')
export class CollectionViewVerticalLongPressScenarioView extends CollectionViewHorizontalScrollScenarioView {
  protected override get scenarioId(): string {
    return configuredScenarioId;
  }

  protected override get resultStartIndex(): number {
    return configuredFocusableHeaders ? START_ROW_INDEX : 0;
  }

  protected override get resultTargetIndex(): number {
    return ROW_COUNT - 1;
  }

  protected override get startRowIndex(): number {
    return configuredFocusableHeaders ? START_ROW_INDEX : 0;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: COLLECTION_VIEW_ID,
      dataSource: this.dataSource,
      verticalFocusAnimationType: configuredAnimationType,
      floatingFocusAreaHeight: 1080,
      viewportHeight: 1080,
    }).isInitialFocus()];
  }

  protected override makeRows(): ICollectionViewDataSourceRow<{ label: string }, PerformanceItem>[] {
    return [{
      id: '0-hero',
      settingsKey: 'rows.performanceHero',
      items: [],
      data: { label: 'Hero' },
    }, {
      id: 'performance-sticky-header',
      settingsKey: this.getRowSettingsKey('performanceStickyHeader'),
      items: [
        { id: 'supplementsTab', title: 'Supplements', tabId: 'supplements' },
        { id: 'collectionsTab', title: 'Collections', tabId: 'collections' },
        { id: 'categoriesTab', title: 'Categories', tabId: 'categories' },
        { id: 'relatedTab', title: 'Related', tabId: 'related' },
      ],
      data: { label: 'Sticky header' },
      focusTriggers: ['ds://selectTabItem:performanceStickyTabs'],
    },
    this.makeContentRow('supplements', this.getRowSettingsKey('performanceVerticalGrid'), 15),
    this.makeContentRow('collections', this.getRowSettingsKey('performanceVerticalHorizontal'), 15),
    this.makeContentRow('categories', this.getRowSettingsKey('performanceVerticalGrid'), 15),
    this.makeContentRow('related', this.getRowSettingsKey('performanceVerticalHorizontal'), 15),
    this.makeContentRow('3-horizontal', this.getRowSettingsKey('performanceRegularHorizontal'), 12),
    this.makeContentRow('4-list', this.getRowSettingsKey('performanceList'), 3),
    this.makeContentRow('5-horizontal', this.getRowSettingsKey('performanceRegularHorizontal'), 12),
    this.makeContentRow('6-grid', this.getRowSettingsKey('performanceGrid'), 12)];
  }

  protected override startMeasuredScroll(collectionView: CollectionViewView): void {
    collectionView.onInputEvent({
      key: Key.Down,
      keyState: KeyState.LongPress,
      isKeyPress: true,
      isKeyRelease: false,
      preventDefault: false,
    } as HsInputEvent);
  }

  protected override endMeasuredScroll(collectionView: CollectionViewView): void {
    collectionView.onInputEvent({
      key: Key.Down,
      keyState: KeyState.LongPressEnd,
      isKeyPress: false,
      isKeyRelease: true,
      preventDefault: false,
    } as HsInputEvent);
  }

  protected override isCompletedRunValid(collectionView: CollectionViewView): boolean {
    return collectionView.focusedIndices[0] === ROW_COUNT - 1;
  }

  private getRowSettingsKey(baseKey: string): string {
    return `rows.${baseKey}${configuredFocusableHeaders ? 'Focusable' : ''}`;
  }

  private makeItems(prefix: string, count: number): PerformanceItem[] {
    const items: PerformanceItem[] = [];
    for (let itemIndex = 0; itemIndex < count; itemIndex++) {
      items.push({
        id: `${prefix}-item-${itemIndex}`,
        title: `Item ${itemIndex}`,
      });
    }
    return items;
  }

  private makeContentRow(
    id: string,
    settingsKey: string,
    itemCount: number,
  ): ICollectionViewDataSourceRow<{ label: string }, PerformanceItem> {
    return {
      id,
      settingsKey,
      items: this.makeItems(id, itemCount),
      data: { label: id },
    };
  }
}
