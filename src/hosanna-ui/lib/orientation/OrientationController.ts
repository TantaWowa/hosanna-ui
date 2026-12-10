import {
  DeviceLayoutOrientation,
  HOSANNA_DEFAULT_DESIGN_HEIGHT,
  HOSANNA_DEFAULT_DESIGN_WIDTH,
  parseDeviceLayoutOrientation,
} from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import {
  HosannaOrientationChangeEvent,
  HosannaOrientationChangeOptions,
  HosannaOrientationState,
  IOrientationAppHost,
  IOrientationController,
  IOrientationPlatformAdapter,
} from './orientation-api';

export class UnsupportedOrientationPlatformAdapter implements IOrientationPlatformAdapter {
  supportsOrientationChange(_target: DeviceLayoutOrientation): boolean {
    return false;
  }

  getCurrentState(): HosannaOrientationState {
    return readGlobalOrientationState();
  }

  applyOrientationChange(_event: HosannaOrientationChangeEvent): HsPromise<boolean> {
    return new HsPromise<boolean>((resolve) => resolve(false));
  }

  unlockOrientation(): HsPromise<void> {
    return new HsPromise<void>((resolve) => resolve());
  }
}

export class OrientationController implements IOrientationController {
  @inject({ eager: true }) private orientationPlatformAdapter!: IOrientationPlatformAdapter;

  private app?: IOrientationAppHost;
  private isStarted = false;

  start(app: IOrientationAppHost): void {
    this.app = app;
    if (this.isStarted) {
      return;
    }
    this.isStarted = true;
    this.orientationPlatformAdapter.start?.(this);
  }

  supportsOrientationChange(target: DeviceLayoutOrientation | string): boolean {
    const normalized = normalizeOrientation(target);
    return normalized !== undefined && this.orientationPlatformAdapter.supportsOrientationChange(normalized);
  }

  getCurrentState(): HosannaOrientationState {
    return this.orientationPlatformAdapter.getCurrentState();
  }

  requestOrientationChange(
    target: DeviceLayoutOrientation | string,
    options: HosannaOrientationChangeOptions = {}
  ): HsPromise<boolean> {
    return new HsPromise<boolean>((resolve, reject) => {
      const normalized = normalizeOrientation(target);
      console.info('[OrientationDebug] requestOrientationChange:start', {
        target,
        normalized,
        source: options.source ?? 'app-request',
        hasApp: !!this.app,
      });
      if (!normalized || !this.app) {
        console.info('[OrientationDebug] requestOrientationChange:reject', {
          reason: !normalized ? 'invalid-target' : 'missing-app',
        });
        resolve(false);
        return;
      }
      if (!this.orientationPlatformAdapter.supportsOrientationChange(normalized)) {
        console.info('[OrientationDebug] requestOrientationChange:reject', {
          reason: 'unsupported',
          normalized,
        });
        resolve(false);
        return;
      }

      const previous = this.orientationPlatformAdapter.getCurrentState();
      const current = this.orientationPlatformAdapter.prepareOrientationChange?.(normalized)
        ?? { ...previous, orientation: normalized };
      const event: HosannaOrientationChangeEvent = {
        previous,
        current,
        source: options.source ?? 'app-request',
        target: normalized,
        isEmulated: options.source === 'web-emulation',
      };
      console.info('[OrientationDebug] requestOrientationChange:prepared', event);

      if (!this.app.canChangeOrientation(event)) {
        console.info('[OrientationDebug] requestOrientationChange:reject', {
          reason: 'app-veto',
          event,
        });
        resolve(false);
        return;
      }

      this.app.handleOrientationWillChange(event);
      this.orientationPlatformAdapter.applyOrientationChange(event)
        .then((changed) => {
          console.info('[OrientationDebug] requestOrientationChange:applied', {
            changed,
            current: event.current,
          });
          if (changed) {
            this.app?.handleOrientationDidChange(event);
          }
          resolve(changed);
        })
        .catch(reject);
    });
  }

  unlockOrientation(): HsPromise<void> {
    return this.orientationPlatformAdapter.unlockOrientation();
  }
}

export function normalizeOrientation(raw: DeviceLayoutOrientation | string | undefined): DeviceLayoutOrientation | undefined {
  return parseDeviceLayoutOrientation(raw);
}

export function readGlobalOrientationState(): HosannaOrientationState {
  const aa = safeGlobalAa();
  const orientation = parseDeviceLayoutOrientation(aa.__hs_device_orientation as string)
    ?? DeviceLayoutOrientation.Landscape;
  return {
    orientation,
    designWidth: readPositiveNumber(aa.__hs_design_width, HOSANNA_DEFAULT_DESIGN_WIDTH),
    designHeight: readPositiveNumber(aa.__hs_design_height, HOSANNA_DEFAULT_DESIGN_HEIGHT),
    dpi: readPositiveOptionalNumber(aa.__hs_device_dpi),
    device: typeof aa.__hs_device_preset === 'string' ? aa.__hs_device_preset : undefined,
    expression: typeof aa.__hs_expression === 'string' ? aa.__hs_expression as HosannaOrientationState['expression'] : undefined,
  };
}

function safeGlobalAa(): Record<string, unknown> {
  try {
    return GetGlobalAA() as Record<string, unknown>;
  } catch {
    return {};
  }
}

function readPositiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function readPositiveOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function createDefaultOrientationPlatformAdapter(): IOrientationPlatformAdapter {
  try {
    return AppUtils.resolve<IOrientationPlatformAdapter>('orientationPlatformAdapter', false)
      ?? new UnsupportedOrientationPlatformAdapter();
  } catch {
    return new UnsupportedOrientationPlatformAdapter();
  }
}
