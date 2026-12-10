/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  NINE_PATCH_SEAM_ASSETS,
  NINE_PATCH_SEAM_SIZE_VARIANTS,
  NinePatchSeamRigView,
} from './NinePatchSeamRig';

function flattenStructs(structs: any[]): any[] {
  const flattened: any[] = [];
  for (const struct of structs) {
    flattened.push(struct);
    if (struct._children) {
      flattened.push(...flattenStructs(struct._children));
    }
  }
  return flattened;
}

describe('NinePatchSeamRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          expression: Expression.TV,
          resolutionInfo: { width: 1920, height: 1080 },
        },
        instancePool: {
          get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
        focusManager: {
          setFocus: vi.fn(),
          focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
        },
      },
    });
  });

  it('renders the screenshot-style teal button reproduction', () => {
    const rig = new NinePatchSeamRigView() as any;
    const rendered = flattenStructs(rig.getViews());

    const buttonBackground = rendered.find((struct) => struct.state?.id === 'ninePatchSeamHeroButtonBackground');
    const microphone = rendered.find((struct) => struct.state?.id === 'ninePatchSeamHeroMicrophone');

    expect(buttonBackground?.state).toEqual(expect.objectContaining({
      imageUri: 'pkg:/assets/images/controls/button-background@res.9.png',
      color: '#0f766e',
      width: 216,
      height: 80,
    }));
    expect(microphone?.state).toEqual(expect.objectContaining({
      imageUri: 'pkg:/assets/images/icons/microphone.png',
      color: '#ffffff',
      width: 48,
      height: 48,
    }));
  });

  it('renders every nine-patch asset in every diagnostic size', () => {
    const rig = new NinePatchSeamRigView() as any;
    const rendered = flattenStructs(rig.getViews());

    for (const asset of NINE_PATCH_SEAM_ASSETS) {
      for (const variant of NINE_PATCH_SEAM_SIZE_VARIANTS) {
        const sample = rendered.find((struct) => struct.state?.id === `ninePatchSeamSample-${asset.id}-${variant.id}`);
        expect(sample?.state).toEqual(expect.objectContaining({
          imageUri: asset.uri,
          color: asset.tint,
          width: variant.width,
          height: variant.height,
        }));
      }
    }
  });

  it('renders high-contrast alpha cutaway samples for transparent corner and center checks', () => {
    const rig = new NinePatchSeamRigView() as any;
    const rendered = flattenStructs(rig.getViews());

    for (const variant of [
      { id: 'compact', width: 128, height: 92 },
      { id: 'wide', width: 272, height: 124 },
      { id: 'tall', width: 136, height: 220 },
      { id: 'odd', width: 273, height: 125 },
    ]) {
      const sample = rendered.find((struct) => struct.state?.id === `ninePatchAlphaCutawayImage-${variant.id}`);

      expect(sample?.state).toEqual(expect.objectContaining({
        imageUri: 'pkg:/assets/images/diagnostics/ninepatch-alpha-cutaway.9.png',
        color: '#14b8a6',
        width: variant.width,
        height: variant.height,
      }));
    }
  });

  it('labels asset metadata, sizes, and tint colors for visual comparison', () => {
    const rig = new NinePatchSeamRigView() as any;
    const labels = flattenStructs(rig.getViews())
      .map((struct) => struct.state?.text)
      .filter((text): text is string => typeof text === 'string');

    for (const asset of NINE_PATCH_SEAM_ASSETS) {
      expect(labels.some((text) => text.includes(asset.uri))).toBe(true);
      expect(labels.some((text) => text.includes(asset.metadata))).toBe(true);
      expect(labels.some((text) => text.includes(`tint ${asset.tint}`))).toBe(true);
    }

    for (const variant of NINE_PATCH_SEAM_SIZE_VARIANTS) {
      expect(labels.some((text) => text.includes(`${variant.width}x${variant.height}`))).toBe(true);
    }

    expect(labels.some((text) => text.includes('transparent rounded corners and center cutout'))).toBe(true);
  });

  it('has the alpha cutaway nine-patch asset available to web and native bundles', () => {
    const assetPath = path.resolve(__dirname, '../../../../assets/images/diagnostics/ninepatch-alpha-cutaway.9.png');

    expect(fs.existsSync(assetPath)).toBe(true);
  });

  it('is registered in the ExampleApp Images springboard group', () => {
    const springboardPath = path.resolve(__dirname, '../ExampleSpringboard.ts');
    const springboard = fs.readFileSync(springboardPath, 'utf8');

    expect(springboard).toContain("import { NinePatchSeamRig } from './views/NinePatchSeamRig';");
    expect(springboard).toContain("{ label: 'Nine-patch Seams', view: NinePatchSeamRig }");
  });
});
