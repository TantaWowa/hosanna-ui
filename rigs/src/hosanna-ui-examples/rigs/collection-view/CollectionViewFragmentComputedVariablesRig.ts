// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewFragmentComputedVariablesRigViewStruct, CollectionViewFragmentComputedVariablesRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFragmentComputedVariablesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewFragmentComputedVariablesRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFragmentComputedVariablesRig-generated-struct';
export { CollectionViewFragmentComputedVariablesRigViewStruct, CollectionViewFragmentComputedVariablesRig };

import { DeviceLayoutOrientation, IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { DevicePreset, getDevicePreset, getPresetMetrics } from '@hs-src/hosanna-ui/lib/device-presets';
import { HosannaDeviceMetricsChangeEvent } from '@hs-src/hosanna-ui/lib/device-metrics-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { AppConfig, ComputedFunctionName, ConstraintFunctionName, ConstraintProperty } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const CELL_STYLE_ID = 'fragmentComputedAdaptiveCard';
const CELL_STYLE_KEY = `cells.${CELL_STYLE_ID}`;
const ROW_COUNT = 9;
const ROW_TYPES = ['compact', 'fluid', 'feature'];
const DEVICE_IDS = ['rokusd', 'rokuhd', 'rokufhd'];
const POSTER_URL = 'https://via.assets.so/movie.png?id=128&q=95&w=720&h=405';

type WebOrientationRuntimeApi = {
  applyDevice: (device: string) => void;
};

interface ComputedCellItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  priority: number;
  rowType: string;
  sizeLabel: string;
}

@view('CollectionViewFragmentComputedVariablesRig')
export class CollectionViewFragmentComputedVariablesRigView extends BaseExampleScreenView<CollectionViewFragmentComputedVariablesRigState> {
  @inject() private hosannaDevice!: IHosannaDevice;

  @state private dataSource = new CollectionViewDataSource([]);
  @state private selectedDeviceIndex = 1;
  @state private collectionVersion = 0;

  private didInitialize = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    this.ensureInitialized();
    const preset = this.getSelectedPreset();
    const metrics = getPresetMetrics(preset, DeviceLayoutOrientation.Landscape);
    return [
      Group([
        Group([
          Rectangle({ color: '#182029', width: 1920, height: 1080 }),
          CollectionView({ id: `fragmentComputedVariablesCollection${this.collectionVersion}` })
            .width(1920)
            .height(1080)
            .nextFocusMap({
              up: 'fragmentComputedVariablesDevicePicker',
              none: 'fragmentComputedVariablesDevicePicker',
              back: 'fragmentComputedVariablesDevicePicker',
            })
            .dataSource(this.dataSource),
        ]),
        Group([
          VGroup([
            Label({
              text: 'Fragment Computed Variables',
              width: 520,
              height: 30,
              fontKey: '~theme.fonts.text-bold-16',
              color: '#ffffff',
            }),
            ComboBox({
              id: 'fragmentComputedVariablesDevicePicker',
              width: 420,
              height: 52,
              selectedIndex: this.selectedDeviceIndex,
              items: this.getDeviceItems(),
              maxVisibleItems: DEVICE_IDS.length,
              styleKey: 'controls.ComboBox.default',
            }).onSelectionChange((event: ComboBoxEvent) => this.selectDevice(event.index))
              .nextFocusMap({ down: `fragmentComputedVariablesCollection${this.collectionVersion}` }),
            Label({
              text: `${metrics.width}x${metrics.height}\n${CELL_STYLE_KEY}\ncomputed: cell, screen, safeArea, focus, data`,
              width: 420,
              height: 92,
              fontKey: '~theme.fonts.text-regular-16',
              color: '#dce7ff',
              wrap: true,
            }),
          ]).translation([48, 48]).itemSpacing(12).width(440).height(260),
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
    (this.appConfig as AppConfig).set('cells', { fragmentComputedAdaptiveCard: this.createComputedCellStyle() }, true);
    (this.appConfig as AppConfig).resetCache();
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

  private createRows(deviceWidth: number, deviceHeight: number): ICollectionViewDataSourceRow<{ label: string }, ComputedCellItem>[] {
    const rows: ICollectionViewDataSourceRow<{ label: string }, ComputedCellItem>[] = [];
    for (let index = 0; index < ROW_COUNT; index++) {
      const rowType = ROW_TYPES[index % ROW_TYPES.length];
      const size = this.getCellSize(rowType, deviceWidth, deviceHeight);
      rows.push({
        id: `fragment-computed-row-${index}`,
        settingsKey: 'rows.regular',
        settingsOverrides: {
          rowType: 'HorizontalRow',
          cellSettingsKey: CELL_STYLE_KEY,
          cellSize: size,
          height: size[1],
          spacing: 24,
          contentOffset: [0, 0],
          screenPosition: this.getScreenPosition(rowType),
          headerSettings: {
            headerAppearance: 'none',
            height: 0,
            labelOffset: [0, 0],
            fontKey: '~theme.fonts.text-bold-16',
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

  private createItems(rowIndex: number, rowType: string, size: [number, number]): ComputedCellItem[] {
    const items: ComputedCellItem[] = [];
    for (let itemIndex = 0; itemIndex < 6; itemIndex++) {
      items.push(this.createItem(rowIndex, itemIndex, rowType, size));
    }
    return items;
  }

  private createItem(rowIndex: number, itemIndex: number, rowType: string, size: [number, number]): ComputedCellItem {
    const priority = ((rowIndex + itemIndex) % 5) + 1;
    return {
      id: `fragment-computed-item-${rowIndex}-${itemIndex}`,
      title: `${rowType} priority ${priority}`,
      description: 'Computed variables drive title lines, badge size, poster width, panel height, margins, and focus changes.',
      imageUrl: `${POSTER_URL}&row=${rowIndex}&item=${itemIndex}`,
      priority,
      rowType,
      sizeLabel: `${size[0]}x${size[1]}`,
    };
  }

  private getScreenPosition(rowType: string): [number, number] {
    if (rowType === 'feature') {
      return [0, 92];
    }
    return [0, 132];
  }

  private getCellSize(rowType: string, deviceWidth: number, deviceHeight: number): [number, number] {
    if (rowType === 'feature') {
      return [
        Math.max(460, Math.round(deviceWidth * 0.72)),
        Math.max(260, Math.round(deviceHeight * 0.34)),
      ];
    }
    if (rowType === 'fluid') {
      return [
        Math.max(360, Math.round(deviceWidth * 0.46)),
        Math.max(230, Math.round(deviceHeight * 0.28)),
      ];
    }
    return [
      Math.max(280, Math.round(deviceWidth * 0.32)),
      Math.max(210, Math.round(deviceHeight * 0.24)),
    ];
  }

  private createComputedCellStyle(): Record<string, unknown> {
    return {
      $supportsDataMap: true,
      views: {
        base: [
          { id: 'background', subType: 'Rectangle', color: '#23313f', width: 10, height: 10 },
          { id: 'poster', subType: 'Poster', uri: '${data.imageUrl}', loadDisplayMode: 'scaleToFill', width: 'computed.posterWidth', height: 10 },
          { id: 'titleLabel', subType: 'Label', text: '${data.title}', width: 10, height: 40, fontKey: '~theme.fonts.text-bold-16', color: '#ffffff', wrap: true, maxLines: 'computed.titleLines' },
          { id: 'descriptionLabel', subType: 'Label', text: '${data.description}', width: 10, height: 'computed.descriptionHeight', fontKey: '~theme.fonts.text-regular-16', color: '#cdd8e8', wrap: true, maxLines: 3 },
          { id: 'badge', subType: 'Rectangle', color: '#f5c84b', width: 'computed.badgeWidth', height: 26 },
          { id: 'badgeLabel', subType: 'Label', text: '${data.sizeLabel}', width: 'computed.badgeWidth', height: 26, fontKey: '~theme.fonts.text-regular-16', color: '#15191e' },
          { id: 'bottomPanel', subType: 'Rectangle', color: '#0b1118', opacity: 'computed.panelOpacity', width: 10, height: 'computed.panelHeight' },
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
        ],
        normal: {},
        focused: {
          titleLabel: { color: '#f5c84b', maxLines: 'computed.titleLines' },
          background: { color: '#29435a' },
          bottomPanel: { opacity: 'computed.panelOpacity' },
        },
      },
      _dataMap: {
        view: {},
        data: {},
        fn: {},
        computed: [
          { name: 'focusBoost', fn: ComputedFunctionName.Select, args: ['focus', 1, 0] },
          { name: 'titleLines', fn: ComputedFunctionName.Select, args: ['focus', 2, 1] },
          { name: 'innerWidth', fn: ComputedFunctionName.Subtract, args: ['cell.width', 48] },
          { name: 'posterRawWidth', fn: ComputedFunctionName.Multiply, args: ['computed.innerWidth', 0.38] },
          { name: 'posterWidth', fn: ComputedFunctionName.Clamp, args: ['computed.posterRawWidth', 128, 360] },
          { name: 'panelHeightBase', fn: ComputedFunctionName.Multiply, args: ['cell.height', 0.42] },
          { name: 'panelHeightFocused', fn: ComputedFunctionName.Add, args: ['computed.panelHeightBase', 22] },
          { name: 'panelHeight', fn: ComputedFunctionName.Select, args: ['focus', 'computed.panelHeightFocused', 'computed.panelHeightBase'] },
          { name: 'descriptionHeight', fn: ComputedFunctionName.Subtract, args: ['computed.panelHeight', 56] },
          { name: 'priorityWidth', fn: ComputedFunctionName.Multiply, args: ['data.priority', 18] },
          { name: 'badgeWidth', fn: ComputedFunctionName.Clamp, args: ['computed.priorityWidth', 54, 112] },
          { name: 'safeInset', fn: ComputedFunctionName.Max, args: ['safeArea.insets.left', 'safeArea.insets.right', 0] },
          { name: 'screenMargin', fn: ComputedFunctionName.Clamp, args: ['screen.width', 12, 28] },
          { name: 'gutterBase', fn: ComputedFunctionName.Add, args: ['computed.screenMargin', 'computed.safeInset'] },
          { name: 'gutter', fn: ComputedFunctionName.Select, args: ['focus', 34, 'computed.gutterBase'] },
          { name: 'panelOpacity', fn: ComputedFunctionName.Select, args: ['focus', 0.86, 0.64] },
        ],
        constraints: [
          { viewId: 'background', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'background', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
          { viewId: 'poster', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 'computed.gutter'] },
          { viewId: 'poster', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 'computed.gutter'] },
          { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.AspectRatio, args: [1.7777777778] },
          { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 'computed.gutter'] },
          { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'top', 0] },
          { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['poster', 'right', 'cell', 'right', 'computed.gutter', 'computed.gutter'] },
          { viewId: 'bottomPanel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'bottomPanel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', 0] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'left', 'left', 'computed.gutter'] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 18] },
          { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['bottomPanel', 'left', 'badge', 'left', 'computed.gutter', 18] },
          { viewId: 'badge', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'right', 'right', 'computed.gutter'] },
          { viewId: 'badge', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['descriptionLabel', 'top', 'top', 0] },
          { viewId: 'badgeLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['badge', 'left', 'left', 0] },
          { viewId: 'badgeLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['badge', 'top', 'top', 0] },
          { viewId: 'cellBorder', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
          { viewId: 'cellBorder', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
        ],
      },
    };
  }

  private selectDevice(index: number): void {
    this.selectedDeviceIndex = index;
    this.applySelectedDeviceToWebRuntime();
    this.rebuildCollection();
  }


  private getSelectedPreset(): DevicePreset {
    const id = DEVICE_IDS[this.selectedDeviceIndex] ?? DEVICE_IDS[0];
    return getDevicePreset(id)!;
  }

  private getDeviceItems(): IComboBoxItem[] {
    return DEVICE_IDS.map((id) => {
      const preset = getDevicePreset(id)!;
      return { label: preset.label, value: id };
    });
  }

  private applySelectedDeviceToWebRuntime(): void {
    const preset = this.getSelectedPreset();
    const runtimeApi = (globalThis as unknown as { __hosannaOrientation?: WebOrientationRuntimeApi }).__hosannaOrientation;
    runtimeApi?.applyDevice(preset.id);
  }

  private syncSelectionFromRuntime(): void {
    const selectedIndex = this.hosannaDevice.devicePreset === undefined ? -1 : DEVICE_IDS.indexOf(this.hosannaDevice.devicePreset);
    if (selectedIndex >= 0) {
      this.selectedDeviceIndex = selectedIndex;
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
