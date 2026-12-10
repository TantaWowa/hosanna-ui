import AdmZip from 'adm-zip';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn(async (url: string) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: { get: (name: string) => name === 'etag' ? '"fixture-font"' : null },
  arrayBuffer: async () => Buffer.from(`downloaded:${url}`),
})));

vi.mock('node-fetch', () => ({ default: fetchMock }));

import { cleanAppConfigCompiler, compileAppConfig } from './app-config-compiler';

const tempDirs: string[] = [];

afterEach(() => {
  fetchMock.mockClear();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('AppConfig compiler', () => {
  it('materializes fonts and shapes into a generated package and required bundle', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'assets', 'fonts'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'fonts', 'local.ttf'), 'local-font');
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: {
        fonts: {
          legacy: 'LargeBold,40',
          embedded: { uri: 'pkg:/assets/fonts/local.ttf', size: 20 },
          localBundle: { uri: 'pkg:/assets/fonts/local.ttf', size: 22, delivery: 'bundled' },
          httpBundle: { uri: 'http://cdn.example.com/body.ttf', size: 24, delivery: 'bundled' },
          httpsBundle: { uri: 'https://cdn.example.com/title.otf', size: 26, delivery: 'bundled' },
        },
        shapes: {
          runtime: { fillColor: '#ffffffff', cornerRadius: 12, delivery: 'runtime' },
          embedded: { fillColor: '#ffffffff', cornerRadius: 12, delivery: 'embedded' },
          bundled: { fillColor: '#ffffffff', cornerRadius: 12, delivery: 'bundled' },
        },
      },
    }));

    const first = await compileAppConfig({
      cwd,
      expression: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
    });
    const config = first.config as any;

    expect(config.theme.fonts.legacy).toBe('LargeBold,40');
    expect(config.theme.fonts.embedded).toEqual({ uri: 'pkg:/assets/fonts/local.ttf', size: 20 });
    expect(config.theme.fonts.localBundle.uri).toMatch(/^cachefs:\/hosanna-assets\/fixture-theme\/fonts\//);
    expect(config.theme.fonts.httpBundle.uri).toMatch(/^cachefs:\/hosanna-assets\/fixture-theme\/fonts\//);
    expect(config.theme.fonts.httpsBundle.uri).toMatch(/^cachefs:\/hosanna-assets\/fixture-theme\/fonts\//);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(config.theme.compiledShapes.runtime).toBeUndefined();
    expect(config.theme.compiledShapes.embedded.uri).toMatch(/^pkg:\/assets\/generated\/shapes\//);
    expect(config.theme.compiledShapes.bundled.uri).toMatch(/^cachefs:\/hosanna-assets\/fixture-theme\/shapes\//);
    expect(config.assetBundles.compiledTheme.assets.every((asset: any) => asset.required === true)).toBe(true);
    expect(fs.existsSync(first.outputFile)).toBe(true);
    expect(fs.existsSync(first.bundleManifestFile)).toBe(true);

    const second = await compileAppConfig({ cwd, expression: 'tv', platform: 'roku', bundleId: 'fixture-theme' });
    expect(second.writtenFiles).toHaveLength(0);
    expect(second.unchangedFiles.length).toBeGreaterThan(0);
    expect(second.bundle.version).toBe(first.bundle.version);
    expect(fetchMock).toHaveBeenLastCalledWith('https://cdn.example.com/title.otf', {
      headers: { 'If-None-Match': '"fixture-font"' },
    });
  });

  it('applies build-level font delivery defaults while preserving entry overrides and legacy strings', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-font-default-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'assets', 'fonts'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'fonts', 'local.ttf'), 'local-font');
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: {
        fonts: {
          legacy: 'LargeBold,40',
          inherited: { uri: 'pkg:/assets/fonts/local.ttf', size: 20 },
          embedded: { uri: 'pkg:/assets/fonts/local.ttf', size: 22, delivery: 'embedded' },
        },
      },
    }));

    const result = await compileAppConfig({
      cwd,
      expression: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
      fontDelivery: 'bundled',
    });

    expect((result.config as any).theme.fonts.legacy).toBe('LargeBold,40');
    expect((result.config as any).theme.fonts.inherited).toMatchObject({
      delivery: 'bundled',
      uri: expect.stringMatching(/^cachefs:\/hosanna-assets\/fixture-theme\/fonts\//),
    });
    expect((result.config as any).theme.fonts.embedded).toEqual({
      uri: 'pkg:/assets/fonts/local.ttf',
      size: 22,
      delivery: 'embedded',
    });
  });

  it('bundles legacy URI font strings into compLib while preserving sizes, system fonts, and cache references', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-complib-legacy-font-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets/fonts'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}');
    const fontFile = path.join(cwd, 'assets/fonts/body.ttf');
    const fontBytes = Buffer.from([0, 1, 0, 0, 255, 42]);
    fs.writeFileSync(fontFile, fontBytes);
    fs.writeFileSync(path.join(cwd, 'app.config.tv.json'), JSON.stringify({ theme: { fonts: {
      small: 'pkg:/assets/fonts/body.ttf, 18',
      large: 'pkg:/assets/fonts/body.ttf,32',
      remote: 'https://cdn.example.com/title.otf, 40',
      system: 'LargeBold,40',
      alias: '~theme.fonts.small',
      cached: 'cachefs:/other/font.ttf, 20',
    } } }));
    const options = { cwd, input: path.join(cwd, 'app.config.tv.json'), bundleId: 'default', bundleOutputFormat: 'compLib' as const };
    const embedded = await compileAppConfig(options);
    expect((embedded.config as any).theme.fonts.small).toBe('pkg:/assets/fonts/body.ttf, 18');
    expect(embedded.bundle.assets).toHaveLength(0);

    const bundled = await compileAppConfig({ ...options, fontDelivery: 'bundled' });
    const fonts = (bundled.config as any).theme.fonts;
    expect(fonts.small).toMatch(/^cachefs:\/hosanna-assets\/default\/fonts\/.+\.ttf, 18$/);
    expect(fonts.large).toBe(fonts.small.replace(', 18', ',32'));
    expect(fonts.remote).toMatch(/^cachefs:\/hosanna-assets\/default\/fonts\/.+\.otf, 40$/);
    expect(fonts.system).toBe('LargeBold,40');
    expect(fonts.alias).toBe('~theme.fonts.small');
    expect(fonts.cached).toBe('cachefs:/other/font.ttf, 20');
    expect(bundled.bundle.assets).toHaveLength(2);
    const zip = new AdmZip(path.join(bundled.bundleDir, 'library.zip'));
    const localAsset = bundled.bundle.assets.find(asset => asset.fileName?.endsWith('.ttf'))!;
    expect(zip.readFile(localAsset.fileName!)).toEqual(fontBytes);
    expect(localAsset.size).toBe(fontBytes.length);
    expect(localAsset.crc32).toBe(zip.getEntry(localAsset.fileName!)!.header.crc | 0);
    expect(fs.existsSync(path.join(bundled.bundleDir, localAsset.fileName!))).toBe(false);
    expect(bundled.dependencyFiles).toContain(fontFile);
    fs.writeFileSync(fontFile, 'changed-font');
    const changed = await compileAppConfig({ ...options, fontDelivery: 'bundled' });
    expect(changed.bundle.version).not.toBe(bundled.bundle.version);
    fs.unlinkSync(fontFile);
    await expect(compileAppConfig({ ...options, fontDelivery: 'bundled' })).rejects.toThrow('Bundled font source not found');
  });

  it('reuses shape artifacts incrementally and supports explicit rebuilds', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-incremental-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: {
        shapes: {
          panel: { fillColor: '#112233ff', cornerRadius: 12 },
        },
      },
    }));

    const options = {
      cwd,
      input: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
      shapeDelivery: 'bundled' as const,
    };
    const first = await compileAppConfig(options);
    const second = await compileAppConfig(options);
    const rebuilt = await compileAppConfig({ ...options, rebuild: true });

    expect(first.renderedShapeAssetCount).toBe(1);
    expect(second.renderedShapeAssetCount).toBe(0);
    expect(second.reusedShapeAssetCount).toBe(1);
    expect(rebuilt.renderedShapeAssetCount).toBe(1);
    expect(rebuilt.reusedShapeAssetCount).toBe(0);
  });

  it('includes bundleRevision in the device cache version without changing asset names', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-revision-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: { shapes: { panel: { fillColor: '#112233ff', cornerRadius: 12 } } },
    }));
    const options = {
      cwd,
      expression: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
      shapeDelivery: 'bundled' as const,
    };

    const first = await compileAppConfig({ ...options, bundleRevision: '1' });
    const second = await compileAppConfig({ ...options, bundleRevision: '2' });

    expect(second.bundle.version).not.toBe(first.bundle.version);
    expect(second.bundle.assets.map(asset => asset.key)).toEqual(first.bundle.assets.map(asset => asset.key));
  });

  it('precompiles scoped static images, masks, JSON, and media with content-addressed versions', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-static-asset-bundles-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'bundle-inputs', 'lumen', 'images'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'bundle-inputs', 'lumen', 'content'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({ theme: {} }));
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'lumen', 'images', 'hero.png'), 'hero-v1');
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'lumen', 'images', 'mask.png'), 'mask-v1');
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'lumen', 'content', 'catalog.json'), '{"items":[]}');
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'manifest.json'), JSON.stringify({
      schemaVersion: 1,
      bundles: [
        {
          bundleId: 'lumen-home',
          cacheBundleId: 'lumen-shared',
          sourceDir: 'lumen',
          assets: [
            'content/catalog.json',
            'images/hero.png',
            { source: 'images/mask.png', key: 'masks/home', fileName: 'masks/home.png' },
          ],
        },
        {
          bundleId: 'lumen-details',
          cacheBundleId: 'lumen-shared',
          sourceDir: 'lumen',
          assetsFile: 'details-assets.json',
        },
      ],
    }));
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'details-assets.json'), JSON.stringify({
      assets: [{
        key: 'images/hero.png',
        url: '/legacy/location/hero.png',
        fileName: 'images/hero.png',
        required: true,
      }],
    }));
    const options = {
      cwd,
      expression: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
      staticBundleManifest: 'bundle-inputs/manifest.json',
    };

    const first = await compileAppConfig(options);
    expect(first.staticBundles).toHaveLength(2);
    expect(first.staticBundles.map(bundle => bundle.bundleId)).toEqual(['lumen-details', 'lumen-home']);
    expect(first.staticBundles.every(bundle => bundle.version.startsWith('sha256:'))).toBe(true);
    expect(new Set(first.staticBundles.map(bundle => bundle.version)).size).toBe(1);
    expect(fs.readFileSync(path.join(cwd, 'public', 'asset-bundles', 'lumen-shared', 'images', 'hero.png'), 'utf8')).toBe('hero-v1');
    expect(fs.existsSync(path.join(cwd, 'public', 'asset-bundles', 'lumen-shared', 'masks', 'home.png'))).toBe(true);
    const homeDescriptor = JSON.parse(fs.readFileSync(
      path.join(cwd, 'public', 'asset-bundles', 'lumen-home', 'asset-bundle.json'),
      'utf8',
    ));
    expect(homeDescriptor).toMatchObject({
      bundleId: 'lumen-home',
      cacheBundleId: 'lumen-shared',
      version: expect.stringMatching(/^sha256:/),
    });
    expect(homeDescriptor.assets).toContainEqual({
      key: 'masks/home',
      url: '/asset-bundles/lumen-shared/masks/home.png',
      fileName: 'masks/home.png',
      required: true,
    });

    const second = await compileAppConfig(options);
    expect(second.writtenFiles).toHaveLength(0);
    expect(second.staticBundles).toEqual(first.staticBundles);

    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'lumen', 'images', 'mask.png'), 'mask-v2');
    const changed = await compileAppConfig(options);
    expect(changed.staticBundles.find(bundle => bundle.bundleId === 'lumen-home')?.version)
      .not.toBe(first.staticBundles.find(bundle => bundle.bundleId === 'lumen-home')?.version);
    expect(changed.staticBundles.find(bundle => bundle.bundleId === 'lumen-details')?.version)
      .not.toBe(first.staticBundles.find(bundle => bundle.bundleId === 'lumen-details')?.version);
    expect(fs.readFileSync(path.join(cwd, 'public', 'asset-bundles', 'lumen-shared', 'masks', 'home.png'), 'utf8')).toBe('mask-v2');
  });

  it('keeps static bundle output deterministic when manifest and asset order changes', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-static-asset-order-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'bundle-inputs', 'shared'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({ theme: {} }));
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'shared', 'alpha.json'), '{"alpha":true}');
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'shared', 'zeta.png'), 'zeta');
    const manifestFile = path.join(cwd, 'bundle-inputs', 'manifest.json');
    const alphaBundle = {
      bundleId: 'alpha-screen',
      cacheBundleId: 'shared-cache',
      sourceDir: 'shared',
      assets: ['alpha.json'],
    };
    const zetaBundle = {
      bundleId: 'zeta-screen',
      cacheBundleId: 'shared-cache',
      sourceDir: 'shared',
      assets: ['zeta.png', 'alpha.json'],
    };
    fs.writeFileSync(manifestFile, JSON.stringify({
      schemaVersion: 1,
      bundles: [zetaBundle, alphaBundle],
    }));
    const options = {
      cwd,
      expression: 'tv',
      platform: 'roku',
      staticBundleManifest: 'bundle-inputs/manifest.json',
    };

    const first = await compileAppConfig(options);
    fs.writeFileSync(manifestFile, JSON.stringify({
      schemaVersion: 1,
      bundles: [alphaBundle, { ...zetaBundle, assets: [...zetaBundle.assets].reverse() }],
    }));
    const second = await compileAppConfig(options);

    expect(second.staticBundles).toEqual(first.staticBundles);
    expect(second.writtenFiles).toHaveLength(0);
  });

  it.each(['..', 'foo/..', 'foo/../bar'])(
    'rejects parent-directory segments in static bundle output path %s',
    async fileName => {
      const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-static-asset-path-'));
      tempDirs.push(cwd);
      fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
      fs.mkdirSync(path.join(cwd, 'bundle-inputs', 'files'), { recursive: true });
      fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
      fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({ theme: {} }));
      fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'files', 'asset.txt'), 'asset');
      fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'manifest.json'), JSON.stringify({
        schemaVersion: 1,
        bundles: [{
          bundleId: 'sample',
          sourceDir: 'files',
          assets: [{ source: 'asset.txt', fileName }],
        }],
      }));

      await expect(compileAppConfig({
        cwd,
        expression: 'tv',
        platform: 'roku',
        staticBundleManifest: 'bundle-inputs/manifest.json',
      })).rejects.toThrow(/sample fileName must be a safe project-relative path/);
      expect(fs.existsSync(path.join(cwd, 'src-generated', 'app-config', 'roku', 'tv', 'package'))).toBe(false);
      expect(fs.existsSync(path.join(cwd, 'public', 'asset-bundles'))).toBe(false);
    },
  );

  it('preserves prior compiler output when required static assets are missing', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-static-asset-failure-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'bundle-inputs', 'files'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    const appConfigFile = path.join(cwd, 'assets', 'meta', 'app.config.tv.json');
    fs.writeFileSync(appConfigFile, JSON.stringify({ theme: {} }));
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'files', 'required.jpg'), 'required');
    const manifestFile = path.join(cwd, 'bundle-inputs', 'manifest.json');
    fs.writeFileSync(manifestFile, JSON.stringify({
      schemaVersion: 1,
      bundles: [{
        bundleId: 'sample',
        sourceDir: 'files',
        assets: ['required.jpg', { source: 'optional.jpg', required: false }],
      }],
    }));
    const options = {
      cwd,
      expression: 'tv',
      platform: 'roku',
      staticBundleManifest: 'bundle-inputs/manifest.json',
    };
    const first = await compileAppConfig(options);
    const published = path.join(cwd, 'public', 'asset-bundles', 'sample', 'required.jpg');
    const descriptor = path.join(cwd, 'public', 'asset-bundles', 'sample', 'asset-bundle.json');
    expect(fs.existsSync(published)).toBe(true);
    expect(fs.existsSync(descriptor)).toBe(true);
    const previousOutputs = new Map(
      [first.outputFile, first.bundleManifestFile, published, descriptor]
        .map(file => [file, fs.readFileSync(file)] as const),
    );

    fs.writeFileSync(appConfigFile, JSON.stringify({ theme: { changedAfterSuccessfulCompile: true } }));
    fs.rmSync(path.join(cwd, 'bundle-inputs', 'files', 'required.jpg'));
    fs.writeFileSync(manifestFile, JSON.stringify({
      schemaVersion: 1,
      bundles: [{ bundleId: 'sample', sourceDir: 'files', assets: ['required.jpg'] }],
    }));
    await expect(compileAppConfig({ ...options, bundleRevision: 'next' })).rejects.toThrow(
      /Required static asset-bundle source not found for sample: .*required\.jpg/,
    );
    for (const [file, contents] of previousOutputs) {
      expect(fs.readFileSync(file)).toEqual(contents);
    }

    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'files', 'required.jpg'), 'required');
    fs.writeFileSync(manifestFile, JSON.stringify({
      schemaVersion: 1,
      bundles: [{ bundleId: 'sample', sourceDir: 'files', assets: [] }],
    }));
    const rebuilt = await compileAppConfig({ ...options, bundleRevision: 'next' });
    expect(rebuilt.staticBundles).toHaveLength(1);
    expect(fs.existsSync(descriptor)).toBe(true);
    expect(fs.existsSync(published)).toBe(false);
  });

  it('cleans the selected compiler package, bundle, cache, and active pointer', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-clean-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: { shapes: { panel: { fillColor: '#112233ff', cornerRadius: 12 } } },
    }));
    fs.mkdirSync(path.join(cwd, 'bundle-inputs'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'asset.txt'), 'asset');
    fs.writeFileSync(path.join(cwd, 'bundle-inputs', 'manifest.json'), JSON.stringify({
      schemaVersion: 1,
      bundles: [{ bundleId: 'static-fixture', sourceDir: '.', assets: ['asset.txt'] }],
    }));
    const options = {
      cwd,
      input: 'tv',
      platform: 'roku',
      bundleId: 'fixture-theme',
      shapeDelivery: 'bundled' as const,
      staticBundleManifest: 'bundle-inputs/manifest.json',
    };
    const result = await compileAppConfig(options);
    const pointer = path.join(cwd, 'src-generated', 'app-config', '.active-package.json');
    const cacheDir = path.join(cwd, 'src-generated', 'app-config', '.asset-cache');
    expect(fs.existsSync(result.packageDir)).toBe(true);
    expect(fs.existsSync(result.bundleDir)).toBe(true);
    expect(fs.existsSync(cacheDir)).toBe(true);
    expect(fs.existsSync(pointer)).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'public', 'asset-bundles', 'static-fixture', 'asset.txt'))).toBe(true);

    const cleaned = cleanAppConfigCompiler(options);

    expect(cleaned.removed).toEqual(expect.arrayContaining([result.packageDir, result.bundleDir, cacheDir, pointer]));
    expect(fs.existsSync(result.packageDir)).toBe(false);
    expect(fs.existsSync(result.bundleDir)).toBe(false);
    expect(fs.existsSync(cacheDir)).toBe(false);
    expect(fs.existsSync(pointer)).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'public', 'asset-bundles', 'static-fixture', 'asset.txt'))).toBe(false);
  });

  it('keeps compiler state beneath an explicit generated directory', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-config-isolated-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'assets', 'meta'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'fixture-app' }));
    fs.writeFileSync(path.join(cwd, 'assets', 'meta', 'app.config.tv.json'), JSON.stringify({
      theme: {
        fonts: {
          remote: { uri: 'https://cdn.example.com/title.otf', size: 26, delivery: 'bundled' },
        },
        shapes: {
          panel: { fillColor: '#112233ff', cornerRadius: 12, delivery: 'bundled' },
        },
      },
    }));
    const generatedDir = '.hosanna-tools/build/roku-dev/app-config/generated';
    const bundleOutputDir = '.hosanna-tools/build/roku-dev/asset-bundles';

    const result = await compileAppConfig({
      cwd,
      input: 'tv',
      platform: 'roku',
      generatedDir,
      bundleOutputDir,
    });

    const stateRoot = path.join(cwd, generatedDir);
    expect(result.packageDir).toBe(path.join(stateRoot, 'package'));
    expect(result.bundleDir.startsWith(path.join(cwd, bundleOutputDir))).toBe(true);
    expect(fs.existsSync(path.join(stateRoot, '.asset-cache'))).toBe(true);
    expect(fs.existsSync(path.join(stateRoot, '.http-cache'))).toBe(true);
    expect(fs.existsSync(path.join(stateRoot, '.active-package.json'))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'src-generated/app-config'))).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'public/asset-bundles'))).toBe(false);

    const cleaned = cleanAppConfigCompiler({
      cwd,
      input: 'tv',
      platform: 'roku',
      generatedDir,
      bundleOutputDir,
    });
    expect(cleaned.removed).toEqual(expect.arrayContaining([
      result.packageDir,
      result.bundleDir,
      path.join(stateRoot, '.asset-cache'),
      path.join(stateRoot, '.http-cache'),
      path.join(stateRoot, '.active-package.json'),
    ]));
  });
});

  it('generates deterministic compLib delivery with exact image/font bytes and no loose payload files', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-complib-'));
    tempDirs.push(cwd);
    fs.mkdirSync(path.join(cwd, 'fixtures'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}');
    fs.writeFileSync(path.join(cwd, 'app.config.tv.json'), '{"theme":{}}');
    fs.writeFileSync(path.join(cwd, 'fixtures', 'image.png'), Buffer.from([0, 255, 128, 42, 0]));
    fs.writeFileSync(path.join(cwd, 'fixtures', 'font.ttf'), 'font-payload');
    fs.writeFileSync(path.join(cwd, 'bundles.json'), JSON.stringify({ schemaVersion: 1, bundles: [{
      bundleId: 'proof', sourceDir: 'fixtures', outputFormat: 'compLib', assets: ['image.png', 'font.ttf'],
    }] }));
    const options = { cwd, input: path.join(cwd, 'app.config.tv.json'), expression: 'tv', staticBundleManifest: 'bundles.json' };
    const first = await compileAppConfig(options);
    const bundle = first.staticBundles[0];
    expect(bundle.compLib).toMatchObject({ uri: '/asset-bundles/proof/library.zip', libraryName: expect.stringMatching(/^HsAssets/) });
    const output = path.join(cwd, 'public/asset-bundles/proof');
    const bytes = fs.readFileSync(path.join(output, 'library.zip'));
    const entries = new AdmZip(bytes).getEntries();
    const contents = new Map(entries.map(entry => [entry.entryName, entry.getData()]));
    expect(contents.get('image.png')).toEqual(fs.readFileSync(path.join(cwd, 'fixtures/image.png')));
    expect(contents.get('font.ttf')?.toString()).toBe('font-payload');
    expect(contents.get('manifest')?.toString()).toContain(`sg_component_libs_provided=${bundle.compLib!.libraryName}`);
    expect(contents.get('components/ExtractAssets.xml')?.toString()).toContain('extends="Task"');
    expect(contents.get('components/ExtractAssets.brs')?.toString()).toContain('libpkg:/');
    expect(JSON.parse(contents.get('hosanna-assets.json')!.toString()).version).toBe(bundle.version);
    expect(bundle.assets.every(asset => typeof asset.size === 'number' && typeof asset.crc32 === 'number')).toBe(true);
    expect(bundle.assets.find(asset => asset.fileName === 'image.png')?.crc32).toBe(-1770445244);
    expect(fs.existsSync(path.join(output, 'image.png'))).toBe(false);
    expect(fs.existsSync(path.join(first.packageDir, 'fixtures/font.ttf'))).toBe(false);
    await compileAppConfig(options);
    expect(fs.readFileSync(path.join(output, 'library.zip'))).toEqual(bytes);
    const changed = await compileAppConfig({ ...options, bundleRevision: 'v2' });
    expect(changed.staticBundles[0].version).not.toBe(bundle.version);
  });
