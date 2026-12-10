import { describe, expect, it, vi } from 'vitest';
import {
  assertRiveCompatibility,
  formatRiveCompatibilityError,
  inspectRiveCompatibility,
} from './RiveCompatibility';
import {
  ParsedRiveFile,
  RiveArtboard,
  RiveRuntimeObject,
} from './RiveFileParser';

describe('RiveCompatibility', () => {
  it('accepts image-backed shapes and supported primitive paths', () => {
    const artboard = createArtboard([
      object(1, 'Artboard', {}),
      object(100, 'Image', { assetId: 0 }),
      object(7, 'Rectangle', {}),
      object(4, 'Ellipse', {}),
      object(20, 'Fill', {}),
      object(18, 'SolidColor', {}),
    ]);
    const file = createFile(artboard, 1);

    const report = inspectRiveCompatibility(file, artboard);

    expect(report).toMatchObject({
      isSupported: true,
      imageCount: 1,
      imageAssetIndices: [0],
      textCount: 0,
      fontAssetIndices: [],
      requiredAssetIndices: [0],
      unsupportedVectorShapes: [],
      unsupportedDrawables: [],
      unsupportedFeatures: [],
    });
  });

  it('explains that unsupported vector paths must be baked as images', () => {
    const artboard = createArtboard([
      object(1, 'Artboard', {}),
      object(16, 'PointsPath', {}),
      object(24, 'Stroke', {}),
      object(42, 'ClippingShape', {}),
    ]);
    const report = inspectRiveCompatibility(createFile(artboard), artboard);
    const message = formatRiveCompatibilityError(report);

    expect(report.isSupported).toBe(false);
    expect(report.unsupportedVectorShapes).toEqual(['PointsPath']);
    expect(report.unsupportedFeatures).toEqual(['clipping', 'strokes']);
    expect(message).toContain('will not play correctly in Hosanna');
    expect(message).toContain('shapes baked/rasterized as image assets');
  });

  it('logs and rejects incompatible artboards instead of silently rendering them', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const artboard = createArtboard([
      object(1, 'Artboard', {}),
      object(109, 'Mesh', {}),
    ]);
    const report = inspectRiveCompatibility(createFile(artboard), artboard);

    expect(() => assertRiveCompatibility(report)).toThrow('non-rectangular image meshes');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('will not play correctly'));
    error.mockRestore();
  });

  it('accepts embedded-font text and static full-rectangle image meshes', () => {
    const artboard = createArtboard([
      object(1, 'Artboard', {}),
      object(134, 'Text', { parentId: 0 }),
      object(137, 'TextStylePaint', { parentId: 1, fontAssetId: 1, fontSize: 24 }),
      object(135, 'TextValueRun', { parentId: 1, styleId: 2, text: 'Sample title' }),
      object(100, 'Image', { parentId: 0, assetId: 0 }),
      object(109, 'Mesh', {
        parentId: 4,
        triangleIndexBytes: { offset: 0, length: 6 },
      }),
      object(111, 'ContourMeshVertex', { parentId: 5, x: -50, y: -50 }),
      object(111, 'ContourMeshVertex', { parentId: 5, x: 50, y: -50, u: 1 }),
      object(111, 'ContourMeshVertex', { parentId: 5, x: 50, y: 50, u: 1, v: 1 }),
      object(111, 'ContourMeshVertex', { parentId: 5, x: -50, y: 50, v: 1 }),
    ]);
    const file = createFile(artboard, 2, ['ImageAsset', 'FontAsset']);
    const report = inspectRiveCompatibility(file, artboard);

    expect(report).toMatchObject({
      isSupported: true,
      imageCount: 1,
      textCount: 1,
      imageAssetIndices: [0],
      fontAssetIndices: [1],
      requiredAssetIndices: [0, 1],
      unsupportedFeatures: [],
    });
  });

  it('rejects animated mesh vertices instead of silently dropping deformation', () => {
    const artboard = createArtboard([
      object(1, 'Artboard', {}),
      object(100, 'Image', { parentId: 0, assetId: 0 }),
      object(109, 'Mesh', {
        parentId: 1,
        triangleIndexBytes: { offset: 0, length: 6 },
      }),
      object(111, 'ContourMeshVertex', { parentId: 2, x: -50, y: -50 }),
      object(111, 'ContourMeshVertex', { parentId: 2, x: 50, y: -50, u: 1 }),
      object(111, 'ContourMeshVertex', { parentId: 2, x: 50, y: 50, u: 1, v: 1 }),
      object(111, 'ContourMeshVertex', { parentId: 2, x: -50, y: 50, v: 1 }),
    ]);
    artboard.animations.push({
      name: 'deform',
      fps: 60,
      durationFrames: 60,
      startFrame: 0,
      endFrame: 60,
      durationMs: 1000,
      speed: 1,
      loopValue: 1,
      tracks: [{ objectId: 3, propertyKey: 24, keyframes: [] }],
    });
    const report = inspectRiveCompatibility(createFile(artboard, 1), artboard);

    expect(report.isSupported).toBe(false);
    expect(report.unsupportedFeatures).toEqual(['animated image mesh deformation']);
  });
});

function createArtboard(objects: RiveRuntimeObject[]): RiveArtboard {
  for (let objectId = 0; objectId < objects.length; objectId++) {
    objects[objectId].objectId = objectId;
  }
  return {
    name: 'TV Animation',
    width: 1920,
    height: 1080,
    originX: 0,
    originY: 0,
    objects,
    animations: [],
  };
}

function createFile(
  artboard: RiveArtboard,
  assetCount = 0,
  assetTypes: string[] = []
): ParsedRiveFile {
  return {
    header: { majorVersion: 7, minorVersion: 0, fileId: 1, propertyFieldTypes: {} },
    artboards: [artboard],
    assets: Array.from({ length: assetCount }, (_, index) => ({
      index,
      object: object(
        assetTypes[index] === 'FontAsset' ? 141 : 105,
        assetTypes[index] || 'ImageAsset',
        {}
      ),
      name: `asset-${index}.png`,
      assetId: index + 100,
      width: 100,
      height: 100,
    })),
    objectCount: objectsCount(artboard),
  };
}

function objectsCount(artboard: RiveArtboard): number {
  return artboard.objects.length;
}

function object(
  coreType: number,
  typeName: string,
  properties: RiveRuntimeObject['properties']
): RiveRuntimeObject {
  return {
    coreType,
    typeName,
    sourceOffset: 0,
    properties,
    propertiesByKey: {},
  };
}
