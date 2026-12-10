// hs:no-module
// hs:exclude-from-platform web
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import type { ILaunchArgs } from '@hs-src/hosanna-ui/hosanna-api';

function hosanna_app_init(_launchArgs: ILaunchArgs) {
  hs_native_roku('hs_core_init()');
  HsDate.sharedDate = new HsDate();
}
