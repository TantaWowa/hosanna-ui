import {
  DeviceLayoutOrientation,
  Expression,
  HosannaDeviceLayoutMode,
  IHosannaDevice,
  IHosannaDeviceLayoutInfo,
  IHosannaScreenInfo,
} from '@hs-src/hosanna-bridge-core/api';
import { copyDisplayEnvironment, equalDisplayEnvironments, type HosannaDisplayEnvironment } from '@hs-src/hosanna-bridge-core/display-api';

export function createDefaultHosannaScreenInfo(): IHosannaScreenInfo {
  return {
    viewportWidth: 1920,
    viewportHeight: 1080,
    screenWidth: 1920,
    screenHeight: 1080,
    devicePixelRatio: 1,
    safeAreaInsets: {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    interactionInsets: {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  };
}

export class HosannaDeviceLayoutInfo implements IHosannaDeviceLayoutInfo {
  revision = 0;
  displayEnvironment?: HosannaDisplayEnvironment;
  mode: HosannaDeviceLayoutMode = 'tv';
  expression = Expression.TV;
  orientation = DeviceLayoutOrientation.Landscape;
  devicePreset?: string;
  isTv = true;
  isWeb = false;
  isCompact = false;
  isPortrait = false;
  isLandscape = true;
  designWidth = 1920;
  designHeight = 1080;
  viewportWidth = 1920;
  viewportHeight = 1080;
  hostScreenWidth = 1920;
  hostScreenHeight = 1080;
  devicePixelRatio = 1;
  dpi = 1920;
  safeAreaInsets: IHosannaScreenInfo['safeAreaInsets'];
  safeAreaTop = 0;
  safeAreaRight = 0;
  safeAreaBottom = 0;
  safeAreaLeft = 0;
  horizontalPadding = 0;
  verticalPadding = 0;
  topPadding = 0;
  bottomPadding = 0;
  contentX = 0;
  contentY = 0;
  contentWidth = 1920;
  contentHeight = 1080;
  contentBottomInset = 0;

  constructor(screenInfo: IHosannaScreenInfo = createDefaultHosannaScreenInfo()) {
    this.displayEnvironment = copyDisplayEnvironment(screenInfo.displayEnvironment);
    this.safeAreaInsets = screenInfo.safeAreaInsets;
    this.viewportWidth = screenInfo.viewportWidth;
    this.viewportHeight = screenInfo.viewportHeight;
    this.hostScreenWidth = screenInfo.screenWidth;
    this.hostScreenHeight = screenInfo.screenHeight;
    this.devicePixelRatio = screenInfo.devicePixelRatio;
    this.safeAreaTop = screenInfo.safeAreaInsets.top;
    this.safeAreaRight = screenInfo.safeAreaInsets.right;
    this.safeAreaBottom = screenInfo.safeAreaInsets.bottom;
    this.safeAreaLeft = screenInfo.safeAreaInsets.left;
    this.topPadding = screenInfo.safeAreaInsets.top;
    this.bottomPadding = screenInfo.safeAreaInsets.bottom;
    this.contentX = screenInfo.safeAreaInsets.left;
    this.contentY = screenInfo.safeAreaInsets.top;
    this.contentWidth = 1920 - screenInfo.safeAreaInsets.left - screenInfo.safeAreaInsets.right;
    this.contentHeight = 1080 - screenInfo.safeAreaInsets.top - screenInfo.safeAreaInsets.bottom;
    this.contentBottomInset = screenInfo.safeAreaInsets.bottom;
  }
}

export function createDefaultHosannaDeviceLayoutInfo(
  screenInfo: IHosannaScreenInfo = createDefaultHosannaScreenInfo()
): IHosannaDeviceLayoutInfo {
  return new HosannaDeviceLayoutInfo(screenInfo);
}

export function copyHosannaScreenInfo(target: IHosannaScreenInfo, source: IHosannaScreenInfo | undefined): boolean {
  if (!source) {
    return false;
  }

  const viewportWidth = positiveOrZero(source.viewportWidth);
  const viewportHeight = positiveOrZero(source.viewportHeight);
  const screenWidth = positiveOrZero(source.screenWidth);
  const screenHeight = positiveOrZero(source.screenHeight);
  const devicePixelRatio = positiveOrDefault(source.devicePixelRatio, 1);
  const safeAreaInsets = source.safeAreaInsets ?? target.safeAreaInsets;
  const safeAreaTop = nonNegativeOrZero(safeAreaInsets.top);
  const safeAreaRight = nonNegativeOrZero(safeAreaInsets.right);
  const safeAreaBottom = nonNegativeOrZero(safeAreaInsets.bottom);
  const safeAreaLeft = nonNegativeOrZero(safeAreaInsets.left);
  const interactionInsets = source.interactionInsets ?? safeAreaInsets;
  const interactionTop = nonNegativeOrZero(interactionInsets.top);
  const interactionRight = nonNegativeOrZero(interactionInsets.right);
  const interactionBottom = nonNegativeOrZero(interactionInsets.bottom);
  const interactionLeft = nonNegativeOrZero(interactionInsets.left);

  // Keep these comparisons as individual statements. A single long logical
  // chain exceeds Roku's internal expression limit after BrightScript lowering.
  let changed = false;
  if (!equalDisplayEnvironments(target.displayEnvironment, source.displayEnvironment)) {
    target.displayEnvironment = copyDisplayEnvironment(source.displayEnvironment);
    changed = true;
  }
  if (target.viewportWidth !== viewportWidth) changed = true;
  if (target.viewportHeight !== viewportHeight) changed = true;
  if (target.screenWidth !== screenWidth) changed = true;
  if (target.screenHeight !== screenHeight) changed = true;
  if (target.devicePixelRatio !== devicePixelRatio) changed = true;
  if (target.safeAreaInsets.top !== safeAreaTop) changed = true;
  if (target.safeAreaInsets.right !== safeAreaRight) changed = true;
  if (target.safeAreaInsets.bottom !== safeAreaBottom) changed = true;
  if (target.safeAreaInsets.left !== safeAreaLeft) changed = true;
  const targetInteractionInsets = target.interactionInsets;
  if (!targetInteractionInsets) {
    changed = true;
  } else {
    if (targetInteractionInsets.top !== interactionTop) changed = true;
    if (targetInteractionInsets.right !== interactionRight) changed = true;
    if (targetInteractionInsets.bottom !== interactionBottom) changed = true;
    if (targetInteractionInsets.left !== interactionLeft) changed = true;
  }

  target.viewportWidth = viewportWidth;
  target.viewportHeight = viewportHeight;
  target.screenWidth = screenWidth;
  target.screenHeight = screenHeight;
  target.devicePixelRatio = devicePixelRatio;
  target.safeAreaInsets.top = safeAreaTop;
  target.safeAreaInsets.right = safeAreaRight;
  target.safeAreaInsets.bottom = safeAreaBottom;
  target.safeAreaInsets.left = safeAreaLeft;
  target.interactionInsets = targetInteractionInsets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  target.interactionInsets.top = interactionTop;
  target.interactionInsets.right = interactionRight;
  target.interactionInsets.bottom = interactionBottom;
  target.interactionInsets.left = interactionLeft;

  return changed;
}

export function syncHosannaDeviceScreenInfo(device: IHosannaDevice): boolean {
  return copyHosannaScreenInfo(device.screenInfo, device.getScreenInfo?.());
}

export function syncHosannaDeviceLayoutInfo(device: IHosannaDevice): boolean {
  const target = device.layoutInfo;
  const screenInfo = device.screenInfo;
  const safeAreaInsets = screenInfo.safeAreaInsets;
  const expression = Expression.TV;
  const orientation = device.deviceLayoutOrientation ?? DeviceLayoutOrientation.Landscape;
  const mode: HosannaDeviceLayoutMode = 'tv';
  const isTv = mode === 'tv';
  const isWeb = false;
  const isPortrait = orientation === DeviceLayoutOrientation.Portrait;
  const padding = { horizontal: 0, vertical: 0 };
  const designWidth = positiveOrDefault(device.resolutionInfo?.width, 1920);
  const designHeight = positiveOrDefault(device.resolutionInfo?.height, 1080);
  const topPadding = safeAreaInsets.top + padding.vertical;
  const bottomPadding = safeAreaInsets.bottom + padding.vertical;
  const contentX = safeAreaInsets.left + padding.horizontal;
  const contentY = topPadding;
  const contentWidth = Math.max(1, designWidth - contentX - safeAreaInsets.right - padding.horizontal);
  const contentHeight = Math.max(1, designHeight - contentY - bottomPadding);
  const dpi = positiveOrDefault(device.deviceDpi, designWidth);
  const isCompact = false;
  const isLandscape = !isPortrait;

  let changed = false;
  if (!equalDisplayEnvironments(target.displayEnvironment, screenInfo.displayEnvironment)) {
    target.displayEnvironment = copyDisplayEnvironment(screenInfo.displayEnvironment);
    changed = true;
  }
  if (target.mode !== mode) changed = true;
  if (target.expression !== expression) changed = true;
  if (target.orientation !== orientation) changed = true;
  if (target.devicePreset !== device.devicePreset) changed = true;
  if (target.isTv !== isTv) changed = true;
  if (target.isWeb !== isWeb) changed = true;
  if (target.isCompact !== isCompact) changed = true;
  if (target.isPortrait !== isPortrait) changed = true;
  if (target.isLandscape !== isLandscape) changed = true;
  if (target.designWidth !== designWidth) changed = true;
  if (target.designHeight !== designHeight) changed = true;
  if (target.viewportWidth !== screenInfo.viewportWidth) changed = true;
  if (target.viewportHeight !== screenInfo.viewportHeight) changed = true;
  if (target.hostScreenWidth !== screenInfo.screenWidth) changed = true;
  if (target.hostScreenHeight !== screenInfo.screenHeight) changed = true;
  if (target.devicePixelRatio !== screenInfo.devicePixelRatio) changed = true;
  if (target.dpi !== dpi) changed = true;
  if (target.safeAreaTop !== safeAreaInsets.top) changed = true;
  if (target.safeAreaRight !== safeAreaInsets.right) changed = true;
  if (target.safeAreaBottom !== safeAreaInsets.bottom) changed = true;
  if (target.safeAreaLeft !== safeAreaInsets.left) changed = true;
  if (target.horizontalPadding !== padding.horizontal) changed = true;
  if (target.verticalPadding !== padding.vertical) changed = true;
  if (target.topPadding !== topPadding) changed = true;
  if (target.bottomPadding !== bottomPadding) changed = true;
  if (target.contentX !== contentX) changed = true;
  if (target.contentY !== contentY) changed = true;
  if (target.contentWidth !== contentWidth) changed = true;
  if (target.contentHeight !== contentHeight) changed = true;
  if (target.contentBottomInset !== bottomPadding) changed = true;

  if (changed) {
    target.revision += 1;
  }

  target.mode = mode;
  target.expression = expression;
  target.orientation = orientation;
  target.devicePreset = device.devicePreset;
  target.isTv = isTv;
  target.isWeb = isWeb;
  target.isCompact = isCompact;
  target.isPortrait = isPortrait;
  target.isLandscape = isLandscape;
  target.designWidth = designWidth;
  target.designHeight = designHeight;
  target.viewportWidth = screenInfo.viewportWidth;
  target.viewportHeight = screenInfo.viewportHeight;
  target.hostScreenWidth = screenInfo.screenWidth;
  target.hostScreenHeight = screenInfo.screenHeight;
  target.devicePixelRatio = screenInfo.devicePixelRatio;
  target.dpi = dpi;
  target.safeAreaInsets.top = safeAreaInsets.top;
  target.safeAreaInsets.right = safeAreaInsets.right;
  target.safeAreaInsets.bottom = safeAreaInsets.bottom;
  target.safeAreaInsets.left = safeAreaInsets.left;
  target.safeAreaTop = safeAreaInsets.top;
  target.safeAreaRight = safeAreaInsets.right;
  target.safeAreaBottom = safeAreaInsets.bottom;
  target.safeAreaLeft = safeAreaInsets.left;
  target.horizontalPadding = padding.horizontal;
  target.verticalPadding = padding.vertical;
  target.topPadding = topPadding;
  target.bottomPadding = bottomPadding;
  target.contentX = contentX;
  target.contentY = contentY;
  target.contentWidth = contentWidth;
  target.contentHeight = contentHeight;
  target.contentBottomInset = bottomPadding;

  return changed;
}

function positiveOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function positiveOrDefault(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function nonNegativeOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
