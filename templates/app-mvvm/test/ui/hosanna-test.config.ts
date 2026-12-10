import { fileURLToPath } from 'node:url';
import { defineHosannaTestConfig } from '@tantawowa/hosanna-tools/testing';

function port(name: string, fallback: number): number {
  const configured = process.env[name];
  if (configured === undefined) return fallback;
  const value = Number(configured);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be a port between 1 and 65535.`);
  }
  return value;
}

const ports = {
  vite: port('HS_TEST_VITE_PORT', 5192),
  management: port('HS_TEST_MANAGEMENT_PORT', 59170),
  webApp: port('HS_TEST_WEB_APP_PORT', 59180),
  deviceApp: port('HS_TEST_DEVICE_APP_PORT', 59200),
  extension: port('HS_TEST_EXTENSION_PORT', 59171),
  browser: port('HS_TEST_BROWSER_PORT', 59300),
};

export default defineHosannaTestConfig({
  cwd: fileURLToPath(new URL('../..', import.meta.url)),
  appName: '__APP_NAME__',
  platform: 'browser',
  target: 'web',
  device: 'rokufhd',
  environment: 'dev',
  headless: process.env.HS_TEST_HEADED !== '1',
  timeoutMs: 90_000,
  artifactDirectory: 'test-results',
  report: { title: '__APP_DISPLAY_NAME__ browser journey' },
  buildConfig: {
    remoteDebug: {
      isEnabled: true,
      isStartServerByDefault: true,
      appName: '__APP_NAME__',
      host: 'localhost',
      managementServerPort: ports.management,
      webAppServerPort: ports.webApp,
      deviceAppServerPort: ports.deviceApp,
    },
  },
  defaultPrecondition: 'freshLaunch',
  preconditions: {
    freshLaunch: async ({ hs }) => {
      await hs.registry.clear();
      await hs.app.deepLink({});
      await hs.wait.forFocus(hs.control.byId('homeCollection'), { stableMs: 200 });
    },
  },
  ports,
});
