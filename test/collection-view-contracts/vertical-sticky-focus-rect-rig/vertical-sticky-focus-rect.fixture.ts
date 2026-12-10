import { CollectionViewFocusIndicatorTransitionType, RowFocusAnimationStrategy } from '@hs-src/hosanna-list/CollectionViewAPI';

export const verticalStickyFocusRectRows = [
  { id: 'vertical-sticky-lead', label: '1. Lead-in row', height: 292, cellSize: [320, 180], spacing: 36 },
  { id: 'vertical-sticky-header', label: '2. Sticky header — continuous', height: 232, cellSize: [340, 120], spacing: 90 },
  { id: 'vertical-sticky-dependent', label: '3. Dependent row — press Up from here', height: 300, cellSize: [520, 180], spacing: 110 },
  { id: 'vertical-sticky-tail', label: '4. Tail row', height: 356, cellSize: [250, 250], spacing: 60 },
] as const;

export const verticalStickyFocusRectBaseSettings = {
  rowType: 'HorizontalRow',
  cellSettingsKey: 'cells.focusTransitionRig',
  contentOffset: [160, 0],
  screenPosition: [0, 132],
  clippingRect: [0, 0, 1920, 790],
  viewportWidth: 1760,
  headerSettings: {
    headerAppearance: 'onTop',
    height: 60,
    positionOffset: [160, 0],
    labelOffset: [160, 8],
  },
  focusSettings: {
    transitionType: CollectionViewFocusIndicatorTransitionType.Continuous,
    indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
    indicatorBlendColor: '#49D6C8',
    feedbackOffsets: [-14, -14, 14, 14],
    horizAnimSettings: RowFocusAnimationStrategy.Floating,
  },
} as const;

export const verticalStickyFocusRectItemIds = Object.fromEntries(
  verticalStickyFocusRectRows.map((row) => [
    row.id,
    Array.from({ length: 4 }, (_, index) => `${row.id}-item-${index}`),
  ]),
) as Record<(typeof verticalStickyFocusRectRows)[number]['id'], string[]>;
