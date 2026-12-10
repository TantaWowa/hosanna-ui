// hs:exclude-from-platform roku
import { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { WebRoAudioGuide } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoAudioGuide';
import {
  applyHosannaWebLaunchAfterAddWebGlobals,
  applyHosannaWebLaunchBeforeAddWebGlobals,
  getHosannaWebFrameworkQueryDisposition,
  getHosannaWebLaunchSearch,
} from '@hs-src/hosanna-bridge-targets/web/lib/hosanna-web-launch-bootstrap';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { PerformanceApp } from './performance/PerformanceApp';
import { IHosannaMainCommand } from '@hs-src/hosanna-ui/hosanna-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';
import { initTouchRemoteIfEnabled } from '@hs-src/hosanna-bridge-targets/web/lib/WebTouchRemote';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { initWebViewportGestureGuard } from '@hs-src/hosanna-bridge-targets/web/lib/WebViewportGestureGuard';
import {
  WEB_APP_READY_EVENT,
  WEB_ASSET_BUNDLE_PROGRESS_EVENT,
} from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import type { AssetBundleProgress } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';

const PERFORMANCE_APP_QUERY_KEYS = new Set([
  'contentId',
  'contentID',
  'contentid',
  'mediaType',
  'MediaType',
  'mediatype',
]);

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

function parseWebLaunchArgValue(raw: string): string | unknown {
  const t = raw.trim();
  if (t === '') {
    return '';
  }
  if (t[0] !== '{' && t[0] !== '[') {
    return raw;
  }
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return raw;
  }
}

const launchSearch = getHosannaWebLaunchSearch(window.location.search);
setCurrentWebLaunchSearch(launchSearch);
console.info(`[LaunchQuery] resolved web launch params=${launchSearch}`);

applyHosannaWebLaunchBeforeAddWebGlobals(launchSearch);

console.info('Starting hosanna-web');
console.info('Adding web globals');

addWebGlobals();
initWebViewportGestureGuard();
initTouchRemoteIfEnabled(launchSearch);

applyHosannaWebLaunchAfterAddWebGlobals(launchSearch);

function startAppWhenFontsReady() {
  setBootStatus('Starting application…');
  start();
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

  const params = new URLSearchParams(launchSearch);
  const contentId = params.get('contentID') || params.get('contentId') || params.get('contentid');
  const mediaType = params.get('mediaType') || params.get('MediaType') || params.get('mediatype');
  const args = Object.create(null) as JsonData;
  args.contentId = contentId || '';
  args.mediaType = mediaType || '';

  for (const key of params.keys()) {
    if (PERFORMANCE_APP_QUERY_KEYS.has(key)) {
      continue;
    }
    const raw = params.get(key);
    if (raw === null) {
      continue;
    }
    const disposition = getHosannaWebFrameworkQueryDisposition(key);
    if (disposition === 'internal') {
      continue;
    }
    args[key] = disposition === 'forward' ? raw : parseWebLaunchArgValue(raw);
  }

  const globalAA = GetGlobalAA();
  globalAA.global = new WebSGNode();

  const textToSpeechEnabled = params.get('textToSpeech') === 'true';

  const app = new PerformanceApp(scene, args);

  console.info('Hosanna-web is running: ', app);

  if (textToSpeechEnabled) {
    console.info('Text To Speech enabled');
    // Enable audio guide in the app
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((app as any).textToSpeechManager.nativeAudioGuide as WebRoAudioGuide).updateEnabled(true);
  }


  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (app as any).scene.observeFieldScoped('mainCommand', onMainCommand);
}

function onMainCommand(command: IHosannaMainCommand) {
  console.info('Main command received:', command);
}
