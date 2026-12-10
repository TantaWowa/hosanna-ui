/* eslint-disable @typescript-eslint/no-unused-vars */
// hs:no-module
import { ILaunchArgs, ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { ExampleApp } from '../ExampleApp';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';

function hosanna_app_init(launchArgs: ILaunchArgs) {
  hs_native_log('Hosanna app started');
  hs_native_roku('hs_core_init()');

  // @ts-expect-error - top is a global object in Roku, and this is on m
  this.fpsTimer = createObject("roTimeSpan")
  HsDate.sharedDate = new HsDate();

  // @ts-expect-error - top is a global object in Roku, and this is on m
  this.app = new ExampleApp(this.top, launchArgs);
   // @ts-expect-error - top is a global object in Roku, and this is on m
  this.top.observeField("currentDesignResolution", hs_onCurrentDesignResolutionChanged)

}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hs_app_tick(event: any = undefined) {
  // this.app.tick(this.fpsTimer.totalmilliseconds());
  // @ts-expect-error - top is a global object in Roku
  this.app.tick(16); //hardcoded 60fps for now
  //// @ts-expect-error - top is a global object in Roku, and this is on m
  // this.fpsTimer.Mark();
}

function hs_onSystemEvent(event: ISystemEvent) {
  console.info("Received input event", event);
  // @ts-expect-error - top is a global object in Roku, and this is on m
  return this.app.onSystemEvent(event as ISystemEvent);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hs_onCurrentDesignResolutionChanged(event: any) {
  // @ts-expect-error - top is a global object in Roku, and this is on m
  return this.app.onCurrentDesignResolutionChanged(event.getData());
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
