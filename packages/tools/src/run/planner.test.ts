import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('run planner', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-run-plan-'));
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }), 'utf8');
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function writeJson(relativePath: string, value: unknown): void {
    const filePath = path.join(cwd, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
  }

  it('uses only the hosted screen await option for both Roku build paths', async () => {
    const { createRunPlan } = await import('./planner');
    const args = (outputRoot?: string) => createRunPlan({
      cwd, argv: [], env: {}, flags: { platform: 'roku', target: 'device', buildOnly: true, outputRoot },
    }).actions.find(action => action.type === 'hsc')?.args;
    const generated = 'src-generated/solid/solid-project.json';
    const transpileOptions = { enableAsyncAwait: true, deferPromiseCallbacks: true };
    writeJson(generated, { transpileOptions });
    expect(args()).not.toContain('--transpileOptions');
    fs.writeFileSync(path.join(cwd, generated), 'unrelated');
    expect(args()).not.toContain('--transpileOptions');
    writeJson(generated, { generatedBy: 'hst generate:all', transpileOptions });
    expect(args()).toContain('enableAsyncAwait:true');
    expect(args('output')).toContain('enableAsyncAwait:true');
    writeJson(generated, { generatedBy: 'hst generate:all', transpileOptions: {} });
    expect(args()).not.toContain('--transpileOptions');
  });

  it('creates a browser plan from Client3 style run config defaults', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        appName: 'client3-hosanna',
        env: 'dev',
        vitePort: 5175,
        platforms: {
          web: { target: 'web', vitePort: 5175 },
        },
      },
    });

    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({ cwd, argv: [], env: {}, flags: { nonInteractive: true } });

    expect(plan).toMatchObject({
      schemaVersion: 1,
      cwd,
      inputs: { argv: [] },
      resolved: {
        platform: 'browser',
        buildConfigPlatform: 'web',
        env: 'dev',
        target: 'emulator',
        profile: null,
        deviceSelector: null,
        appName: 'client3-hosanna',
        vitePort: 5175,
      },
      sources: {
        platform: 'builtin',
        env: '.hosanna-tools/run.json',
        target: '.hosanna-tools/run.json',
        appName: '.hosanna-tools/run.json',
        vitePort: '.hosanna-tools/run.json',
      },
    });
    expect(plan.actions.map(action => action.type)).toEqual([
      'build-config:resolve',
      'dev:start',
      'open-url',
    ]);
    expect(plan.shellPreview).toEqual([
      'hst build-config:resolve --env dev --platform web --out assets/meta/build-config.json',
      'hst dev:start --vitePort 5175 --appName client3-hosanna',
      'open-url http://localhost:5175/?device=rokufhd',
    ]);
  });

  it('normalizes legacy web input and config keys to canonical Browser plans', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: { platforms: { web: { target: 'web', vitePort: 5190 } } },
      lastRun: { platform: 'web', target: 'web' },
    });
    const { createRunPlan } = await import('./planner');
    const { loadRunConfig } = await import('./run-config');

    const plan = createRunPlan({ cwd, argv: ['web', 'dev', 'emulator'], flags: { nonInteractive: true }, env: {} });

    expect(plan.resolved).toMatchObject({ platform: 'browser', buildConfigPlatform: 'web', target: 'emulator', vitePort: 5190 });
    expect(loadRunConfig({ cwd }).lastRun).toMatchObject({ platform: 'browser', target: 'web' });
  });

  it('resolves compiler policy through environment, platform, environment-platform, and CLI layers', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        appConfigCompiler: {
          enabled: true,
          shapeDelivery: 'runtime',
          fontDelivery: 'embedded',
          bundleRevision: 'base',
          staticBundleManifest: 'asset-bundle-sources/manifest.json',
        },
        environments: {
          dev: {
            appConfigCompiler: {
              shapeDelivery: 'embedded',
              fontDelivery: 'bundled',
              bundleRevision: 'dev',
            },
            platforms: {
              roku: {
                appConfigCompiler: {
                  shapeDelivery: 'bundled',
                  bundleRevision: 'dev-roku',
                  bundleOutputFormat: 'compLib',
                },
              },
            },
          },
        },
        platforms: {
          roku: {
            target: 'device',
            appConfigCompiler: {
              shapeDelivery: 'embedded',
              bundleId: 'roku-theme',
            },
          },
        },
      },
    });

    const { createRunPlan } = await import('./planner');
    const layered = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device', '192.0.2.28'],
      env: {},
      flags: { nonInteractive: true },
    });
    expect(layered.resolved.appConfigCompiler).toMatchObject({
      enabled: true,
      shapeDelivery: 'bundled',
      fontDelivery: 'bundled',
      bundleId: 'roku-theme',
      bundleRevision: 'dev-roku',
      bundleOutputFormat: 'compLib',
      staticBundleManifest: 'asset-bundle-sources/manifest.json',
    });

    const cli = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device', '192.0.2.28'],
      env: {},
      flags: {
        nonInteractive: true,
        shapeDelivery: 'runtime',
        fontDelivery: 'embedded',
        bundleRevision: 'cli',
        rebuildAppConfig: true,
      },
    });
    expect(cli.resolved.appConfigCompiler).toMatchObject({
      shapeDelivery: 'runtime',
      fontDelivery: 'embedded',
      bundleRevision: 'cli',
      rebuild: true,
    });
    expect(cli.shellPreview).toContain(
      'hst app-config:compile --platform roku --shape-delivery runtime --font-delivery embedded --bundle-output-format compLib --bundle-id roku-theme --bundle-revision cli --static-bundle-manifest asset-bundle-sources/manifest.json --rebuild',
    );
  });

  it('prefers positional intent over env and config for Roku device plans', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        env: 'dev',
        platforms: {
          roku: { target: 'browser', sourceRoot: 'platforms/roku/src' },
        },
      },
    });
    writeJson('platforms/hsconfig-roku.prod.json', {});

    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'prod', 'device', 'living-room'],
      env: {
        HOSANNA_RUN_PLATFORM: 'web',
        HOSANNA_RUN_ENV: 'qa',
        HOSANNA_RUN_TARGET: 'browser',
      },
      flags: { nonInteractive: true },
    });

    expect(plan.resolved).toMatchObject({
      platform: 'roku',
      buildConfigPlatform: 'roku',
      env: 'prod',
      target: 'device',
      deviceSelector: 'living-room',
      sourceRoot: 'platforms/roku/src',
      hscProject: 'platforms/hsconfig-roku.prod.json',
    });
    expect(plan.sources).toMatchObject({
      platform: 'argv[0]',
      env: 'argv[1]',
      target: 'argv[2]',
      deviceSelector: 'argv[3]',
      sourceRoot: '.hosanna-tools/run.json',
      hscProject: 'project convention',
    });
    expect(plan.actions.map(action => action.type)).toEqual([
      'clean-runtime',
      'build-config:resolve',
      'compiler:install',
      'hsc',
      'build-config:stage-runtime',
      'resolve-roku-device',
      'roku:run',
    ]);
    expect(plan.shellPreview).toContain('bin/hsc --project platforms/hsconfig-roku.prod.json');
    expect(plan.shellPreview).toContain('hst roku:run --source-root platforms/roku/src --log-output');
  });

  it('uses --app to select app-specific Roku defaults and hsc project', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        app: 'client3',
        appName: 'base-hosanna',
        env: 'dev',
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

    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { app: 'client2', nonInteractive: true },
      env: {},
    });

    expect(plan.resolved).toMatchObject({
      appKey: 'client2',
      appName: 'client2-hosanna',
      platform: 'roku',
      target: 'device',
      deviceSelector: 'client2-lab',
      sourceRoot: 'apps/client2/platforms/roku/src',
      hscProject: 'platforms/hsconfig.client2.dev.json',
    });
    expect(plan.sources).toMatchObject({
      appKey: 'flag --app',
      appName: '.hosanna-tools/run.json apps.client2',
      deviceSelector: '.hosanna-tools/run.json apps.client2',
      sourceRoot: '.hosanna-tools/run.json apps.client2',
      hscProject: '.hosanna-tools/run.json apps.client2',
    });
    expect(plan.shellPreview).toContain('bin/hsc --project platforms/hsconfig.client2.dev.json');
    expect(plan.shellPreview).toContain('hst roku:run --source-root apps/client2/platforms/roku/src --log-output');
  });

  it('uses HOSANNA_RUN_APP and defaults.app below explicit --app', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        app: 'default-app',
        platforms: { roku: { target: 'device' } },
      },
      apps: {
        'default-app': {
          appName: 'default-hosanna',
          platforms: { roku: { hscProject: 'platforms/hsconfig.default.dev.json', device: 'default-device' } },
        },
        'env-app': {
          appName: 'env-hosanna',
          platforms: { roku: { hscProject: 'platforms/hsconfig.env.dev.json', device: 'env-device' } },
        },
        'flag-app': {
          appName: 'flag-hosanna',
          platforms: { roku: { hscProject: 'platforms/hsconfig.flag.dev.json', device: 'flag-device' } },
        },
      },
    });

    const { createRunPlan } = await import('./planner');
    const envSelected = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { nonInteractive: true },
      env: { HOSANNA_RUN_APP: 'env-app' },
    });
    const defaultSelected = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { nonInteractive: true },
      env: {},
    });
    const flagSelected = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { app: 'flag-app', nonInteractive: true },
      env: { HOSANNA_RUN_APP: 'env-app' },
    });

    expect(envSelected.resolved).toMatchObject({ appKey: 'env-app', appName: 'env-hosanna', hscProject: 'platforms/hsconfig.env.dev.json' });
    expect(envSelected.sources.appKey).toBe('env.HOSANNA_RUN_APP');
    expect(defaultSelected.resolved).toMatchObject({ appKey: 'default-app', appName: 'default-hosanna', hscProject: 'platforms/hsconfig.default.dev.json' });
    expect(defaultSelected.sources.appKey).toBe('.hosanna-tools/run.json');
    expect(flagSelected.resolved).toMatchObject({ appKey: 'flag-app', appName: 'flag-hosanna', hscProject: 'platforms/hsconfig.flag.dev.json' });
    expect(flagSelected.sources.appKey).toBe('flag --app');
  });

  it('fails clearly when an unknown app flavor is selected', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      apps: {
        client2: { appName: 'client2-hosanna' },
        client1: { appName: 'client1-hosanna' },
      },
    });

    const { createRunPlan } = await import('./planner');

    expect(() => createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { app: 'client3', nonInteractive: true },
      env: {},
    })).toThrow('Unknown run app "client3". Available apps: client1, client2');
  });

  it('lets --hsc-project and --config override app and global hsc projects', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        platforms: {
          roku: { target: 'device', hscProject: 'platforms/hsconfig.global.dev.json' },
        },
      },
      apps: {
        client2: {
          platforms: {
            roku: { hscProject: 'platforms/hsconfig.client2.dev.json', device: 'client2-lab' },
          },
        },
      },
    });

    const { createRunPlan } = await import('./planner');
    const hscProjectPlan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { app: 'client2', hscProject: 'platforms/hsconfig.explicit.dev.json', nonInteractive: true },
      env: {},
    });
    const configAliasPlan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { app: 'client2', config: 'platforms/hsconfig.alias.dev.json', nonInteractive: true },
      env: {},
    });

    expect(hscProjectPlan.resolved.hscProject).toBe('platforms/hsconfig.explicit.dev.json');
    expect(hscProjectPlan.sources.hscProject).toBe('flag --hsc-project');
    expect(configAliasPlan.resolved.hscProject).toBe('platforms/hsconfig.alias.dev.json');
    expect(configAliasPlan.sources.hscProject).toBe('flag --config');
  });

  it('lets --hsconfig override run config and legacy hscProject aliases', async () => {
    writeJson('.hosanna-tools/run.json', {
      schemaVersion: 1,
      defaults: {
        platforms: {
          roku: { target: 'device', hsconfig: 'platforms/hsconfig.run.dev.json' },
        },
      },
    });

    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: {
        hsconfig: 'platforms/hsconfig.flag.dev.json',
        hscProject: 'platforms/hsconfig.legacy.dev.json',
        config: 'platforms/hsconfig.config.dev.json',
        device: 'living-room',
        nonInteractive: true,
      },
      env: {},
    });

    expect(plan.resolved.hsconfig).toBe('platforms/hsconfig.flag.dev.json');
    expect(plan.resolved.hscProject).toBe('platforms/hsconfig.flag.dev.json');
    expect(plan.sources.hsconfig).toBe('flag --hsconfig');
    expect(plan.sources.hscProject).toBe('flag --hsconfig');
    expect(plan.shellPreview).toContain('bin/hsc --project platforms/hsconfig.flag.dev.json');
  });

  it('cleans disposable Roku source roots under out before build', async () => {
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: {
        hscProject: 'platforms/hsconfig-roku-game.json',
        sourceRoot: './out/roku-game/pkg',
        nonInteractive: true,
      },
      env: {},
    });

    expect(plan.actions[0]).toMatchObject({
      type: 'clean-runtime',
      options: {
        paths: expect.arrayContaining([
          'out/roku-game/pkg',
          'platforms/roku/src/assets/meta/*flags*.json',
        ]),
      },
    });
    expect(plan.actions[0].options?.paths).not.toContain('assets/meta/build-config.json');
    expect(plan.actions[0].options?.paths).not.toContain('platforms/roku/src/assets/meta/build-config.json');
    expect(plan.shellPreview).not.toContain('hst roku:run --source-root ./out/roku-game/pkg --log-output');
  });

  it('does not full-clean tracked Roku platform source roots', async () => {
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: {
        sourceRoot: 'platforms/roku/src',
        nonInteractive: true,
      },
      env: {},
    });

    expect(plan.actions[0]).toMatchObject({
      type: 'clean-runtime',
      options: {
        paths: [
          'platforms/roku/src/assets/meta/*flags*.json',
        ],
      },
    });
  });

  it('stages resolved build config into the Roku source root after HSC', async () => {
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: {
        sourceRoot: 'platforms/roku/src',
        nonInteractive: true,
      },
      env: {},
    });

    expect(plan.actions.map(action => action.type)).toEqual([
      'clean-runtime',
      'build-config:resolve',
      'compiler:install',
      'hsc',
      'build-config:stage-runtime',
    ]);
    expect(plan.actions.at(-1)).toMatchObject({
      type: 'build-config:stage-runtime',
      options: {
        source: 'assets/meta/build-config.json',
        destination: 'platforms/roku/src/assets/meta/build-config.json',
      },
    });
  });

  it('derives every isolated Roku write path from one output root', async () => {
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({
      cwd,
      argv: ['roku', 'prod', 'device'],
      flags: {
        outputRoot: '.hosanna-tools/build/parallel/roku-prod',
        nonInteractive: true,
      },
      env: {},
    });

    expect(plan.resolved.isolation).toEqual({
      outputRoot: '.hosanna-tools/build/parallel/roku-prod',
      buildConfig: '.hosanna-tools/build/parallel/roku-prod/build-config/assets/meta/build-config.json',
      appConfigGeneratedDir: '.hosanna-tools/build/parallel/roku-prod/app-config/generated',
      appConfigBundleOutputDir: '.hosanna-tools/build/parallel/roku-prod/asset-bundles',
      appConfigStageLedgerDir: '.hosanna-tools/build/parallel/roku-prod/app-config/staging',
      compilerOutDir: '.hosanna-tools/build/parallel/roku-prod/roku/src/components',
      sourceRoot: '.hosanna-tools/build/parallel/roku-prod/roku/src',
    });
    expect(plan.resolved.sourceRoot).toBe('.hosanna-tools/build/parallel/roku-prod/roku/src');
    expect(plan.actions.map(action => action.type)).toEqual([
      'clean-output-root',
      'build-config:resolve',
      'compiler:install',
      'roku:stage-shell',
      'hsc',
      'build-config:stage-runtime',
    ]);
    expect(plan.actions.find(action => action.type === 'build-config:resolve')?.options).toMatchObject({
      out: '.hosanna-tools/build/parallel/roku-prod/build-config/assets/meta/build-config.json',
    });
    expect(plan.actions.find(action => action.type === 'hsc')?.args).toEqual([
      '--project',
      'platforms/hsconfig-roku.prod.json',
      '--outDir',
      '.hosanna-tools/build/parallel/roku-prod/roku/src/components',
    ]);
    expect(plan.actions.find(action => action.type === 'roku:stage-shell')?.options).toEqual({
      source: 'platforms/roku/src',
      destination: '.hosanna-tools/build/parallel/roku-prod/roku/src',
    });
    expect(plan.actions.at(-1)?.options).toEqual({
      source: '.hosanna-tools/build/parallel/roku-prod/build-config/assets/meta/build-config.json',
      destination: '.hosanna-tools/build/parallel/roku-prod/roku/src/assets/meta/build-config.json',
    });
  });

  it('plans an npm compiler launch without a legacy configuration file', async () => {
    writeJson('package.json', { devDependencies: { '@tantawowa/hsc': '1.54.1' } });
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({ cwd, argv: ['roku', 'dev', 'device'], flags: { nonInteractive: true }, env: {} });
    expect(plan.actions.find(action => action.type === 'hsc')?.command).toBe('node_modules/@tantawowa/hsc/bin/hsc.cjs');
    expect(plan.actions.findIndex(action => action.type === 'compiler:install')).toBeLessThan(plan.actions.findIndex(action => action.type === 'hsc'));
  });

  it('rejects output roots that traverse outside the project', async () => {
    const { createBuildPlan } = await import('./planner');

    expect(() => createBuildPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { outputRoot: '../parallel-roku', nonInteractive: true },
      env: {},
    })).toThrow('--output-root must be a safe project-relative directory');
    expect(() => createBuildPlan({
      cwd,
      argv: ['browser', 'dev', 'emulator'],
      flags: { outputRoot: '/tmp/parallel-web', nonInteractive: true },
      env: {},
    })).toThrow('--output-root must be a safe project-relative directory');
  });

  it('plans an isolated browser bundle without changing the legacy browser build', async () => {
    const { createBuildPlan } = await import('./planner');
    const legacy = createBuildPlan({
      cwd,
      argv: ['browser', 'dev', 'emulator'],
      flags: { nonInteractive: true },
      env: {},
    });
    const isolated = createBuildPlan({
      cwd,
      argv: ['browser', 'dev', 'emulator'],
      flags: {
        outputRoot: '.hosanna-tools/build/parallel/web',
        nonInteractive: true,
      },
      env: {},
    });

    expect(legacy.actions.map(action => action.type)).toEqual(['build-config:resolve']);
    expect(legacy.actions[0]?.options).toMatchObject({ out: 'assets/meta/build-config.json' });
    expect(legacy.resolved).not.toHaveProperty('isolation');
    expect(isolated.resolved.isolation).toEqual({
      outputRoot: '.hosanna-tools/build/parallel/web',
      buildConfig: '.hosanna-tools/build/parallel/web/web-input/assets/meta/build-config.json',
      appConfigGeneratedDir: '.hosanna-tools/build/parallel/web/app-config/generated',
      appConfigBundleOutputDir: '.hosanna-tools/build/parallel/web/asset-bundles',
      appConfigStageLedgerDir: '.hosanna-tools/build/parallel/web/app-config/staging',
      webAssetsRoot: '.hosanna-tools/build/parallel/web/web-input/assets',
      webOutDir: '.hosanna-tools/build/parallel/web/web-dist',
      webCacheDir: '.hosanna-tools/build/parallel/web/vite-cache',
    });
    expect(isolated.actions.map(action => action.type)).toEqual([
      'clean-output-root',
      'web:stage-assets',
      'build-config:resolve',
      'web:bundle',
    ]);
    expect(() => createBuildPlan({
      cwd,
      argv: ['browser', 'dev', 'emulator'],
      flags: {
        outputRoot: '.hosanna-tools/build/parallel/custom-web',
        buildCmd: 'npm run custom-build',
        nonInteractive: true,
      },
      env: {},
    })).toThrow('--output-root cannot be combined with --build-cmd');
  });

  it('declares disjoint write sets for isolated Roku dev and prod plans', async () => {
    const { createBuildPlan } = await import('./planner');
    const create = (env: 'dev' | 'prod') => createBuildPlan({
      cwd,
      argv: ['roku', env, 'device'],
      flags: {
        outputRoot: `.hosanna-tools/build/parallel/roku-${env}`,
        nonInteractive: true,
      },
      env: {},
    });
    const dev = create('dev');
    const prod = create('prod');
    const paths = (plan: typeof dev) => Object.values(plan.resolved.isolation ?? {})
      .filter((value): value is string => typeof value === 'string');
    const devPaths = paths(dev);
    const prodPaths = paths(prod);

    expect(devPaths.every(value => value.startsWith('.hosanna-tools/build/parallel/roku-dev'))).toBe(true);
    expect(prodPaths.every(value => value.startsWith('.hosanna-tools/build/parallel/roku-prod'))).toBe(true);
    expect(devPaths.filter(value => prodPaths.includes(value))).toEqual([]);
    expect(JSON.stringify(dev.actions)).not.toContain('roku-prod');
    expect(JSON.stringify(prod.actions)).not.toContain('roku-dev');
  });

  it('includes every isolated write path in serializable dry-run JSON', async () => {
    const { createBuildPlan } = await import('./planner');
    const plan = createBuildPlan({
      cwd,
      argv: ['browser', 'prod', 'emulator'],
      flags: {
        outputRoot: '.hosanna-tools/build/parallel/web-prod',
        nonInteractive: true,
        dryRun: true,
        format: 'json',
      },
      env: {},
    });

    const dryRun = JSON.parse(JSON.stringify(plan));
    expect(dryRun.resolved.isolation).toEqual({
      outputRoot: '.hosanna-tools/build/parallel/web-prod',
      buildConfig: '.hosanna-tools/build/parallel/web-prod/web-input/assets/meta/build-config.json',
      appConfigGeneratedDir: '.hosanna-tools/build/parallel/web-prod/app-config/generated',
      appConfigBundleOutputDir: '.hosanna-tools/build/parallel/web-prod/asset-bundles',
      appConfigStageLedgerDir: '.hosanna-tools/build/parallel/web-prod/app-config/staging',
      webAssetsRoot: '.hosanna-tools/build/parallel/web-prod/web-input/assets',
      webOutDir: '.hosanna-tools/build/parallel/web-prod/web-dist',
      webCacheDir: '.hosanna-tools/build/parallel/web-prod/vite-cache',
    });
    expect(dryRun.shellPreview).toContain(
      'app-local vite build --config vite.config.ts --outDir .hosanna-tools/build/parallel/web-prod/web-dist',
    );
  });

  it('skips Roku build actions when --no-build is set', async () => {
    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { noBuild: true, sourceRoot: 'platforms/roku/src', nonInteractive: true },
      env: { ROKU_IP: '192.0.2.44' },
    });

    expect(plan.actions.map(action => action.type)).toEqual([
      'resolve-roku-device',
      'roku:run',
    ]);
    expect(plan.shellPreview).toEqual([
      'resolve Roku device 192.0.2.44',
      'hst roku:run --source-root platforms/roku/src --log-output',
    ]);
  });

  it('includes Roku deploy timeout in run plans', async () => {
    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: {
        noBuild: true,
        sourceRoot: 'platforms/roku/src',
        deployTimeoutMs: 120_000,
        nonInteractive: true,
      },
      env: { ROKU_IP: '192.0.2.44' },
    });

    expect(plan.resolved.deployTimeoutMs).toBe(120_000);
    expect(plan.shellPreview).toEqual([
      'resolve Roku device 192.0.2.44',
      'hst roku:run --source-root platforms/roku/src --deploy-timeout-ms 120000 --log-output',
    ]);
    expect(plan.actions.at(-1)).toMatchObject({
      type: 'roku:run',
      options: { deployTimeoutMs: 120_000 },
    });
  });

  it('requires explicit opt-in before planning prod profiles', async () => {
    const { createRunPlan } = await import('./planner');

    expect(() => createRunPlan({
      cwd,
      argv: ['web', 'prod', 'browser'],
      flags: { profile: 'studio', nonInteractive: true },
      env: {},
    })).toThrow('Refusing to apply profile "studio" to prod without --allow-profile-in-prod');

    expect(createRunPlan({
      cwd,
      argv: ['web', 'prod', 'browser'],
      flags: { profile: 'studio', allowProfileInProd: true, nonInteractive: true },
      env: {},
    }).resolved.profile).toBe('studio');
  });

  it('keeps secret values out of dry-run JSON', async () => {
    const { createRunPlan } = await import('./planner');
    const plan = createRunPlan({
      cwd,
      argv: ['roku', 'dev', 'device'],
      flags: { nonInteractive: true },
      env: {
        ROKU_IP: '192.0.2.44',
        ROKU_DEVPASSWORD: 'super-secret-password',
      },
    });

    expect(plan.resolved.deviceSelector).toBe('192.0.2.44');
    expect(JSON.stringify(plan)).not.toContain('super-secret-password');
    expect(JSON.stringify(plan)).not.toContain('ROKU_DEVPASSWORD');
  });
});
