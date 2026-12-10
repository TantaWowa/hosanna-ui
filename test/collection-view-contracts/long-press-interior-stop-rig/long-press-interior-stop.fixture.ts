import type {
  ICollectionViewHeaderSettings,
  ICollectionViewRowSettings,
} from '@hs-src/hosanna-list/CollectionViewAPI';

export type LongPressContractHeaderMode = 'focusable' | 'passive' | 'hidden';
export type LongPressContractRowType = 'HorizontalRow' | 'GridRow' | 'ListRow';

export interface LongPressContractRowDefinition {
  id: string;
  label: string;
  rowType: LongPressContractRowType;
  headerMode: LongPressContractHeaderMode;
  height: number;
  cellSize: [number, number];
  spacing: number;
  itemCount: number;
}

export const longPressContractStrategies = ['fixed', 'floating', 'hybrid'] as const;

export const longPressContractRows: readonly LongPressContractRowDefinition[] = [
  { id: 'h0-focusable', label: 'H0 · HorizontalRow · FOCUSABLE', rowType: 'HorizontalRow', headerMode: 'focusable', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h1-focusable', label: 'H1 · GridRow · FOCUSABLE', rowType: 'GridRow', headerMode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h2-focusable', label: 'H2 · ListRow · FOCUSABLE', rowType: 'ListRow', headerMode: 'focusable', height: 1014, cellSize: [384, 216], spacing: 30, itemCount: 4 },
  { id: 'p3-passive', label: 'P3 · HorizontalRow · PASSIVE', rowType: 'HorizontalRow', headerMode: 'passive', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h4-focusable', label: 'H4 · GridRow · FOCUSABLE', rowType: 'GridRow', headerMode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'x5-hidden', label: 'X5 · ListRow · HIDDEN', rowType: 'ListRow', headerMode: 'hidden', height: 954, cellSize: [384, 216], spacing: 30, itemCount: 4 },
  { id: 'h6-focusable', label: 'H6 · HorizontalRow · FOCUSABLE', rowType: 'HorizontalRow', headerMode: 'focusable', height: 290, cellSize: [384, 216], spacing: 30, itemCount: 8 },
  { id: 'h7-focusable', label: 'H7 · GridRow · FOCUSABLE', rowType: 'GridRow', headerMode: 'focusable', height: 522, cellSize: [384, 216], spacing: 30, itemCount: 8 },
];

export const longPressContractBaseSettings: ICollectionViewRowSettings = {
  rowType: 'HorizontalRow',
  height: 290,
  cellSize: [384, 216],
  cellSettingsKey: 'cells.regular',
  contentOffset: [120, 0],
  spacing: 30,
  screenPosition: [0, 92],
  viewportWidth: 1800,
  focusSettings: {
    indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    feedbackOffsets: [4, 4, -4, -4],
    indicatorBlendColor: '#66E3FF',
  },
};

export const longPressContractItemIds = Object.fromEntries(
  longPressContractRows.map((row) => [
    row.id,
    Array.from({ length: row.itemCount }, (_, itemIndex) => `${row.id}-item-${itemIndex}`),
  ]),
) as Record<string, string[]>;

export function getLongPressContractHeaderSettings(
  mode: LongPressContractHeaderMode,
): ICollectionViewHeaderSettings {
  if (mode === 'hidden') {
    return { headerAppearance: 'none', height: 0 };
  }
  return {
    headerAppearance: 'onTop',
    height: 60,
    positionOffset: [120, 0],
    isFocusable: mode === 'focusable',
  };
}
