import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('run config', () => {
  let cwd: string;
  let homeDir: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-run-config-project-'));
    homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-run-config-home-'));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  });

  function writeJson(filePath: string, value: unknown): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
  }

  it('loads global and project .hosanna-tools run defaults with project winning', async () => {
    writeJson(path.join(homeDir, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        appName: 'global-app',
        vitePort: 5173,
        platforms: {
          roku: { target: 'web' },
          browser: { target: 'web' },
        },
      },
    });
    writeJson(path.join(cwd, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        appName: 'project-app',
        platforms: {
          roku: { target: 'device', device: 'living room' },
        },
      },
    });

    const { loadRunConfig } = await import('./run-config');
    const config = loadRunConfig({ cwd, homeDir });

    expect(config).toMatchObject({
      schemaVersion: 1,
      defaults: {
        appName: 'project-app',
        vitePort: 5173,
        platforms: {
          roku: { target: 'device', device: 'living room' },
          browser: { target: 'web' },
        },
      },
    });
  });

  it('loads app defaults and app-specific platform overlays', async () => {
    writeJson(path.join(cwd, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        app: 'client3',
        appName: 'base-app',
        platforms: {
          roku: {
            target: 'device',
            sourceRoot: 'platforms/roku/src',
            hscProject: 'platforms/hsconfig-roku.dev.json',
          },
        },
      },
      apps: {
        client2: {
          appName: 'client2-hosanna',
          platforms: {
            roku: {
              sourceRoot: 'apps/client2/platforms/roku/src',
              hscProject: 'platforms/hsconfig.client2.dev.json',
              device: 'client2-lab',
            },
          },
        },
      },
    });

    const { loadRunConfig } = await import('./run-config');
    const config = loadRunConfig({ cwd, homeDir });

    expect(config).toEqual({
      schemaVersion: 1,
      defaults: {
        app: 'client3',
        appName: 'base-app',
        platforms: {
          roku: {
            target: 'device',
            sourceRoot: 'platforms/roku/src',
            hscProject: 'platforms/hsconfig-roku.dev.json',
          },
        },
      },
      apps: {
        client2: {
          appName: 'client2-hosanna',
          platforms: {
            roku: {
              sourceRoot: 'apps/client2/platforms/roku/src',
              hscProject: 'platforms/hsconfig.client2.dev.json',
              device: 'client2-lab',
            },
          },
        },
      },
    });
  });

  it('loads and merges environment and environment-platform compiler policy layers', async () => {
    writeJson(path.join(homeDir, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        environments: {
          dev: {
            appConfigCompiler: {
              shapeDelivery: 'embedded',
              fontDelivery: 'embedded',
              bundleRevision: 'home-dev',
            },
            platforms: {
              roku: {
                appConfigCompiler: { shapeDelivery: 'bundled' },
              },
            },
          },
        },
      },
    });
    writeJson(path.join(cwd, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        environments: {
          dev: {
            appConfigCompiler: {
              fontDelivery: 'bundled',
              bundleRevision: 'project-dev',
            },
            platforms: {
              roku: {
                appConfigCompiler: { bundleRevision: 'project-dev-roku', bundleOutputFormat: 'compLib' },
              },
            },
          },
        },
      },
    });

    const { loadRunConfig } = await import('./run-config');
    const config = loadRunConfig({ cwd, homeDir });

    expect(config.defaults?.environments?.dev).toEqual({
      appConfigCompiler: {
        shapeDelivery: 'embedded',
        fontDelivery: 'bundled',
        bundleRevision: 'project-dev',
      },
      platforms: {
        roku: {
          appConfigCompiler: {
            shapeDelivery: 'bundled',
            bundleRevision: 'project-dev-roku',
            bundleOutputFormat: 'compLib',
          },
        },
      },
    });
  });

  it('loads generic hsconfig platform defaults and preserves legacy hscProject', async () => {
    writeJson(path.join(cwd, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      defaults: {
        platforms: {
          roku: {
            target: 'device',
            hscProject: 'platforms/hsconfig-roku.dev.json',
          },
          browser: {
            target: 'web',
            hsconfig: 'platforms/hsconfig-web.dev.json',
          },
        },
      },
      apps: {
        sample: {
          platforms: {
            browser: {
              hsconfig: 'platforms/hsconfig-web.sample.json',
            },
          },
        },
      },
    });

    const { loadRunConfig } = await import('./run-config');
    const config = loadRunConfig({ cwd, homeDir });

    expect(config.defaults?.platforms?.roku).toMatchObject({
      hscProject: 'platforms/hsconfig-roku.dev.json',
    });
    expect(config.defaults?.platforms?.browser).toMatchObject({
      hsconfig: 'platforms/hsconfig-web.dev.json',
    });
    expect(config.apps?.sample.platforms?.browser).toMatchObject({
      hsconfig: 'platforms/hsconfig-web.sample.json',
    });
  });

  it('loads a remembered run destination with project config taking precedence', async () => {
    writeJson(path.join(homeDir, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      lastRun: { platform: 'browser', target: 'web' },
    });
    writeJson(path.join(cwd, '.hosanna-tools', 'run.json'), {
      schemaVersion: 1,
      lastRun: { platform: 'roku', target: 'device', device: '192.0.2.50' },
    });

    const { loadRunConfig } = await import('./run-config');
    expect(loadRunConfig({ cwd, homeDir }).lastRun).toEqual({
      platform: 'roku',
      target: 'device',
      device: '192.0.2.50',
    });
  });

  it('remembers the last run destination in user config without discarding existing defaults', async () => {
    const filePath = path.join(homeDir, '.hosanna-tools', 'run.json');
    writeJson(filePath, {
      schemaVersion: 1,
      defaults: { env: 'qa', appName: 'client3' },
      customFutureField: { keep: true },
    });

    const { loadRunConfig, saveLastRunDestination } = await import('./run-config');
    saveLastRunDestination({
      cwd,
      homeDir,
      destination: { platform: 'roku', target: 'device', device: 'Living room' },
    });

    expect(JSON.parse(fs.readFileSync(filePath, 'utf8'))).toEqual({
      schemaVersion: 1,
      defaults: { env: 'qa', appName: 'client3' },
      customFutureField: { keep: true },
      lastRun: { platform: 'roku', target: 'device', device: 'Living room' },
    });
    expect(loadRunConfig({ cwd, homeDir }).lastRun).toEqual({
      platform: 'roku',
      target: 'device',
      device: 'Living room',
    });
  });
});
