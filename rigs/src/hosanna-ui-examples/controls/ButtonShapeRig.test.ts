/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { resolveShapePatch } from '@hs-src/hosanna-ui/lib/shapes/ShapePatchResolver';
import type { ShapeStyleEntry } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';
import {
  BUTTON_SHADOW_SAMPLES,
  BUTTON_SHAPE_RIG_IMAGE_URI,
  BUTTON_SHAPE_RIG_STYLE_KEY,
  ButtonShapeRigView,
} from './ButtonShapeRig';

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

function readAppConfig(): any {
  return JSON.parse(fs.readFileSync(
    path.resolve(process.cwd(), 'assets/meta/app.config.json'),
    'utf8'
  ));
}

describe('ButtonShapeRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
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
      },
    });
  });

  it('keeps the existing image-only Button example', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const button = rendered.find((struct) => struct.state?.id === 'buttonShapeRigImageOnly');

    expect(button?.state).toEqual(expect.objectContaining({
      backgroundUri: BUTTON_SHAPE_RIG_IMAGE_URI,
      backgroundColor: '#0f766e',
    }));
    expect(button?.state.backgroundImageStyleKey).toBeUndefined();
  });

  it('shows a Button configured with only a shape style', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const button = rendered.find((struct) => struct.state?.id === 'buttonShapeRigShapeOnly');

    expect(button?.state).toEqual(expect.objectContaining({
      backgroundImageStyleKey: BUTTON_SHAPE_RIG_STYLE_KEY,
    }));
    expect(button?.state.backgroundUri).toBeUndefined();
  });

  it('includes the precedence regression case with both image and shape configured', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const button = rendered.find((struct) => struct.state?.id === 'buttonShapeRigShapePreferred');

    expect(button?.state).toEqual(expect.objectContaining({
      backgroundUri: BUTTON_SHAPE_RIG_IMAGE_URI,
      backgroundColor: '#dc2626',
      backgroundImageStyleKey: BUTTON_SHAPE_RIG_STYLE_KEY,
    }));
  });

  it('renders every shadow diagnostic as a real Button with a generated image background', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());

    for (const sample of BUTTON_SHADOW_SAMPLES) {
      const button = rendered.find((struct) => struct.state?.id === `buttonShadow-${sample.id}`);
      expect(button?.__viewClassName).toBe('ButtonView');
      expect(button?.state).toEqual(expect.objectContaining({
        width: 420,
        height: 88,
        backgroundImageStyleKey: sample.shapeStyleKey,
        styleKey: 'controls.Button.rokuShadowDiagnostic',
      }));
      expect(button?.state.backgroundUri).toBeUndefined();
    }
  });

  it('keeps the first shadow sample as the single explicit initial focus target', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const initialFocusIds = rendered
      .filter((struct) => struct.state?.isInitialFocus === true)
      .map((struct) => struct.state.id);

    expect(initialFocusIds).toEqual(['buttonShadow-shallow']);
  });

  it('matches the displayed Roku translation and size offsets to generated nine-patch geometry', () => {
    const shapes = readAppConfig().theme.shapes as Record<string, ShapeStyleEntry>;

    for (const sample of BUTTON_SHADOW_SAMPLES) {
      const request = resolveShapePatch(shapes[sample.shapeStyleKey]);
      const generatedTranslationOffset = [
        request.outsets.left === 0 ? 0 : -request.outsets.left,
        request.outsets.top === 0 ? 0 : -request.outsets.top,
      ];
      const generatedSizeOffset = [
        request.outsets.left + request.outsets.right,
        request.outsets.top + request.outsets.bottom,
      ];

      expect(request.outsets).toEqual(sample.expectedOutsets);
      expect(generatedTranslationOffset).toEqual(sample.expectedTranslationOffset);
      expect(generatedSizeOffset).toEqual(sample.expectedSizeOffset);
      expect(request.stretchX[1] - request.stretchX[0]).toBe(1);
      expect(request.stretchY[1] - request.stretchY[0]).toBe(1);
      expect(420 + generatedSizeOffset[0]).toBeGreaterThanOrEqual(
        request.caps.left + request.caps.right + 1
      );
      expect(88 + generatedSizeOffset[1]).toBeGreaterThanOrEqual(
        request.caps.top + request.caps.bottom + 1
      );
    }
  });

  it('reuses the deep patch at a wider logical width without changing its offsets', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const wideButton = rendered.find((struct) => struct.state?.id === 'buttonShadowStretchWide');
    const deepSample = BUTTON_SHADOW_SAMPLES.find((sample) => sample.id === 'deep')!;
    const deepShape = readAppConfig().theme.shapes[deepSample.shapeStyleKey] as ShapeStyleEntry;
    const request = resolveShapePatch(deepShape);

    expect(wideButton?.state).toEqual(expect.objectContaining({
      width: 900,
      height: 88,
      backgroundImageStyleKey: deepSample.shapeStyleKey,
    }));
    expect([
      900 + request.outsets.left + request.outsets.right,
      88 + request.outsets.top + request.outsets.bottom,
    ]).toEqual([940, 128]);
    expect([-request.outsets.left, -request.outsets.top])
      .toEqual(deepSample.expectedTranslationOffset);
  });

  it('documents the generator limitation instead of claiming native blur parity', () => {
    const rendered = flattenStructs((new ButtonShapeRigView() as any).getViews());
    const labels = rendered
      .map((struct) => struct.state?.text)
      .filter((text): text is string => typeof text === 'string');

    expect(labels.some((text) => text.includes('currently paints a hard edge'))).toBe(true);
    expect(labels.some((text) => text.includes('Blur is outset-only'))).toBe(true);
    expect(labels.some((text) => text.includes('inset shadows are skipped'))).toBe(true);
  });

  it('is registered as a regular Controls rig, not a WOW sample', () => {
    const springboard = fs.readFileSync(path.resolve(__dirname, '../rigs/ExampleSpringboard.ts'), 'utf8');

    expect(springboard).toContain("import { ButtonShapeRig } from '../controls/ButtonShapeRig';");
    expect(springboard).toContain("{ label: 'Button Shape Background', view: ButtonShapeRig }");
    expect(springboard).not.toContain("from './wow-samples/ButtonShapeRig'");
  });
});
