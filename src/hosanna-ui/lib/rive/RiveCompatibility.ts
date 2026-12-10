import {
  ParsedRiveFile,
  RiveArtboard,
  RiveRuntimeObject,
} from './RiveFileParser';
import { RIVE_CORE_OBJECTS } from './RiveCoreSchema.generated';

export interface RiveCompatibilityReport {
  artboardName: string;
  isSupported: boolean;
  imageCount: number;
  imageAssetIndices: number[];
  textCount: number;
  fontAssetIndices: number[];
  requiredAssetIndices: number[];
  unsupportedVectorShapes: string[];
  unsupportedDrawables: string[];
  unsupportedFeatures: string[];
}

const SUPPORTED_PATHS: Record<string, boolean> = {
  Ellipse: true,
  Rectangle: true,
};

const SUPPORTED_DRAWABLES: Record<string, boolean> = {
  Artboard: true,
  Image: true,
  Shape: true,
  Text: true,
};

const UNSUPPORTED_RENDER_FEATURES: Record<string, string> = {
  Bone: 'bones',
  ClippingShape: 'clipping',
  DashPath: 'dashed paths',
  DrawRules: 'custom draw order',
  DrawTarget: 'custom draw targets',
  LinearGradient: 'linear gradients',
  RadialGradient: 'radial gradients',
  RootBone: 'bones',
  RotationConstraint: 'rotation constraints',
  ScaleConstraint: 'scale constraints',
  Skin: 'skinning',
  Stroke: 'strokes',
  TransformConstraint: 'transform constraints',
  TranslationConstraint: 'translation constraints',
  TrimPath: 'trim paths',
  TextFollowPathModifier: 'text on paths',
  TextInput: 'editable text',
  TextModifierGroup: 'text modifiers',
  TextModifierRange: 'text modifiers',
  TextVariationModifier: 'animated text variations',
};

export function inspectRiveCompatibility(
  file: ParsedRiveFile,
  artboard: RiveArtboard
): RiveCompatibilityReport {
  const unsupportedVectorShapes: Record<string, boolean> = {};
  const unsupportedDrawables: Record<string, boolean> = {};
  const unsupportedFeatures: Record<string, boolean> = {};
  const imageAssetIndices: number[] = [];
  const fontAssetIndices: number[] = [];
  let imageCount = 0;
  let textCount = 0;

  for (const object of artboard.objects) {
    const definition = RIVE_CORE_OBJECTS[object.coreType];
    if (definition?.bases.includes('Path') && !SUPPORTED_PATHS[object.typeName]) {
      unsupportedVectorShapes[object.typeName] = true;
    }
    if (definition?.bases.includes('Drawable') && !SUPPORTED_DRAWABLES[object.typeName]) {
      unsupportedDrawables[object.typeName] = true;
    }
    const unsupportedFeature = UNSUPPORTED_RENDER_FEATURES[object.typeName];
    if (unsupportedFeature) unsupportedFeatures[unsupportedFeature] = true;

    if (object.typeName === 'Image') {
      imageCount++;
      const assetIndex = numberProperty(object, 'assetId', -1);
      if (!imageAssetIndices.includes(assetIndex)) imageAssetIndices.push(assetIndex);
    } else if (object.typeName === 'Text') {
      textCount++;
      inspectText(
        file,
        artboard,
        object,
        fontAssetIndices,
        unsupportedFeatures
      );
    } else if (object.typeName === 'Mesh' && !isSimpleImageMesh(file, artboard, object)) {
      unsupportedFeatures['non-rectangular image meshes'] = true;
    }
  }

  inspectAnimatedMeshAndTextFeatures(artboard, unsupportedFeatures);

  const requiredAssetIndices = uniqueNumbers([
    ...imageAssetIndices,
    ...fontAssetIndices,
  ]);
  for (const assetIndex of requiredAssetIndices) {
    if (assetIndex < 0 || !file.assets[assetIndex]) {
      unsupportedFeatures[`missing required asset index ${assetIndex}`] = true;
    }
  }

  const report: RiveCompatibilityReport = {
    artboardName: artboard.name,
    isSupported: false,
    imageCount,
    imageAssetIndices,
    textCount,
    fontAssetIndices,
    requiredAssetIndices,
    unsupportedVectorShapes: sortedKeys(unsupportedVectorShapes),
    unsupportedDrawables: sortedKeys(unsupportedDrawables),
    unsupportedFeatures: sortedKeys(unsupportedFeatures),
  };
  report.isSupported =
    report.unsupportedVectorShapes.length === 0 &&
    report.unsupportedDrawables.length === 0 &&
    report.unsupportedFeatures.length === 0;
  return report;
}

export function assertRiveCompatibility(report: RiveCompatibilityReport): void {
  if (report.isSupported) return;
  const message = formatRiveCompatibilityError(report);
  console.error(message);
  throw new Error(message);
}

export function formatRiveCompatibilityError(report: RiveCompatibilityReport): string {
  const details: string[] = [];
  if (report.unsupportedVectorShapes.length > 0) {
    details.push(`unsupported vector shapes: ${report.unsupportedVectorShapes.join(', ')}`);
  }
  if (report.unsupportedDrawables.length > 0) {
    details.push(`unsupported drawables: ${report.unsupportedDrawables.join(', ')}`);
  }
  if (report.unsupportedFeatures.length > 0) {
    details.push(`unsupported render features: ${report.unsupportedFeatures.join(', ')}`);
  }
  return (
    `Rive artboard "${report.artboardName}" will not play correctly in Hosanna ` +
    `(${details.join('; ')}). Re-export the animation with its shapes baked/rasterized ` +
    'as image assets. Embed those images in the .riv file, or provide externalAssetUrls ' +
    'for referenced assets. Hosanna currently renders image-backed shapes, rectangles, ' +
    'ellipses, solid fills, text, static rectangular image meshes, and ' +
    'transform/opacity/color timelines.'
  );
}

export function formatMissingRiveAssetsError(
  report: RiveCompatibilityReport,
  file: ParsedRiveFile,
  missingAssetIndices: number[] = report.requiredAssetIndices
): string {
  const names: string[] = [];
  for (const assetIndex of missingAssetIndices) {
    const asset = file.assets[assetIndex];
    names.push(asset?.name || `asset index ${assetIndex}`);
  }
  return (
    `Rive artboard "${report.artboardName}" uses image-backed shapes or text, but its ` +
    `required image/font assets are unavailable: ${names.join(', ')}. Re-export with ` +
    'the required assets embedded in the .riv file, or provide externalAssetUrls by ' +
    'asset name, asset id, or asset key before playback.'
  );
}

export const formatMissingRiveImageAssetsError = formatMissingRiveAssetsError;

function inspectText(
  file: ParsedRiveFile,
  artboard: RiveArtboard,
  textObject: RiveRuntimeObject,
  fontAssetIndices: number[],
  unsupportedFeatures: Record<string, boolean>
): void {
  const textObjectId = textObject.objectId ?? -1;
  const styleIds: number[] = [];
  let runCount = 0;
  for (const object of artboard.objects) {
    if (
      object.typeName !== 'TextValueRun' ||
      numberProperty(object, 'parentId', -1) !== textObjectId
    ) {
      continue;
    }
    runCount++;
    const styleId = numberProperty(object, 'styleId', -1);
    if (!styleIds.includes(styleId)) styleIds.push(styleId);
  }
  if (runCount === 0) {
    unsupportedFeatures['text without value runs'] = true;
    return;
  }
  if (styleIds.length > 1) {
    unsupportedFeatures['mixed-style text runs'] = true;
  }
  for (const styleId of styleIds) {
    const style = artboard.objects[styleId];
    if (!style || style.typeName !== 'TextStylePaint') {
      unsupportedFeatures['text with missing styles'] = true;
      continue;
    }
    const fontAssetIndex = numberProperty(style, 'fontAssetId', -1);
    if (!fontAssetIndices.includes(fontAssetIndex)) {
      fontAssetIndices.push(fontAssetIndex);
    }
    if (fontAssetIndex >= 0 && file.assets[fontAssetIndex]?.object.typeName !== 'FontAsset') {
      unsupportedFeatures[`invalid font asset index ${fontAssetIndex}`] = true;
    }
  }
}

function inspectAnimatedMeshAndTextFeatures(
  artboard: RiveArtboard,
  unsupportedFeatures: Record<string, boolean>
): void {
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) {
      const object = artboard.objects[track.objectId];
      if (!object) continue;
      if (
        object.typeName === 'Mesh' ||
        object.typeName === 'MeshVertex' ||
        object.typeName === 'ContourMeshVertex'
      ) {
        unsupportedFeatures['animated image mesh deformation'] = true;
      } else if (object.typeName === 'TextValueRun' && track.propertyKey === 268) {
        unsupportedFeatures['animated text content'] = true;
      } else if (
        object.typeName === 'TextStylePaint' &&
        track.propertyKey !== 37
      ) {
        unsupportedFeatures['animated text styles'] = true;
      }
    }
  }
}

function isSimpleImageMesh(
  file: ParsedRiveFile,
  artboard: RiveArtboard,
  mesh: RiveRuntimeObject
): boolean {
  const meshId = mesh.objectId ?? -1;
  const image = artboard.objects[numberProperty(mesh, 'parentId', -1)];
  if (!image || image.typeName !== 'Image') return false;
  const asset = file.assets[numberProperty(image, 'assetId', -1)];
  if (!asset || asset.width <= 0 || asset.height <= 0) return false;
  const triangleBytes = mesh.properties.triangleIndexBytes;
  if (
    typeof triangleBytes !== 'object' ||
    triangleBytes === null ||
    triangleBytes.length !== 6
  ) {
    return false;
  }

  const vertices: RiveRuntimeObject[] = [];
  for (const object of artboard.objects) {
    if (
      object.typeName === 'ContourMeshVertex' &&
      numberProperty(object, 'parentId', -1) === meshId
    ) {
      vertices.push(object);
    }
  }
  if (vertices.length !== 4) return false;

  const halfWidth = asset.width / 2;
  const halfHeight = asset.height / 2;
  const expected = [
    [-halfWidth, -halfHeight, 0, 0],
    [halfWidth, -halfHeight, 1, 0],
    [halfWidth, halfHeight, 1, 1],
    [-halfWidth, halfHeight, 0, 1],
  ];
  for (const corner of expected) {
    let found = false;
    for (const vertex of vertices) {
      if (
        closeTo(numberProperty(vertex, 'x', 0), corner[0]) &&
        closeTo(numberProperty(vertex, 'y', 0), corner[1]) &&
        closeTo(numberProperty(vertex, 'u', 0), corner[2]) &&
        closeTo(numberProperty(vertex, 'v', 0), corner[3])
      ) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

function closeTo(value: number, expected: number): boolean {
  return Math.abs(value - expected) <= 0.01;
}

function uniqueNumbers(values: number[]): number[] {
  const result: number[] = [];
  for (const value of values) {
    if (!result.includes(value)) result.push(value);
  }
  return result;
}

function numberProperty(
  object: RiveRuntimeObject,
  name: string,
  fallback: number
): number {
  const value = object.properties[name];
  return typeof value === 'number' ? value : fallback;
}

function sortedKeys(values: Record<string, boolean>): string[] {
  return Object.keys(values).sort();
}
