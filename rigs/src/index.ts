// hs:exclude-from-platform roku
import { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { WebFontService } from '@hs-src/hosanna-bridge-targets/web/lib/WebFontService';
import {
  applyHosannaWebLaunchAfterAddWebGlobals,
  applyHosannaWebLaunchBeforeAddWebGlobals,
  getHosannaWebLaunchSearch,
} from '@hs-src/hosanna-bridge-targets/web/lib/hosanna-web-launch-bootstrap';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { registerNodeLibraryMocks } from '../src-generated/node-library/register-node-library-mocks';
import './hosanna-ui-examples/rigs/node-library/web/component-library-mock';
import { ExampleApp } from './hosanna-ui-examples/ExampleApp';
import { IHosannaMainCommand } from '@hs-src/hosanna-ui/hosanna-api';
import { checkCorsInDebugMode } from '../platforms/web/lib/cors-client';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';
import { initTouchRemoteIfEnabled } from '@hs-src/hosanna-bridge-targets/web/lib/WebTouchRemote';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { initWebViewportGestureGuard } from '@hs-src/hosanna-bridge-targets/web/lib/WebViewportGestureGuard';
import {
  WEB_APP_READY_EVENT,
  WEB_ASSET_BUNDLE_PROGRESS_EVENT,
} from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import type { AssetBundleProgress } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { createSampleWebLaunchArgs } from '../platforms/web/lib/sample-web-launch-args';

const bootStatus = document.getElementById('boot-status');
const bootStatusMessage = document.getElementById('boot-status-message');

function setBootStatus(message: string): void {
  if (bootStatusMessage) {
    bootStatusMessage.textContent = message;
  }
}

function hideBootStatus(): void {
  if (bootStatus) {
    bootStatus.hidden = true;
  }
}

function onAssetBundleProgress(event: Event): void {
  const progress = (event as CustomEvent<AssetBundleProgress>).detail;
  if (!progress) {
    return;
  }

  if (progress.phase === 'checking') {
    setBootStatus(`Checking ${progress.total} cached theme assets…`);
  } else if (progress.phase === 'downloading') {
    setBootStatus(`Loading theme assets… ${progress.completed}/${progress.total}`);
  } else if (progress.failed > 0) {
    setBootStatus(`Loaded ${progress.completed}/${progress.total} theme assets; ${progress.failed} failed`);
  } else if (progress.downloaded === 0) {
    setBootStatus(`Using ${progress.cached} cached theme assets…`);
  } else {
    setBootStatus(`Theme assets ready… ${progress.completed}/${progress.total}`);
  }
}

window.addEventListener(WEB_ASSET_BUNDLE_PROGRESS_EVENT, onAssetBundleProgress);
window.addEventListener(WEB_APP_READY_EVENT, hideBootStatus, { once: true });

const launchSearch = getHosannaWebLaunchSearch(window.location.search);
setCurrentWebLaunchSearch(launchSearch);
console.info(`[LaunchQuery] resolved web launch params=${launchSearch}`);

applyHosannaWebLaunchBeforeAddWebGlobals(launchSearch);

console.info('Starting hosanna-web');
console.info('Adding web globals');

addWebGlobals();
// node-library mocks: CreateObject('roSGNode', '<LibraryNode>') resolves the
// generated web wrappers, mirroring the generated Roku components on device
registerNodeLibraryMocks();
initWebViewportGestureGuard();
initTouchRemoteIfEnabled(launchSearch);

applyHosannaWebLaunchAfterAddWebGlobals(launchSearch);

const fontService = new WebFontService();

function startAppWhenFontsReady() {
  setBootStatus('Loading fonts…');
  fontService.loadAllFonts().then(() => {
    setBootStatus('Starting application…');
    start();
  });
}

const waitForContentLoad = true;
if (waitForContentLoad) {
  document.addEventListener('DOMContentLoaded', () => {
    startAppWhenFontsReady();
  });
} else {
  startAppWhenFontsReady();
}

function start() {
  const scene = CreateObject<ISGNScene>('roSGNode', 'Scene');
  scene.addField('mainCommand', 'object', true);
  scene.backgroundColor = '#000000';

  const { args, params } = createSampleWebLaunchArgs(launchSearch);

  const globalAA = GetGlobalAA();
  globalAA.global = new WebSGNode();

  const textToSpeechEnabled = params.get('textToSpeech') === 'true';

  const app = new ExampleApp(scene, args);

  console.info('Hosanna-web is running: ', app);

  if (textToSpeechEnabled) {
    console.info('Text To Speech enabled');
    // Browser emulation exposes this optional test hook. Physical TV targets
    // derive their enabled state from the vendor accessibility service.
    const audioGuide = (app as unknown as {
      textToSpeechManager?: {
        nativeAudioGuide?: { updateEnabled?: (enabled: boolean) => void };
      };
    }).textToSpeechManager?.nativeAudioGuide;
    audioGuide?.updateEnabled?.(true);
  }

  checkCorsInDebugMode();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (app as any).scene.observeFieldScoped('mainCommand', onMainCommand);
}

function onMainCommand(command: IHosannaMainCommand) {
  console.info('Main command received:', command);
}
