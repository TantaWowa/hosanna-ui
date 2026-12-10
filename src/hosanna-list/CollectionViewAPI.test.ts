import { describe, expect, it } from 'vitest';
import { ReadingDirection } from '@hs-src/hosanna-ui/lib/locale';
import {
  CollectionViewFocusIndicatorTransitionType,
  CollectionViewReadingDirection,
  createFocusInfoForRowItem,
} from './CollectionViewAPI';

describe('CollectionViewAPI', () => {
  it('exports reading direction as both a runtime value and collection-view type', () => {
    const direction: CollectionViewReadingDirection = CollectionViewReadingDirection.RightToLeft;

    expect(CollectionViewReadingDirection.LeftToRight).toBe('ltr');
    expect(direction).toBe('rtl');
    expect(CollectionViewReadingDirection.LeftToRight).toBe(ReadingDirection.LeftToRight);
    expect(CollectionViewReadingDirection.RightToLeft).toBe(ReadingDirection.RightToLeft);
  });

  it('carries row focus-indicator transition settings into focus info', () => {
    const row = {
      index: 2,
      focusSettings: {
        transitionType: CollectionViewFocusIndicatorTransitionType.Instant,
      },
      useMixedFocusSettings: false,
      content: { items: [{}] },
    };

    const info = createFocusInfoForRowItem(row as never, 0, [20, 30], [100, 80]);

    expect(info.transitionType).toBe(CollectionViewFocusIndicatorTransitionType.Instant);
  });

  it('lets mixed item transition settings override their row', () => {
    const row = {
      index: 2,
      focusSettings: {
        transitionType: CollectionViewFocusIndicatorTransitionType.Continuous,
      },
      useMixedFocusSettings: true,
      content: {
        items: [{
          focusSettings: {
            transitionType: CollectionViewFocusIndicatorTransitionType.StartEnd,
          },
        }],
      },
    };

    const info = createFocusInfoForRowItem(row as never, 0, [20, 30], [100, 80]);

    expect(info.transitionType).toBe(CollectionViewFocusIndicatorTransitionType.StartEnd);
  });
});
