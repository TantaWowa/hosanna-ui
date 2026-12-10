/* eslint-disable @typescript-eslint/no-unused-vars */
// hs:no-module
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { ILaunchArgs, ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { PerformanceApp } from './PerformanceApp';

function hosanna_app_init(launchArgs: ILaunchArgs) {
  hs_native_roku('hs_core_init()');
  HsDate.sharedDate = new HsDate();
  // @ts-expect-error Roku component globals are held on m/this.
  this.app = new PerformanceApp(this.top, launchArgs);
  // @ts-expect-error Roku component globals are held on m/this.
  this.top.observeField('currentDesignResolution', hs_onCurrentDesignResolutionChanged);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hs_app_tick(_event: any = undefined) {
  // @ts-expect-error Roku component globals are held on m/this.
  this.app.tick(16);
}

function hs_onSystemEvent(event: ISystemEvent) {
  // @ts-expect-error Roku component globals are held on m/this.
  return this.app.onSystemEvent(event);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hs_onCurrentDesignResolutionChanged(event: any) {
  // @ts-expect-error Roku component globals are held on m/this.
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
