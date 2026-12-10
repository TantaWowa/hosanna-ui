import { CollectionViewFocusIndicatorTransitionType } from '@hs-src/hosanna-list/CollectionViewAPI';

export const focusTransitionFixture = {
  collectionDefault: CollectionViewFocusIndicatorTransitionType.Continuous,
  rows: [
    {
      id: 'default-continuous-landscape',
      itemCount: 4,
      transitionType: undefined,
      settings: {
        rowType: 'HorizontalRow',
        height: 224,
        cellSize: [320, 180],
        spacing: 36,
        contentOffset: [120, 0],
        viewportWidth: 1680,
        screenPosition: [0, 100],
        headerSettings: { headerAppearance: 'none', height: 0 },
        focusSettings: {
          indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
          indicatorBlendColor: '#45D7F0',
          feedbackOffsets: [-8, -8, 8, 8],
        },
      },
    },
    {
      id: 'instant-portrait',
      itemCount: 4,
      transitionType: CollectionViewFocusIndicatorTransitionType.Instant,
      settings: {
        rowType: 'HorizontalRow',
        height: 354,
        cellSize: [220, 330],
        spacing: 48,
        contentOffset: [160, 0],
        viewportWidth: 1640,
        screenPosition: [0, 100],
        headerSettings: { headerAppearance: 'none', height: 0 },
        focusSettings: {
          transitionType: CollectionViewFocusIndicatorTransitionType.Instant,
          indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
          indicatorBlendColor: '#FFB86B',
          feedbackOffsets: [-10, -10, 10, 10],
        },
      },
    },
    {
      id: 'start-end-square',
      itemCount: 4,
      transitionType: CollectionViewFocusIndicatorTransitionType.StartEnd,
      settings: {
        rowType: 'HorizontalRow',
        height: 284,
        cellSize: [250, 250],
        spacing: 60,
        contentOffset: [200, 0],
        viewportWidth: 1600,
        screenPosition: [0, 100],
        headerSettings: { headerAppearance: 'none', height: 0 },
        focusSettings: {
          transitionType: CollectionViewFocusIndicatorTransitionType.StartEnd,
          indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
          indicatorBlendColor: '#A78BFA',
          feedbackOffsets: [-12, -12, 12, 12],
        },
      },
    },
  ],
} as const;
