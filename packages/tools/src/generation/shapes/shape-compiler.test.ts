import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileShapes } from './shape-compiler';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('shape compiler', () => {
  it.each([44, 80, 81, 100])('compiles a %ipx pill at its exact height and shares it across widths', async (height) => {
    const recipe = { cornerRadius: 'pill' as const, height, strokeWidth: 2, strokeColor: '#FFFFFF', fillColor: '#41414166' };
    const result = await compileShapes({
      bundleId: 'pill-sizing', defaultDelivery: 'bundled',
      shapes: { square: { ...recipe, width: height }, wide: { ...recipe, width: 1720 } },
    });
    expect(result.compiledShapes.square.uri).toBe(result.compiledShapes.wide.uri);
    expect(result.generatedAssets).toHaveLength(1);
    const { data, info } = await sharp(result.generatedAssets[0].buffer).raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(height + 2);
    expect(info.height).toBe(height + 2);
    const stretchRows = Array.from({ length: height }, (_, y) => y)
      .filter(y => data[((y + 1) * info.width) * 4 + 3] === 255);
    expect(stretchRows).toEqual([Math.ceil((height - 1) / 2)]);
    const edgeAlphas = new Set<number>();
    for (let y = 1; y <= height; y++) {
      for (let x = 1; x <= height; x++) {
        const alpha = data[(y * info.width + x) * 4 + 3];
        if (alpha > 0 && alpha < 255) edgeAlphas.add(alpha);
      }
    }
    expect(edgeAlphas.size).toBeGreaterThan(8);
    expect(result.compiledShapes.square.sizeOffset).toEqual([0, 0]);
    expect(result.compiledShapes.square.translationOffset.every(value => value === 0)).toBe(true);
  });

  it.each(['embedded', 'bundled'] as const)('smooths curved %s shape edges while preserving crisp guide pixels', async (delivery) => {
    const result = await compileShapes({
      bundleId: 'theme',
      shapes: { logo: { delivery, fillColor: '#FFFFFF00', cornerRadius: 24, strokeColor: '#FFFFFF', strokeWidth: 2 } },
    });
    const { data, info } = await sharp(result.generatedAssets[0].buffer).raw().toBuffer({ resolveWithObject: true });
    const edgeAlphas = new Set<number>();
    for (let y = 1; y <= 24; y++) {
      for (let x = 1; x <= 24; x++) {
        const alpha = data[(y * info.width + x) * 4 + 3];
        if (alpha > 0 && alpha < 255) edgeAlphas.add(alpha);
      }
    }
    expect(edgeAlphas.size).toBeGreaterThan(8);
    for (let x = 0; x < info.width; x++) {
      expect([0, 255]).toContain(data[x * 4 + 3]);
      expect([0, 255]).toContain(data[((info.height - 1) * info.width + x) * 4 + 3]);
    }
  });

  it.each(['embedded', 'bundled'] as const)('preserves a transparent logo inside a %s border', async (delivery) => {
    const result = await compileShapes({
      bundleId: 'theme',
      shapes: {
        logoBorder: { delivery, fillColor: '#FFFFFF00', cornerRadius: 24, strokeColor: '#FFFFFF', strokeWidth: 2 },
      },
    });
    const { data, info } = await sharp(result.generatedAssets[0].buffer).raw().toBuffer({ resolveWithObject: true });
    const centre = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
    const border = (Math.floor(info.height / 2) * info.width + 1) * 4;
    expect(data[centre + 3]).toBe(0);
    expect(Array.from(data.subarray(border, border + 4))).toEqual([255, 255, 255, 255]);
  });

  it('keeps translucent fill independent of its opaque stroke', async () => {
    const result = await compileShapes({
      bundleId: 'theme', defaultDelivery: 'bundled',
      shapes: { border: { fillColor: '#11223380', cornerRadius: 24, strokeColor: '#FFFFFF', strokeWidth: 2 } },
    });
    const { data, info } = await sharp(result.generatedAssets[0].buffer).raw().toBuffer({ resolveWithObject: true });
    const centre = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
    expect(Array.from(data.subarray(centre, centre + 4))).toEqual([17, 34, 51, 128]);
  });

  it('renders a soft arrow-pill shadow without blurring nine-patch guides', async () => {
    const result = await compileShapes({
      bundleId: 'theme', defaultDelivery: 'bundled',
      shapes: {
        arrow: { fillColor: '#FFFFFFFF', cornerRadius: 28, shadows: [{ x: 0, y: 8, blur: 14, spread: 0, color: '#1C31484D' }] },
      },
    });
    const { data, info } = await sharp(result.generatedAssets[0].buffer).raw().toBuffer({ resolveWithObject: true });
    const centreX = Math.floor(info.width / 2);
    const bottomShadow = Array.from({ length: 13 }, (_, index) => data[((info.height - 2 - index) * info.width + centreX) * 4 + 3]);
    expect(new Set(bottomShadow).size).toBeGreaterThan(4);
    expect(bottomShadow[0]).toBeLessThan(bottomShadow[8]);
    for (let x = 0; x < info.width; x++) {
      expect([0, 255]).toContain(data[x * 4 + 3]);
      expect([0, 255]).toContain(data[((info.height - 1) * info.width + x) * 4 + 3]);
    }
  });

  it('renders nine-patch markers, masks, and deterministic delivery URIs', async () => {
    const result = await compileShapes({
      bundleId: 'theme',
      defaultDelivery: 'runtime',
      shapes: {
        runtime: { fillColor: '#112233ff', cornerRadius: 8 },
        embedded: { fillColor: '#112233ff', cornerRadius: 8, delivery: 'embedded', width: 120, height: 60, mask: true },
        bundled: { fillColor: '#112233ff', cornerRadius: 8, delivery: 'bundled', width: 120, height: 60, mask: true },
      },
    });

    expect(result.compiledShapes.runtime).toBeUndefined();
    expect(result.compiledShapes.embedded.uri).toMatch(/^pkg:\/assets\/generated\/shapes\/.+\.9\.png$/);
    expect(result.compiledShapes.bundled.uri).toMatch(/^cachefs:\/hosanna-assets\/theme\/shapes\/.+\.9\.png$/);
    expect(result.generatedAssets).toHaveLength(2);
    expect(result.generatedAssets.every(asset => asset.deliveries.sort().join(',') === 'bundled,embedded')).toBe(true);

    const patch = result.generatedAssets.find(asset => asset.path.endsWith('.9.png'))!;
    const image = sharp(patch.buffer);
    const metadata = await image.metadata();
    const raw = await image.raw().toBuffer();
    const topBorderHasMarker = Array.from({ length: metadata.width! }, (_, x) => raw[x * 4 + 3]).some(alpha => alpha === 255);
    expect(topBorderHasMarker).toBe(true);
  });

  it('deduplicates identical generated artifacts', async () => {
    const result = await compileShapes({
      bundleId: 'theme',
      defaultDelivery: 'bundled',
      shapes: {
        first: { fillColor: '#ffffffff', cornerRadius: [4, 8, 12, 16] },
        second: { fillColor: '#ffffffff', cornerRadius: [4, 8, 12, 16] },
      },
    });
    expect(result.generatedAssets).toHaveLength(1);
    expect(result.compiledShapes.first.uri).toBe(result.compiledShapes.second.uri);
  });

  it('reuses cached render artifacts unless an explicit rebuild is requested', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-shape-cache-'));
    tempDirs.push(cacheDir);
    const options = {
      bundleId: 'theme',
      defaultDelivery: 'bundled' as const,
      cacheDir,
      shapes: {
        panel: { fillColor: '#112233ff', cornerRadius: 12 },
      },
    };

    const first = await compileShapes(options);
    expect(first.renderedAssetCount).toBe(1);
    expect(first.reusedAssetCount).toBe(0);

    const second = await compileShapes(options);
    expect(second.renderedAssetCount).toBe(0);
    expect(second.reusedAssetCount).toBe(1);
    expect(second.generatedAssets[0].contentDigest).toBe(first.generatedAssets[0].contentDigest);

    const rebuilt = await compileShapes({ ...options, rebuild: true });
    expect(rebuilt.renderedAssetCount).toBe(1);
    expect(rebuilt.reusedAssetCount).toBe(0);
    expect(rebuilt.generatedAssets[0].contentDigest).toBe(first.generatedAssets[0].contentDigest);
  });
});
