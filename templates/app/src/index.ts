// hs:exclude-from-platform roku
import { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import {
  applyHosannaWebLaunchBeforeAddWebGlobals,
  applyHosannaWebLaunchAfterAddWebGlobals,
  getHosannaWebLaunchSearch,
} from '@hs-src/hosanna-bridge-targets/web/lib/hosanna-web-launch-bootstrap';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { WEB_APP_READY_EVENT } from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import { StarterApp } from '@hs-src/app/StarterApp';

const search = getHosannaWebLaunchSearch(window.location.search);
setCurrentWebLaunchSearch(search);
applyHosannaWebLaunchBeforeAddWebGlobals(search);
addWebGlobals();
applyHosannaWebLaunchAfterAddWebGlobals(search);

window.addEventListener(WEB_APP_READY_EVENT, () => {
  document.getElementById('boot-status')?.setAttribute('hidden', '');
}, { once: true });

const scene = CreateObject<ISGNScene>('roSGNode', 'Scene');
scene.addField('mainCommand', 'object', true);
GetGlobalAA().global = new WebSGNode();
new StarterApp(scene, { expression: 'tv' });
