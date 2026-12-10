// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewSupplementaryViewsRig, CollectionViewSupplementaryViewsRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewSupplementaryViewsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewSupplementaryViewsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewSupplementaryViewsRig-generated-struct';
export { CollectionViewSupplementaryViewsRig, CollectionViewSupplementaryViewsRigViewStruct };

import {
  CollectionView,
  CollectionViewEvent,
  CollectionViewSupplementarySelectionEvent,
  CollectionViewView,
} from '@hs-src/hosanna-list/CollectionView';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import {
  CollectionEventType,
  ICollectionViewDataSourceRow,
  ICollectionViewHeaderSettings,
  ICollectionViewRowSettings,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import {
  INotification,
  onNotification,
} from '@hs-src/hosanna-ui/lib/notification-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  LONG_PRESS_HEADER_MATRIX_FOCUS_NOTIFICATION,
  LongPressHeaderMatrixFocusEvent,
  SupplementaryViewSampleRowData,
} from './SupplementaryViewSamples';

export const SUPPLEMENTARY_RIG_COLLECTION_ID = 'supplementaryViewCollection';
export const SUPPLEMENTARY_RIG_CYCLE_BUTTON_ID = 'supplementaryViewCycleMode';
export const SUPPLEMENTARY_RIG_FOCUS_SLOT_ID = 'supplementaryViewFocusSlot';
export const SUPPLEMENTARY_RIG_HEADER_MATRIX_ARG = 'headerMatrix';
export const SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX = 'long-press';
export const SupplementaryRigFocusMaps = {
  root: { up: SUPPLEMENTARY_RIG_CYCLE_BUTTON_ID },
} as const;

export const SupplementaryViewHeaderModes = [
  'selectableCustom',
  'passiveCustom',
  'componentOnly',
  'legacyLabel',
  'hidden',
] as const;

export type SupplementaryViewHeaderMode = typeof SupplementaryViewHeaderModes[number];
export type SupplementaryViewHeaderMatrix = typeof SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX;

export function ResolveSupplementaryViewHeaderMatrix(
  value: unknown,
): SupplementaryViewHeaderMatrix | undefined {
  return value === SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX
    ? SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX
    : undefined;
}

export function GetNextSupplementaryViewHeaderMode(
  mode: SupplementaryViewHeaderMode,
): SupplementaryViewHeaderMode {
  switch (mode) {
    case 'selectableCustom': return 'passiveCustom';
    case 'passiveCustom': return 'componentOnly';
    case 'componentOnly': return 'legacyLabel';
    case 'legacyLabel': return 'hidden';
    case 'hidden': return 'selectableCustom';
  }
}

export interface SupplementaryViewSampleItem {
  id: string;
  title: string;
  imageUrl: string;
}

export interface SupplementaryRigValidationState {
  firstHeaderMode: SupplementaryViewHeaderMode;
  headerMatrix: SupplementaryViewHeaderMatrix | undefined;
  headerSelectionCount: number;
  itemSelectionCount: number;
  lastSelection: string;
  focusSlot: string;
}

interface LongPressHeaderMatrixRow {
  id: string;
  label: string;
  rowType: 'HorizontalRow' | 'GridRow' | 'ListRow';
  mode: 'focusable' | 'passive' | 'hidden';
  height: number;
  cellSize: [number, number];
  spacing: number;
  itemCount: number;
}

export const LongPressHeaderMatrixRows: readonly LongPressHeaderMatrixRow[] = [
  { id: 'h0-focusable', label: 'H0 · HorizontalRow · FOCUSABLE', rowType: 'HorizontalRow', mode: 'focusable', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h1-focusable', label: 'H1 · GridRow · FOCUSABLE', rowType: 'GridRow', mode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h2-focusable', label: 'H2 · ListRow · FOCUSABLE', rowType: 'ListRow', mode: 'focusable', height: 1014, cellSize: [384, 216], spacing: 30, itemCount: 4 },
  { id: 'p3-passive', label: 'P3 · HorizontalRow · PASSIVE', rowType: 'HorizontalRow', mode: 'passive', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h4-focusable', label: 'H4 · GridRow · FOCUSABLE', rowType: 'GridRow', mode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'x5-hidden', label: 'X5 · ListRow · HIDDEN', rowType: 'ListRow', mode: 'hidden', height: 954, cellSize: [384, 216], spacing: 30, itemCount: 4 },
  { id: 'h6-focusable', label: 'H6 · HorizontalRow · FOCUSABLE', rowType: 'HorizontalRow', mode: 'focusable', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h7-focusable', label: 'H7 · GridRow · FOCUSABLE', rowType: 'GridRow', mode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
];

const BASE_ROW_SETTINGS: Omit<ICollectionViewRowSettings, 'headerSettings'> = {
  rowType: 'HorizontalRow',
  height: 360,
  cellSize: [384, 216],
  cellSettingsKey: 'cells.regular',
  contentOffset: [140, 0],
  spacing: 24,
  screenPosition: [0, 132],
  viewportWidth: 1780,
  footerSettings: {
    footerAppearance: 'onTop',
    footerClass: 'SupplementaryViewSampleFooter',
    footerComponent: 'footerComponents.supplementaryViewSample',
    positionOffset: [140, 0],
    height: 44,
    presentationUpdateMode: 'continuous',
  },
  focusSettings: {
    indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    feedbackOffsets: [4, 4, -4, -4],
    indicatorBlendColor: '#66E3FF',
  },
};

const LONG_PRESS_MATRIX_ROW_SETTINGS: Omit<ICollectionViewRowSettings, 'headerSettings'> = {
  ...BASE_ROW_SETTINGS,
  footerSettings: undefined,
};

function getHeaderSettings(
  mode: SupplementaryViewHeaderMode,
): ICollectionViewHeaderSettings {
  if (mode === 'hidden') {
    return { headerAppearance: 'none', height: 0 };
  }
  if (mode === 'legacyLabel') {
    return {
      headerAppearance: 'onTop',
      height: 60,
      positionOffset: [140, 0],
      labelOffset: [140, 8],
      textColor: '#FFFFFF',
      fontKey: '~theme.fonts.heading-32',
    };
  }
  if (mode === 'componentOnly') {
    return {
      headerAppearance: 'onTop',
      headerComponent: 'headerComponents.supplementaryViewSample',
      positionOffset: [140, 0],
      height: 92,
    };
  }
  return {
    headerAppearance: 'onTop',
    headerClass: 'SupplementaryViewSampleHeader',
    headerComponent: 'headerComponents.supplementaryViewSample',
    positionOffset: [140, 0],
    presentationUpdateMode: 'discrete',
    isFocusable: mode === 'selectableCustom',
  };
}

export function CreateSupplementaryViewSampleRows(
  firstHeaderMode: SupplementaryViewHeaderMode = 'selectableCustom',
): ICollectionViewDataSourceRow<SupplementaryViewSampleRowData, SupplementaryViewSampleItem>[] {
  const modes: SupplementaryViewHeaderMode[] = [
    firstHeaderMode,
    'passiveCustom',
    'selectableCustom',
    'componentOnly',
    'legacyLabel',
    'passiveCustom',
    'selectableCustom',
    'passiveCustom',
  ];
  const colors = ['#66E3FF', '#FFB86B', '#A78BFA', '#71E6A7'];
  const rows: ICollectionViewDataSourceRow<SupplementaryViewSampleRowData, SupplementaryViewSampleItem>[] = [];
  for (let rowIndex = 0; rowIndex < modes.length; rowIndex++) {
    const mode = modes[rowIndex];
    const title = rowIndex === 0 ? `First row · ${mode}` : `Row ${rowIndex + 1} · ${mode}`;
    const subtitle = rowIndex % 2 === 0
      ? 'Scroll away and back to verify pooled state resets'
      : undefined;
    rows.push({
      id: `supplementary-${rowIndex}-${mode}`,
      settings: {
        ...BASE_ROW_SETTINGS,
        headerSettings: getHeaderSettings(mode),
      },
      data: {
        title,
        label: title,
        subtitle,
        accentColor: colors[rowIndex % colors.length],
        accessibilityText: `Open ${title}`,
      },
      items: makeItems(`supplementary-${rowIndex}`, 10),
    });
  }
  return rows;
}

export function CreateLongPressHeaderMatrixRows(
): ICollectionViewDataSourceRow<SupplementaryViewSampleRowData, SupplementaryViewSampleItem>[] {
  const colors = ['#66E3FF', '#FFB86B', '#A78BFA', '#71E6A7'];
  const rows: ICollectionViewDataSourceRow<SupplementaryViewSampleRowData, SupplementaryViewSampleItem>[] = [];
  for (let rowIndex = 0; rowIndex < LongPressHeaderMatrixRows.length; rowIndex++) {
    const definition = LongPressHeaderMatrixRows[rowIndex];
    const headerSettings = definition.mode === 'hidden'
      ? { headerAppearance: 'none' as const, height: 0 }
      : {
        ...getHeaderSettings(definition.mode === 'focusable' ? 'selectableCustom' : 'passiveCustom'),
        headerClass: 'SupplementaryViewSampleHeader',
      };
    const settings: ICollectionViewRowSettings = {
      ...LONG_PRESS_MATRIX_ROW_SETTINGS,
      rowType: definition.rowType,
      height: definition.height,
      cellSize: definition.cellSize,
      spacing: definition.spacing,
      headerSettings,
    };
    if (definition.rowType === 'GridRow') {
      settings.numCols = 4;
    }
    rows.push({
      id: definition.id,
      settings,
      data: {
        title: definition.label,
        label: definition.label,
        accentColor: colors[rowIndex % colors.length],
        accessibilityText: definition.label,
        matrixRowId: definition.id,
        matrixRowIndex: rowIndex,
      },
      items: makeItems(definition.id, definition.itemCount),
    });
  }
  return rows;
}

export function FormatLongPressHeaderMatrixSlot(
  kind: 'HEADER' | 'CELL',
  rowIndex: number,
  itemIndex = 0,
): string {
  const rowId = LongPressHeaderMatrixRows[rowIndex]?.id ?? 'unknown-row';
  return kind === 'HEADER'
    ? `SLOT: HEADER row ${rowIndex} (${rowId})`
    : `SLOT: CELL row ${rowIndex} item ${itemIndex} (${rowId})`;
}

function makeItems(prefix: string, count: number): SupplementaryViewSampleItem[] {
  const items: SupplementaryViewSampleItem[] = [];
  for (let index = 0; index < count; index++) {
    items.push({
      id: `${prefix}-${index}`,
      title: `${index + 1}`,
      imageUrl: `https://via.assets.so/movie.png?id=${prefix}-${index}&q=90&w=384&h=216`,
    });
  }
  return items;
}

/** Runtime fixture for selectable, passive, legacy, and recycled CollectionView supplementaries. */
@view('CollectionViewSupplementaryViewsRig')
export class CollectionViewSupplementaryViewsRigView
  extends BaseExampleScreenView<CollectionViewSupplementaryViewsRigState> {

  @state private dataSource = new CollectionViewDataSource([]);
  @state private firstHeaderMode: SupplementaryViewHeaderMode = 'selectableCustom';
  @state private headerSelectionCount = 0;
  @state private itemSelectionCount = 0;
  @state private lastSelection = 'No selection';
  @state private focusSlot = FormatLongPressHeaderMatrixSlot('CELL', 0, 0);
  private readonly headerMatrix: SupplementaryViewHeaderMatrix | undefined;

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    this.headerMatrix = ResolveSupplementaryViewHeaderMatrix(
      app?.launchArgs?.[SUPPLEMENTARY_RIG_HEADER_MATRIX_ARG],
    );
    const rows = this.headerMatrix === SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX
      ? CreateLongPressHeaderMatrixRows()
      : CreateSupplementaryViewSampleRows(this.firstHeaderMode);
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111F' }),
        Label({
          text: 'Selectable supplementary headers',
          fontKey: '~theme.fonts.heading-40',
          color: '#FFFFFF',
          width: 1640,
          height: 52,
        }).translation([140, 24]),
        Button({
          id: SUPPLEMENTARY_RIG_CYCLE_BUTTON_ID,
          text: `Cycle first header: ${this.firstHeaderMode}`,
          width: 480,
          height: 56,
          onClick: () => this.cycleFirstHeaderMode(),
        })
          .translation([140, 82])
          .isInitialFocus()
          .onFindNextFocusable((event) => this.findNextFocusFromCycleButton(event)),
        Label({
          id: 'supplementaryViewSelectionStatus',
          text: `Headers ${this.headerSelectionCount} · Items ${this.itemSelectionCount} · ${this.lastSelection}`,
          fontKey: '~theme.fonts.text-regular-20',
          color: '#A9B8C8',
          width: 1120,
          height: 36,
        }).translation([660, 94]),
        ...(this.headerMatrix === SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX
          ? [Label({
            id: SUPPLEMENTARY_RIG_FOCUS_SLOT_ID,
            text: this.focusSlot,
            fontKey: '~theme.fonts.text-regular-20',
            color: '#FFD166',
            width: 1120,
            height: 32,
          }).translation([660, 126])]
          : []),
        CollectionView({
          id: SUPPLEMENTARY_RIG_COLLECTION_ID,
          dataSource: this.dataSource,
          viewportWidth: 1920,
          viewportHeight: 920,
          rowSpacing: this.headerMatrix === SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX ? 30 : 12,
          onSupplementarySelected: (event: CollectionViewSupplementarySelectionEvent) => {
            this.recordHeaderSelection(event.rowIndex);
          },
          onItemSelected: (event: CollectionViewEvent) => {
            this.recordItemSelection(event.rowIndex, event.itemIndex);
          },
          onItemFocus: (event: CollectionViewEvent) => {
            if (event.type === CollectionEventType.ItemFocused) {
              this.recordCellFocus(event.rowIndex, event.itemIndex);
            }
          },
        })
          .translation([0, 160])
          .width(1920)
          .height(920),
      ]).nextFocusMap(SupplementaryRigFocusMaps.root),
    ];
  }

  cycleFirstHeaderMode(): void {
    if (this.headerMatrix === SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX) {
      return;
    }
    const nextMode = GetNextSupplementaryViewHeaderMode(this.firstHeaderMode);
    this.firstHeaderMode = nextMode;
    this.lastSelection = `First header mode: ${nextMode}`;
    this.dataSource.replaceAllRows(CreateSupplementaryViewSampleRows(nextMode));
    console.info('[SupplementaryViewsRig] first header mode', nextMode);
  }

  findNextFocusFromCycleButton(
    event: INextFocusResolutionEvent,
  ): IFocusable | undefined {
    if (event.sourceInputEvent?.key !== Key.Down) {
      return undefined;
    }
    const collection = this.getSubView<CollectionViewView>(SUPPLEMENTARY_RIG_COLLECTION_ID);
    if (!collection) {
      return undefined;
    }
    // Prime CollectionView-owned supplementary focus before the external focus
    // manager enters the collection. Passive header modes return false here and
    // retain the normal remembered-cell entry behavior.
    collection.onKeyPressUp(false, false);
    return collection;
  }

  recordHeaderSelection(rowIndex: number): void {
    this.headerSelectionCount++;
    this.lastSelection = `Header row ${rowIndex}`;
    console.info('[SupplementaryViewsRig] header selected', rowIndex, this.headerSelectionCount);
  }

  recordItemSelection(rowIndex: number, itemIndex: number | undefined): void {
    if (itemIndex === undefined) {
      return;
    }
    this.itemSelectionCount++;
    this.lastSelection = `Item ${rowIndex}:${itemIndex}`;
    console.info('[SupplementaryViewsRig] item selected', rowIndex, itemIndex, this.itemSelectionCount);
  }

  recordCellFocus(rowIndex: number, itemIndex: number | undefined): void {
    if (this.headerMatrix !== SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX || itemIndex === undefined) {
      return;
    }
    this.focusSlot = FormatLongPressHeaderMatrixSlot('CELL', rowIndex, itemIndex);
  }

  @onNotification(LONG_PRESS_HEADER_MATRIX_FOCUS_NOTIFICATION)
  onLongPressHeaderMatrixFocus(
    notification: INotification<LongPressHeaderMatrixFocusEvent>,
  ): void {
    if (this.headerMatrix !== SUPPLEMENTARY_RIG_LONG_PRESS_MATRIX) {
      return;
    }
    const event = notification.data;
    this.focusSlot = event.focused
      ? FormatLongPressHeaderMatrixSlot('HEADER', event.rowIndex)
      : FormatLongPressHeaderMatrixSlot('CELL', event.rowIndex, this.getRememberedItemIndex(event.rowIndex));
  }

  private getRememberedItemIndex(rowIndex: number): number {
    const collection = this.getSubView<CollectionViewView>(SUPPLEMENTARY_RIG_COLLECTION_ID);
    if (collection?.focusedIndices[0] === rowIndex) {
      return collection.focusedIndices[1];
    }
    return 0;
  }

  getValidationState(): SupplementaryRigValidationState {
    return {
      firstHeaderMode: this.firstHeaderMode,
      headerMatrix: this.headerMatrix,
      headerSelectionCount: this.headerSelectionCount,
      itemSelectionCount: this.itemSelectionCount,
      lastSelection: this.lastSelection,
      focusSlot: this.focusSlot,
    };
  }
}
