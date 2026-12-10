// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRepeatFocusHandoverRigViewStruct, CollectionViewRepeatFocusHandoverRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRepeatFocusHandoverRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewRepeatFocusHandoverRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRepeatFocusHandoverRig-generated-struct';
export {
  CollectionViewRepeatFocusHandoverRigViewStruct,
  CollectionViewRepeatFocusHandoverRig,
};

import {
  CollectionView,
  type CollectionViewEvent,
  type CollectionViewSupplementarySelectionEvent,
} from '@hs-src/hosanna-list/CollectionView';
import type {
  ICollectionViewDataSourceRow,
  ICollectionViewFooterSettings,
  ICollectionViewHeaderSettings,
  ICollectionViewRowSettings,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { NextViewFocus, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'repeatFocusHandoverCollection';
const TOP_GROUP_ID = 'repeatFocusHandoverTopGroup';
const TOP_FIRST_BUTTON_ID = 'repeatFocusHandoverTopButton1';
const BRIDGE_GROUP_ID = 'repeatFocusHandoverBridgeGroup';
const BRIDGE_FIRST_BUTTON_ID = 'repeatFocusHandoverBridgeButton1';
const BRIDGE_LAST_BUTTON_ID = 'repeatFocusHandoverBridgeButton4';
const ROW_COUNT = 4;
const ITEM_COUNT = 8;
const LIFECYCLE_ROW_COUNT = 16;
const LIFECYCLE_MODE_ARG = 'repeatFocusLifecycleMode';
const SUPPLEMENTARY_STATUS_ID = 'repeatFocusLifecycleSupplementaryStatus';

type RepeatFocusLifecycleMode = 'plain' | 'headers' | 'mixed';
type RepeatFocusSupplementaryKind = 'none' | 'header' | 'footer' | 'both';
type RepeatFocusRowType = 'HorizontalRow' | 'GridRow' | 'ListRow';

type RepeatFocusHandoverItem = {
  id: string;
  title: string;
  imageUrl: string;
};

type RepeatFocusHandoverRowData = {
  label: string;
  title?: string;
  accentColor?: string;
  accessibilityText?: string;
};

const LIFECYCLE_BASE_ROW_SETTINGS: ICollectionViewRowSettings = {
  rowType: 'HorizontalRow',
  height: 290,
  cellSize: [300, 169],
  cellSettingsKey: 'cells.regular',
  contentOffset: [120, 0],
  spacing: 20,
  screenPosition: [0, 92],
  viewportWidth: 1800,
  focusSettings: {
    indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    feedbackOffsets: [4, 4, -4, -4],
    indicatorBlendColor: '#66E3FF',
  },
};

function resolveLifecycleMode(value: unknown): RepeatFocusLifecycleMode | undefined {
  return value === 'plain' || value === 'headers' || value === 'mixed'
    ? value
    : undefined;
}

function makeLifecycleHeaderSettings(): ICollectionViewHeaderSettings {
  return {
    headerAppearance: 'onTop',
    headerClass: 'SupplementaryViewSampleHeader',
    headerComponent: 'headerComponents.supplementaryViewSample',
    positionOffset: [120, 0],
    height: 60,
    presentationUpdateMode: 'discrete',
    isFocusable: true,
  };
}

function makeLifecycleFooterSettings(): ICollectionViewFooterSettings {
  return {
    footerAppearance: 'onTop',
    footerClass: 'SupplementaryViewSampleFooter',
    footerComponent: 'footerComponents.supplementaryViewSample',
    positionOffset: [120, 0],
    height: 44,
    presentationUpdateMode: 'continuous',
  };
}

/**
 * A deterministic focus graph modelled after a TV live screen: ordinary controls sit
 * above a horizontally scrolling channel rail. Keeping a direction held demonstrates
 * that CollectionView owns its internal repeat until an authored boundary map hands the
 * same gesture back to the normal focus manager.
 */
@view('CollectionViewRepeatFocusHandoverRig')
export class CollectionViewRepeatFocusHandoverRigView extends BaseExampleScreenView<CollectionViewRepeatFocusHandoverRigState> {
  @state private dataSource = new CollectionViewDataSource([]);
  @state private supplementaryStatus = 'Plain rows · cell start';
  private lifecycleMode: RepeatFocusLifecycleMode | undefined;

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    this.lifecycleMode = resolveLifecycleMode(app?.launchArgs?.[LIFECYCLE_MODE_ARG]);
    if (this.lifecycleMode === 'headers' || this.lifecycleMode === 'mixed') {
      this.supplementaryStatus = 'Focusable header start pending';
    }
    this.dataSource.appendRows(this.makeRows(), undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Label({
          id: 'repeatFocusHandoverTitle',
          text: this.lifecycleMode
            ? `Collection long-press lifecycle · ${this.lifecycleMode.toUpperCase()}`
            : 'Collection repeat focus handover',
          width: 1680,
          height: 52,
          color: '#ffffff',
          fontStyleKey: 'theme.fonts.heading-32',
        }).translation([120, 36]),
        Label({
          id: 'repeatFocusHandoverInstructions',
          text: this.lifecycleMode
            ? 'Release DOWN on an interior row, then start a fresh hold. Repeat from the controls above.'
            : 'Hold DOWN / UP between control rows and the collection. Hold RIGHT / LEFT through the lower controls and first collection row.',
          width: 1680,
          height: 40,
          color: '#b9c5d3',
          fontStyleKey: 'theme.fonts.text-regular-24',
        }).translation([120, 88]),

        ...(this.lifecycleMode
          ? [Label({
            id: SUPPLEMENTARY_STATUS_ID,
            text: this.supplementaryStatus,
            width: 960,
            height: 28,
            color: '#66E3FF',
            fontStyleKey: 'theme.fonts.text-regular-20',
          }).translation([840, 112])]
          : []),

        this.makeTopGroup(),
        this.makeBridgeGroup(),

        CollectionView({
          id: COLLECTION_ID,
          dataSource: this.dataSource,
          viewportHeight: 744,
          floatingFocusAreaHeight: 744,
          onSupplementarySelected: this.lifecycleMode
            ? (event: CollectionViewSupplementarySelectionEvent) => {
              this.recordSupplementarySelection(event);
            }
            : undefined,
          onItemSelected: this.lifecycleMode
            ? (event: CollectionViewEvent) => {
              this.recordCellSelection(event);
            }
            : undefined,
        })
          .translation([0, 336])
          .nextFocusMap({
            up: BRIDGE_FIRST_BUTTON_ID,
            left: BRIDGE_LAST_BUTTON_ID,
          }),
      ]),
    ];
  }

  private makeTopGroup(): ViewStruct<ViewState> {
    return HGroup([
      this.makeButton(TOP_FIRST_BUTTON_ID, 'Top 1').isInitialFocus(),
      this.makeButton('repeatFocusHandoverTopButton2', 'Top 2'),
      this.makeButton('repeatFocusHandoverTopButton3', 'Top 3'),
      this.makeButton('repeatFocusHandoverTopButton4', 'Top 4'),
    ])
      .id(TOP_GROUP_ID)
      .translation([120, 148])
      .height(64)
      .itemSpacing(20)
      .nextFocusMap({
        up: NextViewFocus.Maintain,
        down: BRIDGE_FIRST_BUTTON_ID,
      });
  }

  private makeBridgeGroup(): ViewStruct<ViewState> {
    return HGroup([
      this.makeButton(BRIDGE_FIRST_BUTTON_ID, 'Bridge 1'),
      this.makeButton('repeatFocusHandoverBridgeButton2', 'Bridge 2'),
      this.makeButton('repeatFocusHandoverBridgeButton3', 'Bridge 3'),
      this.makeButton(BRIDGE_LAST_BUTTON_ID, 'Bridge 4'),
    ])
      .id(BRIDGE_GROUP_ID)
      .translation([120, 236])
      .height(64)
      .itemSpacing(20)
      .nextFocusMap({
        left: NextViewFocus.Maintain,
        up: TOP_FIRST_BUTTON_ID,
        down: COLLECTION_ID,
        right: COLLECTION_ID,
      });
  }

  private makeButton(id: string, text: string): ViewStruct<ViewState> {
    return Button({
      id,
      text,
      width: 260,
      height: 64,
    });
  }

  private makeRows(): ICollectionViewDataSourceRow<RepeatFocusHandoverRowData, RepeatFocusHandoverItem>[] {
    if (this.lifecycleMode) {
      return this.makeLifecycleRows(this.lifecycleMode);
    }

    const rows: ICollectionViewDataSourceRow<RepeatFocusHandoverRowData, RepeatFocusHandoverItem>[] = [];
    for (let rowIndex = 0; rowIndex < ROW_COUNT; rowIndex++) {
      rows.push({
        id: `repeat-focus-handover-row-${rowIndex}`,
        settingsKey: 'rows.regular',
        items: this.makeItems(rowIndex),
        data: { label: `Collection row ${rowIndex + 1}` },
      });
    }
    return rows;
  }

  private makeLifecycleRows(
    mode: RepeatFocusLifecycleMode,
  ): ICollectionViewDataSourceRow<RepeatFocusHandoverRowData, RepeatFocusHandoverItem>[] {
    const rows: ICollectionViewDataSourceRow<RepeatFocusHandoverRowData, RepeatFocusHandoverItem>[] = [];
    const accentColors = ['#66E3FF', '#FFB86B', '#A78BFA', '#71E6A7'];
    for (let rowIndex = 0; rowIndex < LIFECYCLE_ROW_COUNT; rowIndex++) {
      const supplementaryKind = this.getLifecycleSupplementaryKind(mode, rowIndex);
      const rowType = this.getLifecycleRowType(mode, rowIndex);
      const rowId = `repeat-focus-lifecycle-${mode}-row-${rowIndex}-${supplementaryKind}`;
      const settings: ICollectionViewRowSettings = {
        ...LIFECYCLE_BASE_ROW_SETTINGS,
        rowType,
        focusSettings: { ...LIFECYCLE_BASE_ROW_SETTINGS.focusSettings },
      };
      if (rowType === 'GridRow') {
        settings.height = 420;
        settings.numCols = 4;
      } else if (rowType === 'ListRow') {
        settings.height = 420;
        settings.cellSize = [1500, 84];
        settings.spacing = 12;
      }
      if (supplementaryKind === 'header' || supplementaryKind === 'both') {
        settings.headerSettings = makeLifecycleHeaderSettings();
      }
      if (supplementaryKind === 'footer' || supplementaryKind === 'both') {
        settings.footerSettings = makeLifecycleFooterSettings();
      }
      rows.push({
        id: rowId,
        settings,
        items: this.makeItems(
          rowIndex,
          rowId,
          rowType === 'ListRow' ? 4 : ITEM_COUNT,
        ),
        data: {
          label: `Row ${rowIndex + 1} · ${rowType} · ${supplementaryKind.toUpperCase()}`,
          title: `Row ${rowIndex + 1} · ${rowType} · ${supplementaryKind.toUpperCase()}`,
          accentColor: accentColors[rowIndex % accentColors.length],
          accessibilityText: `Long-press lifecycle row ${rowIndex + 1}`,
        },
      });
    }
    return rows;
  }

  private getLifecycleSupplementaryKind(
    mode: RepeatFocusLifecycleMode,
    rowIndex: number,
  ): RepeatFocusSupplementaryKind {
    if (mode === 'plain') {
      return 'none';
    }
    if (mode === 'headers') {
      return 'header';
    }
    const kinds: RepeatFocusSupplementaryKind[] = ['none', 'header', 'footer', 'both'];
    return kinds[rowIndex % kinds.length];
  }

  private getLifecycleRowType(
    mode: RepeatFocusLifecycleMode,
    rowIndex: number,
  ): RepeatFocusRowType {
    if (mode !== 'mixed') {
      return 'HorizontalRow';
    }
    const rowTypes: RepeatFocusRowType[] = ['HorizontalRow', 'GridRow', 'ListRow'];
    return rowTypes[rowIndex % rowTypes.length];
  }

  private recordSupplementarySelection(event: CollectionViewSupplementarySelectionEvent): void {
    this.supplementaryStatus = `${event.kind === 'header' ? 'Header' : 'Footer'} start confirmed · row ${event.rowIndex + 1}`;
  }

  private recordCellSelection(event: CollectionViewEvent): void {
    this.supplementaryStatus = `Cell start confirmed · row ${event.rowIndex + 1}`;
  }

  private makeItems(
    rowIndex: number,
    rowId = `repeat-focus-handover-row-${rowIndex}`,
    itemCount = ITEM_COUNT,
  ): RepeatFocusHandoverItem[] {
    const items: RepeatFocusHandoverItem[] = [];
    for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
      items.push({
        id: `${rowId}-item-${itemIndex}`,
        title: `Row ${rowIndex + 1} · Item ${itemIndex + 1}`,
        imageUrl: (rowIndex + itemIndex) % 2 === 0
          ? 'pkg:/assets/images/rigs/paris.jpg'
          : 'pkg:/assets/images/rigs/london.jpg',
      });
    }
    return items;
  }
}
