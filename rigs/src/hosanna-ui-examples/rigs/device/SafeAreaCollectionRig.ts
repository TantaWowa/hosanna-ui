// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SafeAreaCollectionRigViewStruct, SafeAreaCollectionRig } from '@hs-generated/hosanna-ui-examples/rigs/device/SafeAreaCollectionRig-generated-struct';

export { SafeAreaCollectionRigViewStruct, SafeAreaCollectionRig };

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import {
  CollectionViewSafeAreaBehavior,
  type ICollectionViewDataSourceRow,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { SafeArea, SafeAreaEdge } from '@hs-src/hosanna-ui/views/groups/SafeArea';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SafeAreaPresentation } from '@hs-src/hosanna-ui/views/screens/SafeAreaScreen';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SafeAreaCollectionRig')
export class SafeAreaCollectionRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;
  protected override safeAreaPresentation = SafeAreaPresentation.FullBleed;

  private readonly collectionDataSource = new CollectionViewDataSource(
    this.makeRows()
  );

  constructor() {
    super();
    this.appConfig.set('cells', {
      safeAreaCard: {
        $supportsDataMap: true,
        views: {
          base: [
            {
              id: 'cardBackground',
              subType: 'Rectangle',
              width: 342,
              height: 112,
              color: '#163A66',
              cornerRadius: 18,
            },
            {
              id: 'cardAccent',
              subType: 'Rectangle',
              width: 8,
              height: 72,
              color: '#60A5FA',
              translation: [18, 20],
            },
            {
              id: 'cardTitle',
              subType: 'Label',
              text: '${data.title}',
              width: 282,
              height: 48,
              color: '#DBEAFE',
              fontKey: '~theme.fonts.text-bold-18',
              verticalAlignment: 'center',
              translation: [42, 32],
            },
          ],
          normal: {
            cardBackground: { color: '#163A66' },
            cardAccent: { color: '#60A5FA' },
            cardTitle: { color: '#DBEAFE' },
          },
          focused: {
            cardBackground: { color: '#F8FAFC' },
            cardAccent: { color: '#7C3AED' },
            cardTitle: { color: '#172554' },
          },
        },
      },
    }, true);
    this.appConfig.resetCache();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();

    return [
      Group([
        Rectangle({ color: '#07162B', width, height }),
        Rectangle({ color: '#2563EB44', width, height: Math.round(height * 0.22) }),
        Rectangle({ color: '#7C3AED44', width, height: Math.round(height * 0.22) })
          .translation([0, Math.round(height * 0.78)]),
        CollectionView({
          id: 'safeAreaFullViewportCollection',
          width,
          height,
          viewportWidth: width,
          viewportHeight: height,
          floatingFocusAreaHeight: height,
          verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
          safeAreaBehavior: CollectionViewSafeAreaBehavior.FullViewportSafeFocus,
          dataSource: this.collectionDataSource,
        }).isInitialFocus(),
        SafeArea([
          Label({
            text: 'FULL VIEWPORT COLLECTION  /  SAFE FOCUS',
            color: '#BFDBFE',
            width: Math.max(280, width - 48),
            height: 34,
            fontKey: '~theme.fonts.text-bold-18',
          }).translation([24, 8]),
        ])
          .edges([SafeAreaEdge.Top])
          .width(width)
          .height(height),
      ]).width(width).height(height),
    ];
  }

  private makeRows(): ICollectionViewDataSourceRow[] {
    const items = [
      'Aurora Stories',
      'Midnight Cities',
      'Quiet Horizons',
      'The Blue Archive',
      'Worlds in Motion',
      'After the Rain',
      'Electric Memory',
      'Last Light',
      'The Far Shore',
      'Night Signals',
    ].map((title, index) => ({
      id: `safe-area-item-${index}`,
      title,
      imageUrl: index % 2 === 0
        ? 'pkg:/assets/images/rigs/paris.jpg'
        : 'pkg:/assets/images/rigs/london.jpg',
    }));

    return [{
      id: 'safe-area-full-viewport-list',
      settingsKey: 'rows.list',
      data: { label: '' },
      settings: {
        contentOffset: [24, 0],
        cellSize: [342, 112],
        // Registered by this rig so the sample has no packaged-image or
        // platform-theme dependency.
        // eslint-disable-next-line @hosanna-eslint/app-config-style-key-valid
        cellSettingsKey: 'cells.safeAreaCard',
        spacing: 14,
        screenPosition: [0, 0],
        viewportWidth: 390,
        floatingFocusAreaWidth: 390,
        headerSettings: { height: 0 },
      },
      items,
    }];
  }
}
