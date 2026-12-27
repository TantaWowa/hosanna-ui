/* eslint-disable @typescript-eslint/no-unused-vars */
// hs:no-module
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IHosannaScene, ILaunchArgs, ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import type { IHosannaCurrentDesignResolution } from '@hs-src/hosanna-ui/lib/HosannaDeviceUpdateManager';
import { PerformanceApp } from './PerformanceApp';

interface PerformanceScene {
  top: IHosannaScene;
  app: PerformanceApp;
}

function hosanna_app_init(this: PerformanceScene, launchArgs: ILaunchArgs) {
  hs_native_roku('hs_core_init()');
  HsDate.sharedDate = new HsDate();
  this.app = new PerformanceApp(this.top, launchArgs);
  this.top.observeField('currentDesignResolution', hs_onCurrentDesignResolutionChanged);
}

function hs_app_tick(this: { app: { tick(delta: number): void } }, _event: unknown = undefined) {
  this.app.tick(16);
}

function hs_onSystemEvent(this: PerformanceScene, event: ISystemEvent) {
  return this.app.onSystemEvent(event);
}

function hs_onCurrentDesignResolutionChanged(this: PerformanceScene, event: IROSGNodeEvent<IHosannaCurrentDesignResolution>) {
  return this.app.onCurrentDesignResolutionChanged(event.getData());
}

hs_native_roku(`
  function onKeyEvent(key as string, pressed as boolean) as boolean
    inputManager = GetGlobalAA().HS_RokuGlobalInputManager
    if inputManager <> invalid
      return inputManager.onKeyEvent(key, pressed)
    end if
    return true
  end function
`);
