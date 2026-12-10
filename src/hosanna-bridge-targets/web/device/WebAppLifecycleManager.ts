import {
  AppLaunchInfo,
  AppLifecycleListener,
  AppLifecycleState,
  createServiceFailure,
  createServiceSuccess,
  IAppLifecycleManager,
  ServiceResult,
} from '@hs-src/hosanna-bridge-lib/system-services';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IWebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';

export class WebAppLifecycleManager implements IAppLifecycleManager {
  private emulationState?: IWebDeviceEmulationState;

  constructor(emulationState?: IWebDeviceEmulationState) {
    this.emulationState = emulationState;
  }

  getState(): ServiceResult<AppLifecycleState> {
    const state = this.resolveEmulationState();
    if (state) return createServiceSuccess(state.getSnapshot().runtime.lifecycle.state);
    return createServiceSuccess(readWebAppLifecycleState());
  }

  addStateListener(listener: AppLifecycleListener): ServiceResult<() => void> {
    const state = this.resolveEmulationState();
    if (state) {
      let previous = state.getSnapshot().runtime.lifecycle.state;
      listener(previous);
      return createServiceSuccess(state.addListener(({ snapshot }) => {
        const current = snapshot.runtime.lifecycle.state;
        if (current === previous) return;
        previous = current;
        listener(current);
      }));
    }
    if (typeof document === 'undefined' ||
      typeof document.addEventListener !== 'function' ||
      typeof document.removeEventListener !== 'function') {
      return createServiceFailure('unsupported', 'Document visibility events are not available on this web runtime.');
    }

    const handler = () => listener(readWebAppLifecycleState());
    listener(readWebAppLifecycleState());
    document.addEventListener('visibilitychange', handler);
    return createServiceSuccess(() => document.removeEventListener('visibilitychange', handler));
  }

  getLaunchInfo(): ServiceResult<AppLaunchInfo> {
    const globalRecord = globalThis as Record<string, unknown>;
    const url = typeof window !== 'undefined' && typeof window.location?.href === 'string'
      ? window.location.href
      : (typeof globalRecord.__HS_APP_LAUNCH_URL === 'string' ? globalRecord.__HS_APP_LAUNCH_URL : undefined);
    return createServiceSuccess({
      url,
      restoredState: globalRecord.__HS_APP_RESTORED_STATE,
    });
  }

  private resolveEmulationState(): IWebDeviceEmulationState | undefined {
    if (this.emulationState) return this.emulationState;
    this.emulationState = AppUtils.resolveOptional?.<IWebDeviceEmulationState>('webDeviceEmulationState');
    return this.emulationState;
  }
}

function readWebAppLifecycleState(): AppLifecycleState {
  if (typeof document === 'undefined') {
    return 'unknown';
  }
  if (document.visibilityState === 'visible') {
    return 'active';
  }
  if (document.visibilityState === 'hidden') {
    return 'background';
  }
  return 'inactive';
}
