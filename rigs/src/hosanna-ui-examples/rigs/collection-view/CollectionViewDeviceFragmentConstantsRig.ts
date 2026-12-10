// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewDeviceFragmentConstantsRigViewStruct, CollectionViewDeviceFragmentConstantsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDeviceFragmentConstantsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewDeviceFragmentConstantsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDeviceFragmentConstantsRig-generated-struct';
export { CollectionViewDeviceFragmentConstantsRigViewStruct, CollectionViewDeviceFragmentConstantsRig };

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COMPACT_VIEWPORT_WIDTH = 393;
const COMPACT_VIEWPORT_HEIGHT = 852;
const ROW_COUNT = 12;
const MAX_ITEMS_PER_ROW = 6;
const ROW_TYPES = ['viewport-full', 'viewport-small', 'viewport-medium'] as const;
const POSTER_URL_BASE = 'https://via.assets.so/movie.png?id=92&q=95';

const CELL_STYLE_BY_ROW_TYPE: Record<RowType, { imageId: string; noImageId: string; size: [number, number] }> = {
  'viewport-full': {
    imageId: 'constantCompactViewportFullscreenImages',
    noImageId: 'constantCompactViewportFullscreenNoImages',
    size: [COMPACT_VIEWPORT_WIDTH, COMPACT_VIEWPORT_HEIGHT],
  },
  'viewport-small': {
    imageId: 'constantCompactViewportSmallImages',
    noImageId: 'constantCompactViewportSmallNoImages',
    size: [Math.round(COMPACT_VIEWPORT_WIDTH * 0.42), Math.round(COMPACT_VIEWPORT_HEIGHT * 0.42)],
  },
  'viewport-medium': {
    imageId: 'constantCompactViewportMediumImages',
    noImageId: 'constantCompactViewportMediumNoImages',
    size: [Math.round(COMPACT_VIEWPORT_WIDTH * 0.68), Math.round(COMPACT_VIEWPORT_HEIGHT * 0.68)],
  },
};

type RowType = typeof ROW_TYPES[number];

interface FragmentCellItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  rowType: string;
  sizeLabel: string;
}

@view('CollectionViewDeviceFragmentConstantsRig')
export class CollectionViewDeviceFragmentConstantsRigView extends BaseExampleScreenView<CollectionViewDeviceFragmentConstantsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);
  @state private collectionVersion = 0;
  @state private imagesEnabled = true;

  private didInitialize = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureInitialized();
    return [
      Group([
        Group([
          Rectangle({ color: '#222b34', width: 1920, height: 1080 }),
          CollectionView({ id: `deviceFragmentConstantsCollection${this.collectionVersion}` })
            .width(1920)
            .height(1080)
            .nextFocusMap({
              up: 'deviceFragmentConstantsImagesButton',
              none: 'deviceFragmentConstantsImagesButton',
              back: 'deviceFragmentConstantsImagesButton',
            })
            .dataSource(this.dataSource),
        ]),
        Group([
          VGroup([
            Label({
              id: 'deviceFragmentConstantsInfo',
              text: 'CollectionView Fragment Constants',
              width: 520,
              height: 30,
              fontKey: '~theme.fonts.text-bold-16',
              color: '#ffffff',
            }),
            Label({
              text: `Compact viewport fixed fragments (${COMPACT_VIEWPORT_WIDTH}x${COMPACT_VIEWPORT_HEIGHT})\n3 active cell styles, no constraints\n${ROW_COUNT} rows, ${MAX_ITEMS_PER_ROW} items per row`,
              width: 420,
              height: 92,
              fontKey: '~theme.fonts.text-regular-16',
              color: '#dce7ff',
              wrap: true,
            }),
            Group([
              Button({
                id: 'deviceFragmentConstantsImagesButton',
                text: this.imagesEnabled ? 'Images On' : 'Images Off',
              }).width(420).height(52).onClick(() => this.toggleImages())
                .nextFocusMap({ down: `deviceFragmentConstantsCollection${this.collectionVersion}` }),
            ]).width(420).height(52),
          ]).translation([48, 48]).itemSpacing(12).width(440).height(204),
        ]),
      ]),
    ];
  }

  private ensureInitialized(): void {
    if (this.didInitialize) {
      return;
    }
    this.didInitialize = true;
    this.registerCellStyles();
    this.rebuildCollection(false);
  }

  private registerCellStyles(): void {
    const styles: Record<string, Record<string, unknown>> = {};
    for (const rowType of ROW_TYPES) {
      const style = CELL_STYLE_BY_ROW_TYPE[rowType];
      styles[style.imageId] = this.createFragmentCellStyle(style.size, true);
      styles[style.noImageId] = this.createFragmentCellStyle(style.size, false);
    }
    (this.appConfig as AppConfig).set('cells', styles, true);
    (this.appConfig as AppConfig).resetCache();
  }

  private rebuildCollection(invalidate = true): void {
    this.dataSource = new CollectionViewDataSource(this.createRows());
    this.collectionVersion++;
    if (invalidate) {
      this.viewManager.forceInvalidateViewState(this);
      this.viewManager.invalidateViewLayout(this);
    }
  }

  private createRows(): ICollectionViewDataSourceRow<{ label: string }, FragmentCellItem>[] {
    const rows: ICollectionViewDataSourceRow<{ label: string }, FragmentCellItem>[] = [];
    for (let index = 0; index < ROW_COUNT; index++) {
      const rowType = ROW_TYPES[index % ROW_TYPES.length];
      const style = CELL_STYLE_BY_ROW_TYPE[rowType];
      rows.push({
        id: `device-fragment-constant-row-${index}`,
        settingsKey: 'rows.regular',
        settingsOverrides: {
          rowType: 'HorizontalRow',
          cellSettingsKey: this.getCellStyleKey(rowType),
          cellSize: style.size,
          height: style.size[1],
          spacing: 24,
          contentOffset: [0, 0],
          screenPosition: this.getScreenPosition(rowType),
          headerSettings: {
            headerAppearance: 'none',
            height: 0,
            labelOffset: [0, 0],
            fontKey: this.resolveThemeFont('~theme.fonts.text-bold-16'),
            textColor: '#ffffff',
            backgroundVisible: false,
          },
          focusSettings: {
            indicatorImageUri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
            feedbackOffsets: [0, 0, 0, 0],
          },
        },
        data: { label: `${index + 1}. ${rowType} ${style.size[0]}x${style.size[1]}` },
        items: this.createItems(index, rowType, style.size),
      });
    }
    return rows;
  }

  private createItems(rowIndex: number, rowType: RowType, size: [number, number]): FragmentCellItem[] {
    const items: FragmentCellItem[] = [];
    for (let index = 0; index < MAX_ITEMS_PER_ROW; index++) {
      items.push({
        id: `device-fragment-constant-item-${rowIndex}-${index}`,
        title: `${rowType} ${index + 1} - ${size[0]}x${size[1]}`,
        description: 'Fixed fragment JSON uses absolute dimensions and translations. No constraint rules are registered for this cell.',
        imageUrl: this.createPosterUrl(size[0], size[1], rowIndex, index),
        rowType,
        sizeLabel: `${size[0]}x${size[1]}`,
      });
    }
    return items;
  }

  private getScreenPosition(rowType: RowType): [number, number] {
    if (rowType === 'viewport-full') {
      return [0, 0];
    }
    return [0, 120];
  }

  private createFragmentCellStyle(size: [number, number], imagesEnabled: boolean): Record<string, unknown> {
    const width = size[0];
    const height = size[1];
    const scale = width / COMPACT_VIEWPORT_WIDTH;
    const margin = this.scaled(18, scale);
    const iconSize = this.scaled(28, scale);
    const iconGap = this.scaled(10, scale);
    const panelHeight = Math.min(this.scaled(132, scale), Math.max(72, height - (margin * 2)));
    const iconY = height - panelHeight + this.scaled(22, scale);
    const titleHeight = this.scaled(40, scale);
    const descriptionHeight = Math.max(36, panelHeight - this.scaled(44, scale));
    const icon3X = width - margin - iconSize;
    const icon2X = icon3X - iconGap - iconSize;
    const icon1X = icon2X - iconGap - iconSize;
    const descriptionWidth = Math.max(40, icon1X - margin - this.scaled(14, scale));
    const titleFont = this.resolveThemeFont('~theme.fonts.text-bold-16');
    const bodyFont = this.resolveThemeFont('~theme.fonts.text-regular-16');

    return {
      $supportsDataMap: true,
      width,
      height,
      views: {
        base: [
          this.createBackgroundView(imagesEnabled, width, height),
          {
            id: 'cellBorder',
            subType: 'Poster',
            uri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
            loadSync: true,
            loadDisplayMode: 'scaleToFill',
            blendColor: '#ffffffff',
            width,
            height,
          },
          { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: width - (margin * 2), height: titleHeight, translation: [margin, margin], fontKey: titleFont, color: '#ffffff', wrap: false, maxLines: 1 },
          { id: 'bottomPanel', subType: 'Rectangle', color: '#000000', opacity: 0.5, width, height: panelHeight, translation: [0, height - panelHeight] },
          { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: descriptionWidth, height: descriptionHeight, translation: [margin, height - panelHeight + margin], fontKey: bodyFont, color: '#ffffff', wrap: true, maxLines: 3 },
          { id: 'icon1', subType: 'Rectangle', color: '#f5c84b', width: iconSize, height: iconSize, translation: [icon1X, iconY] },
          { id: 'icon2', subType: 'Rectangle', color: '#6be675', width: iconSize, height: iconSize, translation: [icon2X, iconY] },
          { id: 'icon3', subType: 'Rectangle', color: '#6ea8ff', width: iconSize, height: iconSize, translation: [icon3X, iconY] },
        ],
        normal: {},
      },
    };
  }

  private createBackgroundView(imagesEnabled: boolean, width: number, height: number): Record<string, unknown> {
    if (!imagesEnabled) {
      return { id: 'backgroundPoster', subType: 'Rectangle', color: '#314052', width, height };
    }
    return {
      id: 'backgroundPoster',
      subType: 'Poster',
      uri: '${data.imageUrl}',
      loadDisplayMode: 'scaleToFill',
      width,
      height,
      loadWidth: width,
      loadHeight: height,
    };
  }

  private toggleImages(): void {
    this.imagesEnabled = !this.imagesEnabled;
    this.rebuildCollection();
  }

  private getCellStyleKey(rowType: RowType): string {
    const style = CELL_STYLE_BY_ROW_TYPE[rowType];
    return `cells.${this.imagesEnabled ? style.imageId : style.noImageId}`;
  }

  private scaled(value: number, scale: number): number {
    return Math.max(1, Math.round(value * scale));
  }

  private createPosterUrl(width: number, height: number, rowIndex: number, itemIndex: number): string {
    return `${POSTER_URL_BASE}&w=${Math.round(width)}&h=${Math.round(height)}&row=${rowIndex}&item=${itemIndex}`;
  }

  private resolveThemeFont(fontKey: string): string {
    if (!fontKey.startsWith('~')) {
      return fontKey;
    }
    const path = fontKey.slice(1);
    const resolved = (this.appConfig as AppConfig).get<string>(path);
    return resolved != null && resolved !== '' ? resolved : fontKey;
  }
}
