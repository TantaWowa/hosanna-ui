/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getRokuGlassRenderingMode,
  ROKU_GLASS_RENDERING_INITIAL_MODE,
  ROKU_GLASS_RENDERING_MODES,
} from './RokuGlassRenderingModes';

type JsonRecord = Record<string, any>;

function readJson(path: string): JsonRecord {
  return JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8')) as JsonRecord;
}

function mergeConfig(parent: JsonRecord, child: JsonRecord): JsonRecord {
  const merged: JsonRecord = { ...parent };
  for (const [key, value] of Object.entries(child)) {
    if (key === '$extendFile') {
      continue;
    }
    const parentValue = merged[key];
    if (
      value !== null &&
      !Array.isArray(value) &&
      typeof value === 'object' &&
      parentValue !== null &&
      !Array.isArray(parentValue) &&
      typeof parentValue === 'object'
    ) {
      merged[key] = mergeConfig(parentValue as JsonRecord, value as JsonRecord);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function loadBrowserConfig(): JsonRecord {
  return mergeConfig(
    readJson('assets/meta/app.config.json'),
    readJson('assets/meta/app.config.tv.json')
  );
}

function loadRokuConfig(): JsonRecord {
  return mergeConfig(
    loadBrowserConfig(),
    readJson('assets/meta/app.config.roku.json')
  );
}

describe('RokuGlassRenderingRig configuration', () => {
  it('maps the three remote states to fixed, equal-size declarative surfaces', () => {
    const rokuConfig = loadRokuConfig();

    expect(ROKU_GLASS_RENDERING_MODES.map(mode => mode.id))
      .toEqual(['reference', 'live', 'safe']);
    expect(ROKU_GLASS_RENDERING_INITIAL_MODE).toBe('reference');
    expect(ROKU_GLASS_RENDERING_MODES.map(mode => mode.buttonLabel))
      .toEqual(['1 · Generated reference', '2 · Live alpha', '3 · Opaque control']);
    expect(ROKU_GLASS_RENDERING_MODES.map(mode =>
      getRokuGlassRenderingMode(mode.id).fragmentStyleKey
    )).toEqual([
      'rokuGlassRendering.surface.reference',
      'rokuGlassRendering.surface.live',
      'rokuGlassRendering.surface.safe',
    ]);
    expect(ROKU_GLASS_RENDERING_MODES.map(mode => {
      const styleParts = mode.fragmentStyleKey.split('.');
      const styleName = styleParts[styleParts.length - 1];
      const style = rokuConfig.rokuGlassRendering.surface[styleName];
      return [style.width, style.height];
    })).toEqual([[1140, 520], [1140, 520], [1140, 520]]);
  });

  it('gives each active surface a mode-specific declarative identity', () => {
    const rigSource = readFileSync(resolve(
      process.cwd(),
      'src/hosanna-ui-examples/rigs/views/RokuGlassRenderingRig.ts'
    ), 'utf8');

    expect(rigSource).toContain('id: `rokuGlassActiveSurface-${active.id}`');
    expect(ROKU_GLASS_RENDERING_MODES.map(mode =>
      `rokuGlassActiveSurface-${mode.id}`
    )).toEqual([
      'rokuGlassActiveSurface-reference',
      'rokuGlassActiveSurface-live',
      'rokuGlassActiveSurface-safe',
    ]);
  });

  it('uses the same generated reference, background and content in the browser and Roku', () => {
    const browserConfig = loadBrowserConfig();
    const rokuConfig = loadRokuConfig();
    expect(rokuConfig.rokuGlassRendering).toEqual(browserConfig.rokuGlassRendering);
    expect(rokuConfig.rokuGlassRendering.surface.reference.views.base).toEqual([
      expect.objectContaining({
        id: 'rokuGeneratedGlassSurface', subType: 'hs_shape',
        shapeStyleKey: 'rokuGlassReferenceSurface', width: 1140, height: 520,
      }),
    ]);
    expect(JSON.stringify(browserConfig)).not.toContain('nativeGlass');
  });

  it('selects TV configuration for browser emulation and the Roku variant for device builds', () => {
    const platforms = readJson('.hosanna-tools/run.json').defaults.platforms;
    expect(platforms.browser.appConfigCompiler).toEqual({ expression: 'tv' });
    expect(platforms.browser.device).toBe('rokufhd');
    expect(platforms.roku.appConfig).toBe('roku');
    expect(platforms.roku.appConfigCompiler).toEqual({
      input: 'app.config.roku.json', shapeDelivery: 'runtime', fontDelivery: 'embedded',
      bundleOutputFormat: 'compLib', bundleOutputDir: 'assets/packaged-bundles',
      assetUrlRoot: 'pkg:/assets/packaged-bundles',
    });
    expect(Object.keys(platforms).sort()).toEqual(['browser', 'roku']);
  });

  it('binds the Roku reference to the exact HST-generated bundle output', () => {
    const source = readJson('assets/meta/roku-glass-asset-source.json');
    const manifest = readJson('asset-bundles/roku-glass-rendering/asset-bundle.json');
    const rokuConfig = loadRokuConfig();
    const compiled = rokuConfig.theme.compiledShapes.rokuGlassReferenceSurface;
    const asset = manifest.assets[0];
    const png = readFileSync(resolve(
      process.cwd(),
      'asset-bundles/roku-glass-rendering',
      asset.fileName
    ));

    expect(source.theme.shapes.rokuGlassReferenceSurface).toEqual(expect.objectContaining({
      kind: 'roundRect',
      width: 1140,
      height: 520,
      delivery: 'bundled',
    }));
    expect(loadBrowserConfig().assetBundles.rokuGlassRendering).toEqual(manifest);
    expect(compiled.uri).toBe(
      `cachefs:/hosanna-assets/${manifest.bundleId}/${asset.key}`
    );
    expect(compiled.rendererContractVersion).toBe(1);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([157, 157]);
  });

  it('packages the Roku reference bundle in the channel so launch needs no asset host', () => {
    const hosted = readJson('asset-bundles/roku-glass-rendering/asset-bundle.json');
    const packaged = readJson('assets/component-libraries/roku-glass-rendering/asset-bundle.json');
    const rokuBundles = loadRokuConfig().assetBundles;
    const library = readFileSync(resolve(
      process.cwd(),
      'assets/component-libraries/roku-glass-rendering/library.zip'
    ));

    expect(rokuBundles.rokuGlassRendering).toEqual(packaged);
    expect(packaged.bundleId).toBe(hosted.bundleId);
    expect(packaged.version).toBe(hosted.version);
    expect(packaged.assets.map((asset: JsonRecord) => asset.key))
      .toEqual(hosted.assets.map((asset: JsonRecord) => asset.key));
    expect(packaged.compLib.uri)
      .toBe('pkg:/assets/component-libraries/roku-glass-rendering/library.zip');
    expect(library.subarray(0, 2).toString('latin1')).toBe('PK');
    for (const key of Object.keys(rokuBundles)) {
      for (const asset of rokuBundles[key].assets) {
        expect(asset.url.startsWith('pkg:/')).toBe(true);
      }
    }
  });

  it('keeps the opaque diagnostic path independent of alpha and generated assets', () => {
    const safeViews = loadBrowserConfig().rokuGlassRendering.surface.safe.views.base;
    const colors = safeViews
      .map((view: JsonRecord) => view.color)
      .filter((color: unknown): color is string => typeof color === 'string');

    expect(safeViews.every((view: JsonRecord) => view.subType === 'Rectangle')).toBe(true);
    expect(safeViews.some((view: JsonRecord) =>
      'uri' in view || 'shapeStyleKey' in view || 'nativeGlass' in view
    )).toBe(false);
    expect(colors.length).toBeGreaterThan(0);
    expect(colors.every((color: string) =>
      /^#[0-9A-F]{8}$/.test(color) && color.endsWith('FF')
    )).toBe(true);
  });
});
