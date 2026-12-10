// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewDeviceFragmentConstraintsRigViewStruct, CollectionViewDeviceFragmentConstraintsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDeviceFragmentConstraintsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewDeviceFragmentConstraintsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDeviceFragmentConstraintsRig-generated-struct';
export { CollectionViewDeviceFragmentConstraintsRigViewStruct, CollectionViewDeviceFragmentConstraintsRig };

import { DeviceLayoutOrientation, IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { DevicePreset, getDevicePreset, getPresetMetrics } from '@hs-src/hosanna-ui/lib/device-presets';
import { HosannaDeviceMetricsChangeEvent } from '@hs-src/hosanna-ui/lib/device-metrics-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { AppConfig, ConstraintFunctionName, ConstraintProperty } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const IMAGE_CELL_STYLE_ID = 'constraintDevicePhoneImages';
const NO_IMAGE_CELL_STYLE_ID = 'constraintDevicePhoneNoImages';
const ROW_COUNT = 12;
const MAX_ITEMS_PER_ROW = 6;
const ROW_TYPES = ['viewport-full', 'viewport-small', 'viewport-medium'];
const DEVICE_IDS = ['rokusd', 'rokuhd', 'rokufhd'];
const POSTER_URL_BASE = 'https://via.assets.so/movie.png?id=92&q=95';

type WebOrientationRuntimeApi = {
  applyDevice: (device: string) => void;
};

interface FragmentCellItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  loadWidth: number;
  loadHeight: number;
  rowType: string;
  sizeLabel: string;
}

@view('CollectionViewDeviceFragmentConstraintsRig')
export class CollectionViewDeviceFragmentConstraintsRigView extends BaseExampleScreenView<CollectionViewDeviceFragmentConstraintsRigState> {
  @inject() private hosannaDevice!: IHosannaDevice;

  @state private dataSource = new CollectionViewDataSource([]);
  @state private selectedDeviceIndex = 0;
  @state private collectionVersion = 0;
  @state private imagesEnabled = true;

  private didInitialize = false;
  private selectedDeviceId = DEVICE_IDS[0];

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureInitialized();
    const preset = this.getSelectedPreset();
    const metrics = getPresetMetrics(preset, DeviceLayoutOrientation.Landscape);
    return [
      Group([
        Group([
          Rectangle({ color: '#222b34', width: 1920, height: 1080 }),
          CollectionView({ id: `deviceFragmentConstraintsCollection${this.collectionVersion}` })
            .width(1920)
            .height(1080)
            .nextFocusMap({
              up: 'deviceFragmentConstraintsImagesButton',
              none: 'deviceFragmentConstraintsImagesButton',
              back: 'deviceFragmentConstraintsImagesButton',
            })
            .dataSource(this.dataSource),
        ]),
        Group([
          VGroup([
            Label({
              text: this.getRigTitle(),
              width: 520,
              height: 30,
              fontKey: '~theme.fonts.text-bold-16',
              color: '#ffffff',
            }),
            ComboBox({
              id: 'deviceFragmentConstraintsDevicePicker',
              width: 420,
              height: 52,
              selectedIndex: this.selectedDeviceIndex,
              items: this.getDeviceItems(),
              maxVisibleItems: DEVICE_IDS.length,
              styleKey: 'controls.ComboBox.default',
            }).onSelectionChange((event: ComboBoxEvent) => this.selectDevice(event.index))
              .nextFocusMap({ down: 'deviceFragmentConstraintsImagesButton' }),
            Group([
              Button({
                id: 'deviceFragmentConstraintsImagesButton',
                text: this.imagesEnabled ? 'Images On' : 'Images Off',
              }).width(420).height(52).onClick(() => this.toggleImages())
                .nextFocusMap({ up: 'deviceFragmentConstraintsDevicePicker', down: `deviceFragmentConstraintsCollection${this.collectionVersion}` }),
            ]).width(420).height(52),
            Label({
              text: `${metrics.width}x${metrics.height}\n${this.getCellStyleKey()}\n${ROW_COUNT} rows, ${MAX_ITEMS_PER_ROW} items per row`,
              width: 420,
              height: 80,
              fontKey: '~theme.fonts.text-regular-16',
              color: '#dce7ff',
              wrap: true,
            }),
          ]).translation([48, 84]).itemSpacing(12).width(440).height(304),
        ]),
      ]),
    ];
  }

  protected override handleDeviceMetricsDidChange(event: HosannaDeviceMetricsChangeEvent): void {
    this.syncSelectionFromRuntime();
    if (this.shouldRebuildForDeviceMetricsChange(event)) {
      this.rebuildCollection();
      return;
    }
    this.invalidateRig();
  }

  private ensureInitialized(): void {
    if (this.didInitialize) {
      return;
    }
    this.didInitialize = true;
    this.registerCellStyle();
    this.syncSelectionFromRuntime();
    this.rebuildCollection(false);
  }

  private registerCellStyle(): void {
    const cells: Record<string, unknown> = {};
    cells[this.getImageCellStyleId()] = this.createFragmentCellStyle(true);
    cells[this.getNoImageCellStyleId()] = this.createFragmentCellStyle(false);
    (this.appConfig as AppConfig).set('cells', cells, true);
    (this.appConfig as AppConfig).resetCache();
  }

  protected getImageCellStyleId(): string {
    return IMAGE_CELL_STYLE_ID;
  }

  protected getNoImageCellStyleId(): string {
    return NO_IMAGE_CELL_STYLE_ID;
  }


  protected getRigTitle(): string {
    return 'CollectionView Fragment Constraints';
  }

  private rebuildCollection(invalidate = true): void {
    const preset = this.getSelectedPreset();
    const metrics = getPresetMetrics(preset, DeviceLayoutOrientation.Landscape);
    this.dataSource = new CollectionViewDataSource(this.createRows(metrics.width, metrics.height));
    this.collectionVersion++;
    if (invalidate) {
      this.invalidateRig();
    }
  }

  private createRows(deviceWidth: number, deviceHeight: number): ICollectionViewDataSourceRow<{ label: string }, FragmentCellItem>[] {
    const rows: ICollectionViewDataSourceRow<{ label: string }, FragmentCellItem>[] = [];
    for (let index = 0; index < ROW_COUNT; index++) {
      const rowType = ROW_TYPES[index % ROW_TYPES.length];
      const size = this.getCellSize(rowType, deviceWidth, deviceHeight);
      rows.push({
        id: `device-fragment-row-${index}`,
        settingsKey: 'rows.regular',
        settingsOverrides: {
          rowType: 'HorizontalRow',
          cellSettingsKey: this.getCellStyleKey(),
          cellSize: size,
          height: size[1],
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
        data: { label: `${index + 1}. ${rowType} ${size[0]}x${size[1]}` },
        items: this.createItems(index, rowType, size),
      });
    }
    return rows;
  }

  private createItems(rowIndex: number, rowType: string, size: [number, number]): FragmentCellItem[] {
    const items: FragmentCellItem[] = [];
    for (let itemIndex = 0; itemIndex < MAX_ITEMS_PER_ROW; itemIndex++) {
      items.push(this.createItem(rowIndex, itemIndex, rowType, size));
    }
    return items;
  }

  private createItem(rowIndex: number, itemIndex: number, rowType: string, size: [number, number]): FragmentCellItem {
    return {
      id: `device-fragment-item-${rowIndex}-${itemIndex}`,
      title: `${rowType} ${itemIndex + 1} - ${size[0]}x${size[1]}`,
      description: 'One fragment style resolves against this row cell. Change Roku output to rebuild and recalc constraints.',
      imageUrl: this.createPosterUrl(size[0], size[1], rowIndex, itemIndex),
      loadWidth: size[0],
      loadHeight: size[1],
      rowType,
      sizeLabel: `${size[0]}x${size[1]}`,
    };
  }

  private getScreenPosition(rowType: string): [number, number] {
    if (rowType === 'viewport-full') {
      return [0, 0];
    }
    return [0, 120];
  }

  private getCellSize(rowType: string, deviceWidth: number, deviceHeight: number): [number, number] {
    if (rowType === 'viewport-full') {
      return [deviceWidth, deviceHeight];
    }
    const scale = rowType === 'viewport-small' ? 0.42 : 0.68;
    return [
      Math.max(140, Math.round(deviceWidth * scale)),
      Math.max(260, Math.round(deviceHeight * scale)),
    ];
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

  protected createFragmentCellStyle(imagesEnabled = true): Record<string, unknown> {
    const titleFont = this.resolveThemeFont('~theme.fonts.text-bold-16');
    const bodyFont = this.resolveThemeFont('~theme.fonts.text-regular-16');
    return {
      $supportsDataMap: true,
      cacheFragmentConstraintLayout: true,
      views: {
        base: [
          this.createBackgroundView(imagesEnabled, 10, 10),
          // Border sits above poster but below copy/icons so blend/tint cannot wipe the whole card on web.
          {
            id: 'cellBorder',
            subType: 'Poster',
            uri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
            loadSync: true,
            loadDisplayMode: 'scaleToFill',
            blendColor: '#ffffffff',
            width: 10,
            height: 10,
          },
          { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 10, height: 40, fontKey: titleFont, color: '#ffffff', wrap: false, maxLines: 1 },
          { id: 'bottomPanel', subType: 'Rectangle', color: '#000000', opacity: 0.5, width: 10, height: 132 },
          { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 10, height: 72, fontKey: bodyFont, color: '#ffffff', wrap: true, maxLines: 3 },
          { id: 'icon1', subType: 'Rectangle', color: '#f5c84b', width: 28, height: 28 },
          { id: 'icon2', subType: 'Rectangle', color: '#6be675', width: 28, height: 28 },
          { id: 'icon3', subType: 'Rectangle', color: '#6ea8ff', width: 28, height: 28 },
        ],
        normal: {},
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'backgroundPoster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'backgroundPoster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 18] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 18] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 18, 18] },
          { viewId: 'bottomPanel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'bottomPanel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'left', 'left', 18] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 18] },
          { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'right', 'right', -18] },
          { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 22] },
          { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon3', 'right', 'left', -10] },
          { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon3', 'centerY', 'centerY', 0] },
          { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'right', 'left', -10] },
          { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'centerY', 'centerY', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['bottomPanel', 'left', 'icon1', 'left', 18, 14] },
          { viewId: 'cellBorder', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'cellBorder', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
        ],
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
      loadWidth: '${data.loadWidth}',
      loadHeight: '${data.loadHeight}',
    };
  }

  private selectDevice(index: number): void {
    const selectedDeviceId = this.getOrderedDeviceIds()[index] ?? this.selectedDeviceId;
    this.selectedDeviceId = selectedDeviceId;
    this.selectedDeviceIndex = 0;
    this.applySelectedDeviceToWebRuntime();
    this.rebuildCollection();
  }


  private toggleImages(): void {
    this.imagesEnabled = !this.imagesEnabled;
    this.rebuildCollection();
  }

  protected getCellStyleKey(): string {
    return `cells.${this.imagesEnabled ? this.getImageCellStyleId() : this.getNoImageCellStyleId()}`;
  }

  private getSelectedPreset(): DevicePreset {
    return getDevicePreset(this.selectedDeviceId) ?? getDevicePreset(DEVICE_IDS[0])!;
  }

  private getDeviceItems(): IComboBoxItem[] {
    return this.getOrderedDeviceIds().map((id) => {
      const preset = getDevicePreset(id)!;
      return { label: preset.label, value: id };
    });
  }

  private getOrderedDeviceIds(): string[] {
    if (!DEVICE_IDS.includes(this.selectedDeviceId)) {
      return DEVICE_IDS;
    }
    return [
      this.selectedDeviceId,
      ...DEVICE_IDS.filter((id) => id !== this.selectedDeviceId),
    ];
  }

  private applySelectedDeviceToWebRuntime(): void {
    const preset = this.getSelectedPreset();
    const runtimeApi = (globalThis as unknown as { __hosannaOrientation?: WebOrientationRuntimeApi }).__hosannaOrientation;
    runtimeApi?.applyDevice(preset.id);
  }

  private syncSelectionFromRuntime(): void {
    const selectedIndex = this.hosannaDevice.devicePreset === undefined ? -1 : DEVICE_IDS.indexOf(this.hosannaDevice.devicePreset);
    if (selectedIndex >= 0) {
      this.selectedDeviceId = DEVICE_IDS[selectedIndex];
      this.selectedDeviceIndex = 0;
    }
  }

  private shouldRebuildForDeviceMetricsChange(event: HosannaDeviceMetricsChangeEvent): boolean {
    const reasons: string[] = event.reasons;
    return reasons.includes('resolution') || reasons.includes('device-preset');
  }

  private invalidateRig(): void {
    this.viewManager.forceInvalidateViewState(this);
    this.viewManager.invalidateViewLayout(this);
  }
}
