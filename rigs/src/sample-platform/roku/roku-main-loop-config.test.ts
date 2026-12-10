import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repoRoot = resolve(__dirname, '../../..');
const appHsConfigPaths = [
  'platforms/hsconfig-roku.dev.json',
  'platforms/hsconfig-roku.debug.json',
  'platforms/hsconfig-roku.prod.json',
];
const allRokuHsConfigPaths = [
  ...appHsConfigPaths,
  'platforms/hsconfig-roku-complib.json',
  'platforms/hsconfig-roku-codelib.json',
];
const appHsConfigs = appHsConfigPaths.map(configPath => ({
  path: configPath,
  config: JSON.parse(readFileSync(resolve(repoRoot, configPath), 'utf8')),
}));
const allRokuHsConfigs = allRokuHsConfigPaths.map(configPath => ({
  path: configPath,
  config: JSON.parse(readFileSync(resolve(repoRoot, configPath), 'utf8')),
}));
const tsConfig = JSON.parse(readFileSync(resolve(repoRoot, 'tsconfig.roku.json'), 'utf8'));
const appMainPath = resolve(repoRoot, 'platforms/roku/src/source/main.brs');
const frameworkMainPath = resolve(repoRoot, 'src/hosanna-bridge-targets/roku/main.brs');
const devHsConfig = appHsConfigs.find(({ path }) => path.endsWith('.dev.json'))?.config;
const debugHsConfig = appHsConfigs.find(({ path }) => path.endsWith('.debug.json'))?.config;
const prodHsConfig = appHsConfigs.find(({ path }) => path.endsWith('.prod.json'))?.config;

describe('Roku main loop framework entrypoint config', () => {
  it('includes the framework Roku bridge target TypeScript folder', () => {
    for (const { config } of appHsConfigs) {
      expect(config.files).toContain('src/hosanna-bridge-targets/roku/**/*.ts');
      expect(config.files).not.toContain('src/hosanna-bridge-targets/roku/main-loop.ts');
    }
    expect(tsConfig.include).toContain('./src/hosanna-bridge-targets/roku/**/*.ts');
    expect(tsConfig.include).not.toContain('./src/hosanna-bridge-targets/roku/main-loop.ts');
  });

  it('copies the framework-owned Roku main.brs into the app source root', () => {
    for (const { config } of appHsConfigs) {
      expect(config.staticFiles).toContainEqual({
        src: 'src/hosanna-bridge-targets/roku/main.brs',
        dest: '../source/main.brs',
      });
    }
  });

  it('packages runtime bridge scripts for Main execution', () => {
    for (const { config } of appHsConfigs) {
      for (const name of ['core', 'reflection', 'data']) {
        expect(config.staticFiles).toContainEqual({
          src: `platforms/roku/src/components/hs_bridge_${name}.brs`,
          dest: `../source/hs_bridge_${name}.brs`,
        });
      }
    }
  });

  it('uses explicit Roku platform flags and the timer-driven main loop by default', () => {
    for (const { config } of allRokuHsConfigs) {
      expect(config.buildFlags).toMatchObject({
        ROKU: true,
        WEB: false,
        ROKU_RENDER_LOOP_EVENT: false,
        ROKU_RENDER_LOOP_MAIN_THREAD: false,
      });
    }
  });

  it('keeps dev, debug, and prod Roku hsconfig profiles distinct', () => {
    expect(devHsConfig?.transpileOptions.logLevel).toBe('info');
    expect(devHsConfig?.transpileOptions.remoteLogging).toBe(false);
    expect(devHsConfig?.buildFlags).toMatchObject({
      DEV: true,
      REMOTE_LOGGING: false,
    });
    expect(debugHsConfig?.transpileOptions.logLevel).toBe('debug');
    expect(debugHsConfig?.transpileOptions.remoteLogging).toBe(true);
    expect(debugHsConfig?.buildFlags).toMatchObject({
      DEV: true,
      REMOTE_LOGGING: true,
      SCROLL_JANK_TELEMETRY: true,
    });
    expect(prodHsConfig?.transpileOptions.logLevel).toBe('off');
    expect(prodHsConfig?.transpileOptions.remoteLogging).toBe(false);
    expect(prodHsConfig?.transpileOptions.emitConsoleFilePathPrintStatements).toBe(false);
    expect(prodHsConfig?.buildFlags).toMatchObject({
      DEV: false,
      REMOTE_LOGGING: false,
    });
  });

  it('does not keep an app-owned Roku main.brs entrypoint', () => {
    const trackedEntry = execFileSync('git', ['ls-files', 'platforms/roku/src/source/main.brs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
    const deletedEntry = execFileSync('git', ['ls-files', '--deleted', 'platforms/roku/src/source/main.brs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
    const appMainExists = existsSync(appMainPath);
    const frameworkMainExists = existsSync(frameworkMainPath);

    if (appMainExists) {
      expect(frameworkMainExists).toBe(true);
      const frameworkMain = readFileSync(frameworkMainPath, 'utf8');
      expect(readFileSync(appMainPath, 'utf8')).toBe(frameworkMain);
    }

    expect(
      trackedEntry === '' ||
      deletedEntry === 'platforms/roku/src/source/main.brs' ||
      appMainExists
    ).toBe(true);
  });
});
