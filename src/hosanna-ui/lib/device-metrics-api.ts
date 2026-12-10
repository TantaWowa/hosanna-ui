import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import type { HosannaDisplayEnvironment } from '@hs-src/hosanna-bridge-core/display-api';
import {
  HosannaOrientationChangeEvent,
  HosannaOrientationChangeSource,
  HosannaOrientationState,
} from './orientation/orientation-api';

export const HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION = 'HosannaDeviceMetricsDidChange';

export type HosannaDeviceMetricsChangeReason =
  'orientation'
  | 'resolution'
  | 'viewport'
  | 'screen-size'
  | 'safe-area'
  | 'dpi'
  | 'device-preset'
  | 'expression'
  | 'layout'
  | 'display-setup'
  | 'hinge'
  | 'unknown';

export interface HosannaDeviceMetricsState extends HosannaOrientationState {
  displayEnvironment?: HosannaDisplayEnvironment;
  orientation: DeviceLayoutOrientation;
  designWidth: number;
  designHeight: number;
  revision?: number;
  mode?: 'tv' | 'web' | 'phone' | 'tablet';
  dpi?: number;
  device?: string;
  expression?: Expression;
  isTv?: boolean;
  isWeb?: boolean;
  isCompact?: boolean;
  isPortrait?: boolean;
  isLandscape?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  hostScreenWidth?: number;
  hostScreenHeight?: number;
  screenWidth?: number;
  screenHeight?: number;
  devicePixelRatio?: number;
  safeAreaTop?: number;
  safeAreaRight?: number;
  safeAreaBottom?: number;
  safeAreaLeft?: number;
  horizontalPadding?: number;
  verticalPadding?: number;
  topPadding?: number;
  bottomPadding?: number;
  contentX?: number;
  contentY?: number;
  contentWidth?: number;
  contentHeight?: number;
  contentBottomInset?: number;
}

export interface HosannaDeviceMetricsChangeEvent {
  previous: HosannaDeviceMetricsState;
  current: HosannaDeviceMetricsState;
  reasons: HosannaDeviceMetricsChangeReason[];
  source: HosannaOrientationChangeSource | 'system';
  orientationEvent?: HosannaOrientationChangeEvent;
}
