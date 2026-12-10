import { ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';
import { RiveBinaryReader, RiveByteRange } from './RiveBinaryReader';
import {
  RIVE_CORE_OBJECTS,
  RIVE_CORE_PROPERTIES,
  RiveCoreFieldKind,
} from './RiveCoreSchema.generated';

export interface RiveRuntimeHeader {
  majorVersion: number;
  minorVersion: number;
  fileId: number;
  propertyFieldTypes: Record<number, number>;
}

export type RiveRuntimePropertyValue = number | string | RiveByteRange;

export interface RiveRuntimeObject {
  coreType: number;
  typeName: string;
  sourceOffset: number;
  objectId?: number;
  properties: Record<string, RiveRuntimePropertyValue>;
  propertiesByKey: Record<number, RiveRuntimePropertyValue>;
}

export interface RiveKeyframe {
  frame: number;
  value: number;
  interpolationType: number;
  interpolatorId: number;
}

export interface RiveAnimationTrack {
  objectId: number;
  propertyKey: number;
  keyframes: RiveKeyframe[];
}

export interface RiveLinearAnimation {
  name: string;
  fps: number;
  durationFrames: number;
  startFrame: number;
  endFrame: number;
  durationMs: number;
  speed: number;
  loopValue: number;
  tracks: RiveAnimationTrack[];
}

export interface RiveArtboard {
  name: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  objects: RiveRuntimeObject[];
  animations: RiveLinearAnimation[];
}

export interface RiveFileAsset {
  index: number;
  object: RiveRuntimeObject;
  name: string;
  assetId: number;
  width: number;
  height: number;
  contents?: RiveByteRange;
}

export interface ParsedRiveFile {
  header: RiveRuntimeHeader;
  artboards: RiveArtboard[];
  assets: RiveFileAsset[];
  objectCount: number;
}

interface ParseContext {
  artboard?: RiveArtboard;
  animation?: RiveLinearAnimation;
  keyedObjectId?: number;
  keyedProperty?: RiveAnimationTrack;
  fileAsset?: RiveFileAsset;
}

export function parseRiveFile(bytes: ISGROByteArray): ParsedRiveFile {
  const reader = new RiveBinaryReader(bytes);
  const header = readRuntimeHeader(reader);
  if (header.majorVersion !== 7) {
    throw new Error(
      `Unsupported Rive major version ${header.majorVersion}; Hosanna supports major version 7`
    );
  }

  const artboards: RiveArtboard[] = [];
  const assets: RiveFileAsset[] = [];
  const context: ParseContext = {};
  let objectCount = 0;

  while (!reader.reachedEnd) {
    const object = readRuntimeObject(reader, header);
    objectCount++;
    importRuntimeObject(object, context, artboards, assets);
  }

  if (artboards.length === 0) {
    throw new Error('Rive file contains no artboards');
  }
  return { header, artboards, assets, objectCount };
}

export function findRiveArtboard(
  file: ParsedRiveFile,
  name?: string
): RiveArtboard | undefined {
  if (!name) return file.artboards[0];
  for (const artboard of file.artboards) {
    if (artboard.name === name) return artboard;
  }
  return undefined;
}

export function findRiveAnimation(
  artboard: RiveArtboard,
  name?: string
): RiveLinearAnimation | undefined {
  if (!name) return artboard.animations[0];
  for (const animation of artboard.animations) {
    if (animation.name === name) return animation;
  }
  return undefined;
}

function readRuntimeHeader(reader: RiveBinaryReader): RiveRuntimeHeader {
  const fingerprint = [
    reader.readByte(),
    reader.readByte(),
    reader.readByte(),
    reader.readByte(),
  ];
  if (
    fingerprint[0] !== 0x52 ||
    fingerprint[1] !== 0x49 ||
    fingerprint[2] !== 0x56 ||
    fingerprint[3] !== 0x45
  ) {
    throw new Error('Invalid Rive file fingerprint');
  }

  const majorVersion = reader.readVarUint();
  const minorVersion = reader.readVarUint();
  const fileId = reader.readVarUint();
  const propertyKeys: number[] = [];
  for (let propertyKey = reader.readVarUint(); propertyKey !== 0; propertyKey = reader.readVarUint()) {
    propertyKeys.push(propertyKey);
  }

  const propertyFieldTypes: Record<number, number> = {};
  let currentWord = 0;
  let currentBit = 8;
  for (const propertyKey of propertyKeys) {
    if (currentBit === 8) {
      currentWord = reader.readUint32();
      currentBit = 0;
    }
    propertyFieldTypes[propertyKey] = Math.floor(currentWord / Math.pow(2, currentBit)) & 3;
    currentBit += 2;
  }
  return { majorVersion, minorVersion, fileId, propertyFieldTypes };
}

function readRuntimeObject(
  reader: RiveBinaryReader,
  header: RiveRuntimeHeader
): RiveRuntimeObject {
  const sourceOffset = reader.offset;
  const coreType = reader.readVarUint();
  const objectDefinition = RIVE_CORE_OBJECTS[coreType];
  const properties: Record<string, RiveRuntimePropertyValue> = {};
  const propertiesByKey: Record<number, RiveRuntimePropertyValue> = {};

  for (let propertyKey = reader.readVarUint(); propertyKey !== 0; propertyKey = reader.readVarUint()) {
    const property = RIVE_CORE_PROPERTIES[propertyKey];
    const kind = property?.kind || tocFieldKind(header.propertyFieldTypes[propertyKey]);
    if (!kind) {
      throw new Error(
        `Unknown Rive property ${propertyKey} on core type ${coreType}; property is missing from the ToC`
      );
    }
    const value = readPropertyValue(reader, kind);
    propertiesByKey[propertyKey] = value;
    properties[property?.name || `property${propertyKey}`] = value;
  }

  return {
    coreType,
    typeName: objectDefinition?.name || `UnknownCoreType${coreType}`,
    sourceOffset,
    properties,
    propertiesByKey,
  };
}

function readPropertyValue(
  reader: RiveBinaryReader,
  kind: RiveCoreFieldKind
): RiveRuntimePropertyValue {
  if (kind === 'uint') return reader.readVarUint();
  if (kind === 'float') return reader.readFloat32();
  if (kind === 'color') return reader.readUint32();
  if (kind === 'string') return reader.readString();
  return reader.readBytes();
}

function tocFieldKind(fieldType: number | undefined): RiveCoreFieldKind | undefined {
  if (fieldType === 0) return 'uint';
  if (fieldType === 1) return 'bytes';
  if (fieldType === 2) return 'float';
  if (fieldType === 3) return 'color';
  return undefined;
}

function importRuntimeObject(
  object: RiveRuntimeObject,
  context: ParseContext,
  artboards: RiveArtboard[],
  assets: RiveFileAsset[]
): void {
  if (object.typeName === 'Artboard') {
    const artboard: RiveArtboard = {
      name: stringProperty(object, 'name', `Artboard ${artboards.length + 1}`),
      width: numberProperty(object, 'width', 0),
      height: numberProperty(object, 'height', 0),
      originX: numberProperty(object, 'originX', 0),
      originY: numberProperty(object, 'originY', 0),
      objects: [],
      animations: [],
    };
    object.objectId = 0;
    artboard.objects.push(object);
    artboards.push(artboard);
    context.artboard = artboard;
    context.animation = undefined;
    context.keyedObjectId = undefined;
    context.keyedProperty = undefined;
    return;
  }

  if (isFileAsset(object)) {
    const asset: RiveFileAsset = {
      index: assets.length,
      object,
      name: stringProperty(object, 'name', `asset-${assets.length}`),
      assetId: numberProperty(object, 'assetId', 0),
      width: numberProperty(object, 'width', 0),
      height: numberProperty(object, 'height', 0),
    };
    assets.push(asset);
    context.fileAsset = asset;
  } else if (object.typeName === 'FileAssetContents' && context.fileAsset) {
    const contents = object.properties.bytes;
    if (isByteRange(contents)) context.fileAsset.contents = contents;
  }

  if (!context.artboard) return;

  if (isArtboardObject(object)) {
    object.objectId = context.artboard.objects.length;
    context.artboard.objects.push(object);
  }

  if (object.typeName === 'LinearAnimation') {
    const fps = numberProperty(object, 'fps', 60);
    const durationFrames = numberProperty(object, 'duration', 60);
    const hasWorkArea = numberProperty(object, 'enableWorkArea', 0) !== 0;
    const startFrame = hasWorkArea ? numberProperty(object, 'workStart', 0) : 0;
    const endFrame = hasWorkArea
      ? numberProperty(object, 'workEnd', durationFrames)
      : durationFrames;
    const animation: RiveLinearAnimation = {
      name: stringProperty(object, 'name', `Animation ${context.artboard.animations.length + 1}`),
      fps,
      durationFrames,
      startFrame,
      endFrame,
      durationMs: Math.max(1, ((endFrame - startFrame) / Math.max(1, fps)) * 1000),
      speed: numberProperty(object, 'speed', 1),
      loopValue: numberProperty(object, 'loopValue', 0),
      tracks: [],
    };
    context.artboard.animations.push(animation);
    context.animation = animation;
    context.keyedObjectId = undefined;
    context.keyedProperty = undefined;
  } else if (object.typeName === 'KeyedObject' && context.animation) {
    context.keyedObjectId = numberProperty(object, 'objectId', -1);
    context.keyedProperty = undefined;
  } else if (
    object.typeName === 'KeyedProperty' &&
    context.animation &&
    context.keyedObjectId !== undefined
  ) {
    const track: RiveAnimationTrack = {
      objectId: context.keyedObjectId,
      propertyKey: numberProperty(object, 'propertyKey', -1),
      keyframes: [],
    };
    context.animation.tracks.push(track);
    context.keyedProperty = track;
  } else if (isNumericKeyframe(object) && context.keyedProperty) {
    context.keyedProperty.keyframes.push({
      frame: numberProperty(object, 'frame', 0),
      value: numberProperty(object, 'value', 0),
      interpolationType: numberProperty(object, 'interpolationType', 0),
      interpolatorId: numberProperty(object, 'interpolatorId', -1),
    });
  }
}

function isArtboardObject(object: RiveRuntimeObject): boolean {
  const definition = RIVE_CORE_OBJECTS[object.coreType];
  return (
    definition?.bases.includes('Component') === true ||
    definition?.bases.includes('KeyFrameInterpolator') === true
  );
}

function isFileAsset(object: RiveRuntimeObject): boolean {
  return RIVE_CORE_OBJECTS[object.coreType]?.bases.includes('FileAsset') === true;
}

function isNumericKeyframe(object: RiveRuntimeObject): boolean {
  return (
    object.typeName === 'KeyFrameDouble' ||
    object.typeName === 'KeyFrameUint' ||
    object.typeName === 'KeyFrameBool' ||
    object.typeName === 'KeyFrameColor' ||
    object.typeName === 'KeyFrameId'
  );
}

function numberProperty(
  object: RiveRuntimeObject,
  name: string,
  fallback: number
): number {
  const value = object.properties[name];
  return typeof value === 'number' ? value : fallback;
}

function stringProperty(
  object: RiveRuntimeObject,
  name: string,
  fallback: string
): string {
  const value = object.properties[name];
  return typeof value === 'string' ? value : fallback;
}

function isByteRange(value: RiveRuntimePropertyValue | undefined): value is RiveByteRange {
  return (
    value !== undefined &&
    typeof value === 'object' &&
    'offset' in value &&
    'length' in value
  );
}
