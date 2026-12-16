// hs:no-module
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { __hosanna_integrateGeneratedInfo } from '@hs-generated-async/AsyncManager-generated-map';
import { LiveApp } from './LiveApp';

function liveStart() {
  hs_native_roku('hs_core_init()');
  HsDate.sharedDate = new HsDate();
  __hosanna_integrateGeneratedInfo();
  // @ts-expect-error BrightScript SceneGraph component context.
  const app = new LiveApp(this.top);
  app.showScreen();
  return app;
}
