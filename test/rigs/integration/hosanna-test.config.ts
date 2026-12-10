import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  defineHosannaTestConfig,
  type HosannaTestConfig,
  type HosannaTestPrecondition,
} from '@tantawowa/hosanna-tools/testing';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const port = (name: string, fallback: number): number => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
const ports = {
  management: port('HS_TEST_MANAGEMENT_PORT', 59650),
  webApp: port('HS_TEST_WEB_APP_PORT', 59660),
  deviceApp: port('HS_TEST_DEVICE_APP_PORT', 59680),
  extension: port('HS_TEST_EXTENSION_PORT', 59700),
  vite: port('HS_TEST_VITE_PORT', 6174),
  browser: port('HS_TEST_BROWSER_PORT', 60300),
};

const resetPersistentState: HosannaTestPrecondition = async ({ hs }) => {
  await hs.registry.clear();
};

const configuredArtifactDirectory = process.env.HS_RIG_ARTIFACT_DIR?.trim();
const configuredPlatform = (process.env.HS_TEST_PLATFORM ?? 'browser') as HosannaTestConfig['platform'];
const configuredTarget = (process.env.HS_TEST_TARGET ?? 'web') as HosannaTestConfig['target'];
if (!['browser', 'roku', 'web'].includes(String(configuredPlatform))) {
  throw new Error('Hosanna UI launches only Roku or Roku emulated in web.');
}
if (configuredTarget !== 'web' && !(configuredPlatform === 'roku' && configuredTarget === 'device')) {
  throw new Error('Use Roku/device or Roku browser emulation.');
}
const assetHost = '127.0.0.1';

export default defineHosannaTestConfig({
  cwd,
  appName: 'hosanna-rigs',
  platform: configuredPlatform,
  target: configuredTarget,
  device: configuredTarget === 'web' ? 'rokufhd' : undefined,
  roku: configuredPlatform === 'roku' ? { hscProject: 'platforms/hsconfig-roku.integration.json' } : undefined,
  environment: 'dev',
  buildConfig: {
    serverIp: process.env.HS_RIG_ASSET_ORIGIN ?? `http://${assetHost}:${process.env.HS_TEST_ASSET_PORT ?? 6184}`,
    ...(process.env.HS_RIG_ASSET_ORIGIN ? {
      assetServer: { baseUrl: process.env.HS_RIG_ASSET_ORIGIN },
    } : {}),
    compLibProof: { baseUrl: process.env.HS_COMPLIB_PROOF_ORIGIN ?? `http://${assetHost}:${process.env.HS_TEST_ASSET_PORT ?? 6184}` },
    remoteDebug: {
      isEnabled: true,
      isStartServerByDefault: true,
      appName: 'hosanna-rigs',
      host: 'localhost',
      managementServerPort: ports.management,
      webAppServerPort: ports.webApp,
      deviceAppServerPort: ports.deviceApp,
    },
    mcp: {
      isEnabled: true,
    },
  },
  headless: process.env.HS_TEST_HEADED !== '1',
  timeoutMs: configuredTarget === 'device' ? 600_000 : 90_000,
  artifactDirectory: configuredArtifactDirectory
    ? resolve(configuredArtifactDirectory)
    : resolve(cwd, 'test-results'),
  report: {
    title: 'Hosanna UI private rig regression report',
  },
  video: process.env.HS_TEST_VIDEO === '1'
    ? { videoDevice: process.env.HS_TEST_VIDEO_DEVICE }
    : false,
  screenshot: {
    waitForStable: true,
    timeoutMs: 15_000,
    stableMs: 300,
    settleMs: 200,
    minIntervalMs: 250,
  },
  // Reset persisted state before every test. `openRig` owns the one relaunch so
  // it can apply that test's launch arguments without an empty launch first.
  defaultPrecondition: 'resetPersistentState',
  preconditions: {
    resetPersistentState,
  },
  ports,
});
