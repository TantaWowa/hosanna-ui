import { describe, expect, it } from 'vitest';
import {
  CollectionViewFocusIndicatorTransitionType,
  RowFocusAnimationStrategy,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import {
  CreateVerticalStickyFocusRectRows,
  VERTICAL_STICKY_FOCUS_RECT_SECTION,
  VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES,
} from './CollectionViewVerticalStickyFocusRectRig';

describe('CollectionViewVerticalStickyFocusRectRig', () => {
  it('owns one deterministic sticky header and its dependent row', () => {
    const rows = CreateVerticalStickyFocusRectRows();

    expect(rows.map(row => row.id)).toEqual([
      'vertical-sticky-lead',
      'vertical-sticky-header',
      'vertical-sticky-dependent',
      'vertical-sticky-tail',
    ]);
    expect(rows[1].settings).toMatchObject({
      sectionHeader: true,
      sectionName: VERTICAL_STICKY_FOCUS_RECT_SECTION,
      cellSize: [340, 120],
    });
    expect(rows[2].settings).toMatchObject({
      parentSectionName: VERTICAL_STICKY_FOCUS_RECT_SECTION,
      screenPosition: [0, 364],
      clippingRect: [0, 364, 1920, 790],
    });
  });

  it('keeps the reproduction on continuous focus with stable item identities', () => {
    const rows = CreateVerticalStickyFocusRectRows();

    expect(rows.every(row =>
      row.settings?.focusSettings?.transitionType === CollectionViewFocusIndicatorTransitionType.Continuous
      && row.settings?.focusSettings?.horizAnimSettings === RowFocusAnimationStrategy.Floating,
    )).toBe(true);
    expect(rows.flatMap(row => row.items).map(item => item.id)).toHaveLength(16);
    expect(new Set(rows.flatMap(row => row.items).map(item => item.id)).size).toBe(16);
    expect(rows.map(row => [row.items[0]?.tileWidth, row.items[0]?.tileHeight])).toEqual([
      [320, 180],
      [340, 120],
      [520, 180],
      [250, 250],
    ]);
  });

  it('offers all three vertical strategies for manual comparison', () => {
    expect(VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES).toEqual([
      { label: 'Fixed', value: 'fixed' },
      { label: 'Floating', value: 'floating' },
      { label: 'Hybrid', value: 'hybrid' },
    ]);
  });
});
