import {
  DeviceLayoutOrientation,
  IHosannaDevice,
  parseDeviceLayoutOrientation,
} from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { state } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  DEVICE_PRESETS,
  DevicePreset,
  getDevicePreset,
  getPresetMetrics,
} from '@hs-src/hosanna-ui/lib/device-presets';
import { HosannaOrientationChangeEvent } from '@hs-src/hosanna-ui/lib/orientation/orientation-api';
import { HosannaDeviceMetricsChangeEvent } from '@hs-src/hosanna-ui/lib/device-metrics-api';

export interface DeviceViewportRigState extends ViewState {
  selectedDeviceIndex?: number;
  orientation?: DeviceLayoutOrientation;
}

export interface DeviceViewportMetrics {
  width: number;
  height: number;
  dpi: number;
  devicePixelRatio: number;
  expression: string;
  formFactor: string;
  touch: boolean;
  adapters: string;
  orientation?: DeviceLayoutOrientation;
  source: string;
}

export const DEVICE_VIEWPORT_PRESET_IDS = Object.keys(DEVICE_PRESETS);

type WebOrientationRuntimeApi = {
  applyDevice: (device: string, orientation?: DeviceLayoutOrientation | string) => void;
};

export abstract class DeviceViewportRigBaseView<T extends DeviceViewportRigState> extends BaseExampleScreenView<T> {
  @inject() hosannaDevice!: IHosannaDevice;

  @state selectedDeviceIndex = 1;
  @state orientation = DeviceLayoutOrientation.Landscape;

  protected abstract readonly modeLabel: string;

  override onMount(mountTarget: IHosannaView<ViewState>, childIndex?: number): void {
    this.syncSelectionFromRuntime();
    super.onMount(mountTarget, childIndex);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const preset = this.getSelectedPreset();
    const metrics = this.getMetrics(preset);
    const reportedOrientation = metrics.orientation ?? this.orientation;
    const inset = Math.min(24, Math.max(12, Math.round(metrics.width * 0.04)));
    const contentWidth = Math.max(120, metrics.width - inset * 2);
    const isCompactHeight = metrics.height < 520;
    const buttonHeight = isCompactHeight ? 44 : 56;
    const controlHeight = isCompactHeight ? 44 : 58;
    const buttonWidth = Math.min(280, Math.max(120, contentWidth));
    const controlWidth = Math.min(360, Math.max(120, contentWidth));
    const buttonX = Math.max(inset, Math.round((metrics.width - buttonWidth) / 2));
    const controlX = Math.max(inset, Math.round((metrics.width - controlWidth) / 2));
    const topButtonY = inset;
    const titleY = topButtonY + buttonHeight + 8;
    const comboY = titleY + (isCompactHeight ? 34 : 48);
    const infoY = comboY + controlHeight + 8;
    const bottomButtonY = Math.max(inset, metrics.height - buttonHeight - inset);
    const bottomLabelY = Math.max(infoY + 46, bottomButtonY - 34);
    const devicePickerMaxVisibleItems = this.getDevicePickerMaxVisibleItems(metrics, comboY, controlHeight);

    return [
      Group([
        Rectangle({
          color: '#18222c',
          width: metrics.width,
          height: metrics.height,
        }),
        Rectangle({
          color: '#4aa3ff',
          width: metrics.width,
          height: 4,
        }),
        Rectangle({
          color: '#4aa3ff',
          width: metrics.width,
          height: 4,
          translation: [0, metrics.height - 4],
        }),
        Rectangle({
          color: '#4aa3ff',
          width: 4,
          height: metrics.height,
        }),
        Rectangle({
          color: '#4aa3ff',
          width: 4,
          height: metrics.height,
          translation: [metrics.width - 4, 0],
        }),
        Button({ text: 'TOP' })
          .width(buttonWidth)
          .height(buttonHeight)
          .translation([buttonX, topButtonY])
          .isInitialFocus(),
        Label({
          text: `${this.modeLabel}: ${preset.label} ${reportedOrientation} ${metrics.width}x${metrics.height}`,
          width: contentWidth,
          height: 42,
          fontStyleKey: 'theme.fonts.text-bold-24',
          color: '#ffffff',
          translation: [inset, titleY],
        }),
        ComboBox({
          id: `${this.modeLabel}DevicePicker`,
          width: controlWidth,
          height: controlHeight,
          selectedIndex: this.selectedDeviceIndex,
          items: this.getDeviceItems(),
          placeholder: 'Device',
          isDropdownOpen: false,
          maxVisibleItems: devicePickerMaxVisibleItems,
          styleKey: 'controls.ComboBox.default',
          translation: [controlX, comboY],
        }).onSelectionChange((event: ComboBoxEvent) => this.selectDevice(event.index)),
        Label({
          text: this.getInfoText(preset, metrics),
          width: contentWidth,
          height: 76,
          wrap: true,
          maxLines: 3,
          fontStyleKey: 'theme.fonts.text-regular-20',
          color: '#cccccc',
          translation: [inset, infoY],
        }),
        Label({
          text: `bottom y=${bottomButtonY}, height=${metrics.height}`,
          width: contentWidth,
          height: 34,
          color: '#ffffff',
          fontStyleKey: 'theme.fonts.text-regular-20',
          translation: [inset, bottomLabelY],
        }),
        Button({ text: 'BOTTOM' })
          .width(buttonWidth)
          .height(buttonHeight)
          .translation([buttonX, bottomButtonY]),
      ]).width(metrics.width).height(metrics.height),
    ];
  }

  protected getExplicitMetrics(preset: DevicePreset): DeviceViewportMetrics {
    const presetMetrics = getPresetMetrics(preset, this.orientation);
    return {
      width: presetMetrics.width,
      height: presetMetrics.height,
      dpi: presetMetrics.dpi,
      devicePixelRatio: preset.devicePixelRatio,
      expression: preset.expression,
      formFactor: preset.formFactor,
      touch: preset.touch,
      adapters: preset.adapters,
      orientation: this.orientation,
      source: 'preset',
    };
  }

  protected getMeasuredMetrics(preset: DevicePreset): DeviceViewportMetrics {
    const resolutionInfo = this.hosannaDevice.resolutionInfo;
    const width = resolutionInfo.width;
    const height = resolutionInfo.height;
    const dpi = this.hosannaDevice.deviceDpi;
    const devicePixelRatio = width > 0 ? dpi / width : preset.devicePixelRatio;
    const orientation = parseDeviceLayoutOrientation(this.hosannaDevice.deviceLayoutOrientation)
      ?? this.orientation;
    return {
      width,
      height,
      dpi,
      devicePixelRatio,
      expression: this.hosannaDevice.expression,
      formFactor: preset.formFactor,
      touch: preset.touch,
      adapters: preset.adapters,
      orientation,
      source: 'hosannaDevice',
    };
  }

  protected abstract getMetrics(preset: DevicePreset): DeviceViewportMetrics;

  override onDidChangeOrientation(event: HosannaOrientationChangeEvent): void {
    console.info('[OrientationDebug] DeviceViewportRig.onDidChangeOrientation', {
      mode: this.modeLabel,
      previous: event.previous,
      current: event.current,
      beforeOrientation: this.orientation,
    });
    this.orientation = event.current.orientation;
    this.invalidateRig();
  }

  protected override handleDeviceMetricsDidChange(event: HosannaDeviceMetricsChangeEvent): void {
    console.info('[OrientationDebug] DeviceViewportRig.handleDeviceMetricsDidChange', {
      mode: this.modeLabel,
      reasons: event.reasons,
      previous: event.previous,
      current: event.current,
    });
    this.syncSelectionFromRuntime();
    this.invalidateRig();
  }

  private selectDevice(index: number): void {
    const previous = this.getSelectedPreset();
    this.selectedDeviceIndex = index;
    const selectedPreset = this.getSelectedPreset();
    console.info('[OrientationDebug] DeviceViewportRig.selectDevice', {
      mode: this.modeLabel,
      previous: previous.id,
      next: selectedPreset.id,
      orientation: this.orientation,
    });
    this.applySelectedDeviceToWebRuntime();
    this.invalidateRig();
  }

  private getSelectedPreset(): DevicePreset {
    const id = DEVICE_VIEWPORT_PRESET_IDS[this.selectedDeviceIndex] ?? DEVICE_VIEWPORT_PRESET_IDS[0];
    return getDevicePreset(id)!;
  }

  private getDeviceItems(): IComboBoxItem[] {
    return DEVICE_VIEWPORT_PRESET_IDS.map((id) => {
      const preset = getDevicePreset(id)!;
      return {
        label: preset.label,
        value: id,
      };
    });
  }

  private getDevicePickerMaxVisibleItems(
    metrics: DeviceViewportMetrics,
    comboY: number,
    controlHeight: number,
  ): number {
    const dropdownTop = comboY + controlHeight + 9;
    const availableHeight = Math.max(controlHeight, metrics.height - dropdownTop - 8);
    return Math.max(1, Math.min(DEVICE_VIEWPORT_PRESET_IDS.length, Math.floor(availableHeight / controlHeight)));
  }

  private getInfoText(preset: DevicePreset, metrics: DeviceViewportMetrics): string {
    const screenInfo = this.hosannaDevice?.getScreenInfo?.();
    const screenText = screenInfo
      ? ` viewport=${screenInfo.viewportWidth}x${screenInfo.viewportHeight} screen=${screenInfo.screenWidth}x${screenInfo.screenHeight}`
      : '';
    const physicalHeight = Math.round(metrics.height * metrics.devicePixelRatio);
    return `source=${metrics.source} logical=${metrics.width}x${metrics.height} physical=${metrics.dpi}x${physicalHeight} dpr=${metrics.devicePixelRatio} preset=${preset.id} expression=${metrics.expression} formFactor=${metrics.formFactor} touch=${metrics.touch} adapters=${metrics.adapters}${screenText}`;
  }

  private applySelectedDeviceToWebRuntime(): void {
    const preset = this.getSelectedPreset();
    const runtimeApi = (globalThis as unknown as { __hosannaOrientation?: WebOrientationRuntimeApi }).__hosannaOrientation;
    console.info('[OrientationDebug] DeviceViewportRig.applySelectedDeviceToWebRuntime', {
      mode: this.modeLabel,
      device: preset.id,
      orientation: this.orientation,
      hasRuntimeApi: !!runtimeApi,
    });
    if (runtimeApi) {
      runtimeApi.applyDevice(preset.id, this.orientation);
      return;
    }
    const app = AppUtils.resolve<BaseApp>('app', false);
    console.warn('[OrientationDebug] DeviceViewportRig.applySelectedDeviceToWebRuntime:missingRuntimeApi', {
      mode: this.modeLabel,
      device: preset.id,
      orientation: this.orientation,
      hasApp: !!app,
    });
    app?.requestOrientationChange(this.orientation, { source: 'web-emulation' })
      .then((changed) => {
        console.info('[OrientationDebug] DeviceViewportRig.applySelectedDeviceToWebRuntime:requestResult', {
          mode: this.modeLabel,
          device: preset.id,
          orientation: this.orientation,
          changed,
        });
      });
  }

  private invalidateRig(): void {
    console.info('[OrientationDebug] DeviceViewportRig.invalidateRig', {
      mode: this.modeLabel,
      hid: this._hid,
      device: this.getSelectedPreset().id,
      orientation: this.orientation,
    });
    this.viewManager.forceInvalidateViewState(this);
    this.viewManager.invalidateViewLayout(this);
  }

  private syncSelectionFromRuntime(): void {
    const resolutionInfo = this.hosannaDevice.resolutionInfo;
    const currentOrientation = parseDeviceLayoutOrientation(this.hosannaDevice.deviceLayoutOrientation)
      ?? this.orientation;
    const currentDevice = this.hosannaDevice.devicePreset ?? this.findPresetIdForDimensions(
      resolutionInfo.width,
      resolutionInfo.height,
      currentOrientation
    );
    const selectedIndex = currentDevice === undefined ? -1 : DEVICE_VIEWPORT_PRESET_IDS.indexOf(currentDevice);
    if (selectedIndex >= 0) {
      this.selectedDeviceIndex = selectedIndex;
    }
    this.orientation = currentOrientation;
    console.info('[OrientationDebug] DeviceViewportRig.syncSelectionFromRuntime', {
      mode: this.modeLabel,
      currentDevice,
      selectedIndex,
      currentOrientation,
      resolutionInfo,
      devicePreset: this.hosannaDevice.devicePreset,
    });
  }

  private findPresetIdForDimensions(
    width: number | undefined,
    height: number | undefined,
    orientation: DeviceLayoutOrientation
  ): string | undefined {
    if (width === undefined || height === undefined) {
      return undefined;
    }
    for (const id of DEVICE_VIEWPORT_PRESET_IDS) {
      const preset = getDevicePreset(id);
      if (!preset) {
        continue;
      }
      const metrics = getPresetMetrics(preset, orientation);
      if (metrics.width === width && metrics.height === height) {
        return id;
      }
    }
    return undefined;
  }
}
