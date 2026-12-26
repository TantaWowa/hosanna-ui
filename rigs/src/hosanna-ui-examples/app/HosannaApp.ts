/* eslint-disable @typescript-eslint/no-unused-vars */
// hs:no-module
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IHosannaScene, ILaunchArgs, ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import type { IHosannaCurrentDesignResolution } from '@hs-src/hosanna-ui/lib/HosannaDeviceUpdateManager';
import { ExampleApp } from '../ExampleApp';

interface RigClock {
  tick(delta: number): void;
}

function hosanna_app_init(launchArgs: ILaunchArgs) {
  hs_native_log('Hosanna app started');
  hs_native_roku('hs_core_init()');
  const scene = GetGlobalAA();
  scene.fpsTimer = CreateObject<ISGROTimespan>('roTimeSpan');
  HsDate.sharedDate = new HsDate();

  const top: IHosannaScene = scene.top;
  scene.app = new ExampleApp(top, launchArgs);
  top.observeField('currentDesignResolution', hs_onCurrentDesignResolutionChanged);
}

function hs_app_tick(event: unknown = undefined) {
  const app: RigClock = GetGlobalAA().app;
  app.tick(16);
}

function hs_onSystemEvent(event: ISystemEvent) {
  console.info('Received input event', event);
  const app: ExampleApp = GetGlobalAA().app;
  return app.onSystemEvent(event);
}

function hs_onCurrentDesignResolutionChanged(event: IROSGNodeEvent<IHosannaCurrentDesignResolution>) {
  const app: ExampleApp = GetGlobalAA().app;
  return app.onCurrentDesignResolutionChanged(event.getData());
}

/*******************************************************************
 * Key Handling
 *******************************************************************/

hs_native_roku(`

  function onKeyEvent(key as string, pressed as boolean) as boolean
    inputManager = GetGlobalAA().HS_RokuGlobalInputManager
    if inputManager <> invalid
      return inputManager.onKeyEvent(key, pressed)
    end if
    return true
  end function
  `);
