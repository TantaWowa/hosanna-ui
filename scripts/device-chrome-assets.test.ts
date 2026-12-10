import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { DEVICE_PRESETS } from '../src/hosanna-ui/lib/device-presets';

const ASSET_DIR = join(process.cwd(), 'public/device-chrome/v1');

interface AssetContract {
  viewBox: [number, number, number, number];
  aperture: [number, number, number, number];
  deviceClass: 'tv-shared';
}

const ASSETS: Record<string, AssetContract> = {
  'tv-16x9.svg': contract([0, 0, 2000, 1190], [40, 30, 1920, 1080], 'tv-shared'),
};

const FORBIDDEN_MARKUP = [
  /<script\b/i,
  /<image\b/i,
  /<foreignObject\b/i,
  /<iframe\b/i,
  /<object\b/i,
  /<embed\b/i,
  /<a\b/i,
  /<text\b/i,
  /\bhref\s*=/i,
  /\b(?:src|data)\s*=\s*["'](?:https?:|\/\/|data:)/i,
  /url\(\s*["']?(?:https?:|\/\/|data:)/i,
  /\bon(?:click|load|error|pointer|mouse|touch|key|focus)\w*\s*=/i,
];

describe('device chrome SVG assets', () => {
  it('ships exactly the versioned original vector set', () => {
    const files = readdirSync(ASSET_DIR).filter((file) => file.endsWith('.svg')).sort();
    expect(files).toEqual(Object.keys(ASSETS).sort());
  });

  it('covers every exact/shared catalogue chrome id without browser asset duplication', () => {
    const expectedIds = new Set<string>();
    for (const preset of Object.values(DEVICE_PRESETS)) {
      if (preset.previewChromeKind === 'shared-svg') {
        expectedIds.add(`${preset.previewChromeId}.svg`);
      }
    }
    expect([...expectedIds].sort()).toEqual(Object.keys(ASSETS).sort());
    expect(expectedIds.has('browser-window.svg')).toBe(false);
  });

  for (const [file, expected] of Object.entries(ASSETS)) {
    it(`${file} preserves its exact transparent aperture contract`, () => {
      const source = readFileSync(join(ASSET_DIR, file), 'utf8');
      const svgTag = source.match(/<svg\b[^>]*>/i)?.[0];
      expect(svgTag, 'root svg element').toBeDefined();
      expect(readNumbers(svgTag!, 'viewBox')).toEqual(expected.viewBox);
      expect(readNumber(svgTag!, 'data-aperture-x')).toBe(expected.aperture[0]);
      expect(readNumber(svgTag!, 'data-aperture-y')).toBe(expected.aperture[1]);
      expect(readNumber(svgTag!, 'data-aperture-width')).toBe(expected.aperture[2]);
      expect(readNumber(svgTag!, 'data-aperture-height')).toBe(expected.aperture[3]);
      expect(readString(svgTag!, 'data-device-class')).toBe(expected.deviceClass);

      const [, , outerWidth, outerHeight] = expected.viewBox;
      const [x, y, width, height] = expected.aperture;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(outerWidth);
      expect(y + height).toBeLessThanOrEqual(outerHeight);

      const apertureTag = source.match(/<rect\b[^>]*\bid=["']aperture["'][^>]*>/i)?.[0];
      expect(apertureTag, 'named aperture marker').toBeDefined();
      expect(readNumber(apertureTag!, 'x')).toBe(x);
      expect(readNumber(apertureTag!, 'y')).toBe(y);
      expect(readNumber(apertureTag!, 'width')).toBe(width);
      expect(readNumber(apertureTag!, 'height')).toBe(height);
      expect(readString(apertureTag!, 'fill')).toBe('none');

      const visibleMarkup = source.replace(/<defs\b[\s\S]*?<\/defs>/gi, '');
      const visibleFullApertureRects = [...visibleMarkup.matchAll(/<rect\b[^>]*>/gi)]
        .map(([tag]) => tag)
        .filter((tag) => rectangleMatches(tag, expected.aperture));
      expect(visibleFullApertureRects.length).toBeGreaterThanOrEqual(1);
      expect(visibleFullApertureRects.every((tag) => readString(tag, 'fill') === 'none')).toBe(true);

      expect(source).toContain('SPDX-License-Identifier: MIT');
      expect(source).toMatch(/<g\b[^>]*data-layer=["']foreground["']/i);
      for (const forbidden of FORBIDDEN_MARKUP) {
        expect(source, forbidden.source).not.toMatch(forbidden);
      }
    });

    it(`${file} rasterizes without distorting or filling its screen aperture`, async () => {
      const source = readFileSync(join(ASSET_DIR, file));
      const { data, info } = await sharp(source)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const [, , outerWidth, outerHeight] = expected.viewBox;
      const [x, y, width, height] = expected.aperture;

      expect([info.width, info.height]).toEqual([outerWidth, outerHeight]);
      expect(readAlpha(data, info.width, x + width * 0.25, y + height * 0.5)).toBe(0);
      expect(readAlpha(data, info.width, x * 0.5, y + height * 0.5)).toBeGreaterThanOrEqual(200);

      let transparentPixels = 0;
      let sampledPixels = 0;
      const xStep = Math.max(1, Math.floor(width / 30));
      const yStep = Math.max(1, Math.floor(height / 30));
      for (let sampleY = Math.ceil(y + 2); sampleY < Math.floor(y + height - 2); sampleY += yStep) {
        for (let sampleX = Math.ceil(x + 2); sampleX < Math.floor(x + width - 2); sampleX += xStep) {
          sampledPixels += 1;
          if (readAlpha(data, info.width, sampleX, sampleY) === 0) {
            transparentPixels += 1;
          }
        }
      }
      // Rounded corners and foreground camera/notch/hinge treatments may cover
      // part of the logical rectangle, but the authored screen remains a true
      // transparent aperture rather than a painted background.
      expect(transparentPixels / sampledPixels).toBeGreaterThan(0.8);
    });
  }

  it('uses one shared, exact 16:9 TV panel', () => {
    const tvAssets = Object.entries(ASSETS).filter(([, asset]) => asset.deviceClass === 'tv-shared');
    expect(tvAssets.map(([file]) => file)).toEqual(['tv-16x9.svg']);
    const [, { aperture }] = tvAssets[0];
    expect(aperture[2] / aperture[3]).toBe(16 / 9);
  });
});

function contract(
  viewBox: [number, number, number, number],
  aperture: [number, number, number, number],
  deviceClass: AssetContract['deviceClass']
): AssetContract {
  return { viewBox, aperture, deviceClass };
}

function readString(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\b${name}=["']([^"']+)["']`, 'i'))?.[1];
}

function readNumber(tag: string, name: string): number {
  const value = Number(readString(tag, name));
  expect(Number.isFinite(value), `${name} must be numeric`).toBe(true);
  return value;
}

function readNumbers(tag: string, name: string): number[] {
  return (readString(tag, name) ?? '').trim().split(/[ ,]+/).map(Number);
}

function rectangleMatches(tag: string, expected: [number, number, number, number]): boolean {
  return readNumber(tag, 'x') === expected[0]
    && readNumber(tag, 'y') === expected[1]
    && readNumber(tag, 'width') === expected[2]
    && readNumber(tag, 'height') === expected[3];
}

function readAlpha(data: Buffer, rasterWidth: number, x: number, y: number): number {
  const pixelX = Math.floor(x);
  const pixelY = Math.floor(y);
  return data[(pixelY * rasterWidth + pixelX) * 4 + 3];
}
