import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROKU_RUNTIME_FILES = [
  'manifest',
  'source/**/*.brs',
  'components/**/*.brs',
  'components/**/*.xml',
  'assets/**/*',
  '!**/*.map',
];

describe('Roku package policy', () => {
  const root = process.cwd();
  const bsconfig = JSON.parse(readFileSync(join(root, 'platforms/roku/bsconfig.json'), 'utf8'));
  const runConfig = JSON.parse(readFileSync(join(root, '.hosanna-tools/run.json'), 'utf8'));
  const integrationConfig = JSON.parse(readFileSync(join(root, 'platforms/hsconfig-roku.integration.json'), 'utf8'));

  it('allowlists runtime files and excludes source maps without stale sample-family rules', () => {
    expect(bsconfig.files).toEqual(ROKU_RUNTIME_FILES);
  });

  it('uses the same map-free policy for device deployment', () => {
    expect(runConfig.defaults.platforms.roku.files).toEqual(ROKU_RUNTIME_FILES);
    expect(runConfig.defaults.platforms.roku.hsconfig).toBe(
      'platforms/hsconfig-roku.dev.json'
    );
  });

  it('uses an info-level Roku integration build with the remote debugger transport', () => {
    expect(integrationConfig.transpileOptions).toMatchObject({
      logLevel: 'info',
      remoteLogging: false,
    });
    expect(integrationConfig.buildFlags).toMatchObject({
      TELEMETRY: false,
      REMOTE_LOGGING: false,
      SCROLL_JANK_TELEMETRY: false,
    });
    expect(integrationConfig.staticFiles).toContainEqual({
      src: './hosanna-ui/platforms/roku/DebugTools/web_socket_client',
      dest: './debugTools/web_socket_client',
    });
  });
});
