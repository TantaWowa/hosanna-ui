/* eslint-disable @hosanna-eslint/no-hosanna-generated-imports */
import {
  ResponsiveCollectionViewResizeRigViewStruct,
  ResponsiveCollectionViewResizeRig,
} from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ResponsiveCollectionViewResizeRig-generated-struct';
import type { ResponsiveCollectionViewResizeRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ResponsiveCollectionViewResizeRig-generated-struct';
/* eslint-enable @hosanna-eslint/no-hosanna-generated-imports */
export { ResponsiveCollectionViewResizeRigViewStruct, ResponsiveCollectionViewResizeRig };

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import {
  type ICollectionViewDataSourceRow,
  type ICollectionViewRowSettings,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import type { HosannaDeviceMetricsChangeEvent } from '@hs-src/hosanna-ui/lib/device-metrics-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export const RESPONSIVE_COLLECTION_BREAKPOINT = 720;
export const RESPONSIVE_COLLECTION_WIDE_STYLE = 'rows.responsiveResizeGrid';
export const RESPONSIVE_COLLECTION_NARROW_STYLE = 'rows.responsiveResizeSingleColumn';

interface ResponsiveResizeItem {
  id: string;
  title: string;
  imageUrl: string;
}

/**
 * Focused proof that an application can react to Hosanna's device-metrics
 * notification and swap CollectionView row styles without replacing its data
 * source, rows, items, or focus target. The breakpoint is intentionally local
 * to this rig; Hosanna only reports the changed surface size.
 */
@view('ResponsiveCollectionViewResizeRig')
export class ResponsiveCollectionViewResizeRigView
  extends BaseExampleScreenView<ResponsiveCollectionViewResizeRigState> {
  protected override showUniversalBackButton = false;
  @state private dataSource = new CollectionViewDataSource(this.makeRows());
  private layoutWidth = -1;

  constructor() {
    super();
    this.updateResponsiveRows();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const collectionTop = 132;
    const collectionHeight = Math.max(240, height - collectionTop);
    const narrow = this.isNarrow(width);
    return [
      Group([
        Rectangle({ id: 'responsiveResizeBackground', width, height, color: '#07162B' }),
        Rectangle({ width, height: 116, color: narrow ? '#7C3AED55' : '#2563EB55' }),
        Label({
          id: 'responsiveResizeTitle',
          text: 'Responsive CollectionView',
          width: Math.max(240, width - 64),
          height: 38,
          color: '#F8FAFC',
          fontKey: '~theme.fonts.text-bold-32',
        }).translation([32, 24]),
        Label({
          id: 'responsiveResizeMode',
          text: narrow
            ? `NARROW · 1 COLUMN · ${width}px`
            : `WIDE · MULTI-COLUMN · ${width}px`,
          width: Math.max(240, width - 64),
          height: 30,
          color: narrow ? '#DDD6FE' : '#BFDBFE',
          fontKey: '~theme.fonts.text-bold-20',
        }).translation([32, 72]),
        CollectionView({
          id: 'responsiveResizeCollection',
          width,
          height: collectionHeight,
          viewportWidth: width,
          viewportHeight: collectionHeight,
          clippingRect: [0, 0, width, collectionHeight],
        }).translation([0, collectionTop]).dataSource(this.dataSource).isInitialFocus(),
      ]).width(width).height(height),
    ];
  }

  protected override handleDeviceMetricsDidChange(event: HosannaDeviceMetricsChangeEvent): void {
    if (this.isPresented) {
      this.updateResponsiveRows();
    }
    super.handleDeviceMetricsDidChange(event);
  }

  override onAppear(): void {
    super.onAppear();
    this.updateResponsiveRows();
  }

  private updateResponsiveRows(): void {
    const width = this.getRigDesignWidth();
    if (width === this.layoutWidth) {
      return;
    }
    this.layoutWidth = width;
    const narrow = this.isNarrow(width);
    const settingsKey = narrow
      ? RESPONSIVE_COLLECTION_NARROW_STYLE
      : RESPONSIVE_COLLECTION_WIDE_STYLE;
    const settingsOverrides = this.makeRowSettings(width, narrow);
    const rows = this.dataSource.getRows().map((row) => ({
      ...row,
      settingsKey,
      settings: undefined,
      settingsOverrides,
    }));
    this.dataSource.replaceAllRows(rows);
  }

  private makeRowSettings(width: number, narrow: boolean): Partial<ICollectionViewRowSettings> {
    const horizontalMargin = narrow ? 24 : 32;
    const spacing = narrow ? 14 : 20;
    const contentWidth = Math.max(240, width - horizontalMargin * 2);
    const columns = narrow ? 1 : Math.max(2, Math.min(5, Math.floor((contentWidth + spacing) / 280)));
    const cellWidth = Math.floor((contentWidth - (columns - 1) * spacing) / columns);
    const cellHeight = Math.round(cellWidth * 9 / 16);
    return {
      cellSettingsKey: 'cells.responsiveResize',
      cellSize: [cellWidth, cellHeight],
      numCols: columns,
      height: -1,
      spacing,
      contentOffset: [horizontalMargin, 0],
      screenPosition: [0, 0],
      viewportWidth: width,
      floatingFocusAreaWidth: horizontalMargin + contentWidth,
      headerSettings: {
        headerAppearance: 'onTop',
        headerComponent: '',
        height: 42,
        labelOffset: [horizontalMargin, 0],
        fontKey: this.appConfig.get<string>('theme.fonts.text-bold-20')!,
      },
    };
  }

  private isNarrow(width: number): boolean {
    return width < RESPONSIVE_COLLECTION_BREAKPOINT;
  }

  private makeRows(): ICollectionViewDataSourceRow<{ label: string }, ResponsiveResizeItem>[] {
    return [
      this.makeRow('responsive-featured', 'Featured', 8),
      this.makeRow('responsive-latest', 'Latest', 8),
      this.makeRow('responsive-library', 'Library', 8),
    ];
  }

  private makeRow(
    id: string,
    label: string,
    count: number,
  ): ICollectionViewDataSourceRow<{ label: string }, ResponsiveResizeItem> {
    const items: ResponsiveResizeItem[] = [];
    for (let index = 0; index < count; index++) {
      items.push({
        id: `${id}-item-${index}`,
        title: `${label} ${index + 1}`,
        imageUrl: index % 2 === 0
          ? 'pkg:/assets/images/rigs/paris.jpg'
          : 'pkg:/assets/images/rigs/london.jpg',
      });
    }
    return {
      id,
      settingsKey: RESPONSIVE_COLLECTION_WIDE_STYLE,
      data: { label },
      items,
    };
  }
}
