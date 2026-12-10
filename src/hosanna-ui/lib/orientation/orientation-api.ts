import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export const HOSANNA_ORIENTATION_WILL_CHANGE_NOTIFICATION = 'HosannaOrientationWillChange';
export const HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION = 'HosannaOrientationDidChange';

export type HosannaOrientationChangeSource = 'web-emulation' | 'app-request' | 'system';

export interface HosannaOrientationState {
  orientation: DeviceLayoutOrientation;
  designWidth: number;
  designHeight: number;
  dpi?: number;
  device?: string;
  expression?: Expression;
}

export interface HosannaOrientationChangeEvent {
  previous: HosannaOrientationState;
  current: HosannaOrientationState;
  source: HosannaOrientationChangeSource;
  target: DeviceLayoutOrientation;
  isEmulated: boolean;
}

export interface HosannaOrientationChangeOptions {
  source?: HosannaOrientationChangeSource;
  isNativeEvent?: boolean;
}

export interface IOrientationPlatformAdapter {
  start?(controller: IOrientationController): void;
  supportsOrientationChange(target: DeviceLayoutOrientation): boolean;
  getCurrentState(): HosannaOrientationState;
  prepareOrientationChange?(target: DeviceLayoutOrientation): HosannaOrientationState;
  applyOrientationChange(event: HosannaOrientationChangeEvent): HsPromise<boolean>;
  unlockOrientation(): HsPromise<void>;
}

export interface IOrientationController {
  start(app: IOrientationAppHost): void;
  supportsOrientationChange(target: DeviceLayoutOrientation | string): boolean;
  requestOrientationChange(
    target: DeviceLayoutOrientation | string,
    options?: HosannaOrientationChangeOptions
  ): HsPromise<boolean>;
  unlockOrientation(): HsPromise<void>;
  getCurrentState(): HosannaOrientationState;
}

export interface IOrientationAppHost {
  canChangeOrientation(event: HosannaOrientationChangeEvent): boolean;
  handleOrientationWillChange(event: HosannaOrientationChangeEvent): void;
  handleOrientationDidChange(event: HosannaOrientationChangeEvent): void;
}
