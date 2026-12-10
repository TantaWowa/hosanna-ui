import {
  ISGNGroup,
  ISGNPoster,
  ISGNRectangle,
  ISGNSimpleLabel,
  SGImageLoadDisplayMode,
  SGSimpleLabelHorizOrigin,
  SGSimpleLabelVertOrigin,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  findRiveAnimation,
  RiveArtboard,
  RiveLinearAnimation,
  RiveRuntimeObject,
} from './RiveFileParser';
import { PreparedRiveFile, RiveLoopMode } from './RiveTypes';
import { assertRiveCompatibility } from './RiveCompatibility';
import { interpolateRiveTrack, RiveTimeline } from './RiveTimeline';

const RIVE_OPAQUE_WHITE = 255 * 16777216 + 16777215;

interface RiveNodeRuntime {
  object: RiveRuntimeObject;
  node: ISGNGroup;
  nodeType: 'group' | 'rectangle' | 'ellipse' | 'poster' | 'label';
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  color: number;
  cornerRadius: number;
  text: string;
  fontUri: string;
  fontSize: number;
  textAlign: number;
  verticalAlign: number;
  textOrigin: number;
}

export class SGRiveAnimator {
  readonly nodes: Record<number, RiveNodeRuntime> = {};
  timeline: RiveTimeline | undefined;
  animationName = '';
  maxFps = 60;

  private elapsedSinceRender = 0;
  private prepared: PreparedRiveFile | undefined;
  private artboardRoot: ISGNGroup | undefined;
  private colorConsumers: Record<number, RiveNodeRuntime[]> = {};

  constructor(readonly root: ISGNGroup) {}

  configure(prepared: PreparedRiveFile, animationName: string, loopMode: RiveLoopMode): void {
    assertRiveCompatibility(prepared.compatibility);
    if (
      this.prepared?.filePath !== prepared.filePath ||
      this.prepared?.artboard.name !== prepared.artboard.name
    ) {
      this.disposeNodes();
      this.prepared = prepared;
      this.buildNodes(prepared);
    }
    const animation = findRiveAnimation(prepared.artboard, animationName);
    if (!animation) throw new Error(`Rive animation not found: ${animationName}`);
    this.resetRuntimeValues(prepared.artboard);
    if (!this.timeline) {
      this.timeline = new RiveTimeline(animation);
    } else if (this.animationName !== animationName) {
      this.timeline.configure(animation, loopMode);
    }
    this.timeline.loopMode = loopMode;
    this.animationName = animationName;
    this.root.clippingRect = [0, 0, prepared.artboard.width, prepared.artboard.height];
    this.renderProgress(this.timeline.progress);
  }

  play(): void {
    this.timeline?.play();
  }

  pause(): void {
    this.timeline?.pause();
  }

  stop(): void {
    this.timeline?.stop();
    this.renderProgress(this.timeline?.progress || 0);
  }

  restart(): void {
    this.timeline?.restart();
    this.renderProgress(this.timeline?.progress || 0);
  }

  setProgress(progress: number): void {
    this.timeline?.setProgress(progress);
    this.renderProgress(this.timeline?.progress || 0);
  }

  moveToProgress(progress: number, durationMs: number): void {
    this.timeline?.moveToProgress(progress, durationMs);
  }

  getProgress(): number {
    return this.timeline?.progress || 0;
  }

  getFrame(): number {
    if (!this.timeline) return 0;
    return frameForProgress(this.timeline.animation, this.timeline.progress);
  }

  setFrame(frame: number): void {
    if (!this.timeline) return;
    this.setProgress(progressForFrame(this.timeline.animation, frame));
  }

  moveToFrame(frame: number, durationMs: number): void {
    if (!this.timeline) return;
    this.moveToProgress(progressForFrame(this.timeline.animation, frame), durationMs);
  }

  playBetween(startProgress: number, endProgress: number): void {
    if (!this.timeline) return;
    this.timeline.setRange(startProgress, endProgress);
    this.timeline.play();
    this.renderProgress(this.timeline.progress);
  }

  playBetweenFrames(startFrame: number, endFrame: number): void {
    if (!this.timeline) return;
    this.playBetween(
      progressForFrame(this.timeline.animation, startFrame),
      progressForFrame(this.timeline.animation, endFrame)
    );
  }

  resetRange(): void {
    this.timeline?.resetRange();
    this.renderProgress(this.timeline?.progress || 0);
  }

  tick(deltaMs: number): void {
    if (!this.timeline?.isPlaying) return;
    this.elapsedSinceRender += deltaMs;
    const frameDuration = 1000 / Math.max(1, this.maxFps);
    if (this.elapsedSinceRender < frameDuration) return;
    const result = this.timeline.advance(this.elapsedSinceRender);
    this.elapsedSinceRender = 0;
    if (result.didChange) this.renderProgress(result.progress);
  }

  dispose(): void {
    this.timeline?.pause();
    this.timeline = undefined;
    this.prepared = undefined;
    this.disposeNodes();
  }

  private buildNodes(prepared: PreparedRiveFile): void {
    const artboard = prepared.artboard;
    this.artboardRoot = this.root.createChild<ISGNGroup>('Group');
    this.artboardRoot.translation = [
      artboard.width * artboard.originX,
      artboard.height * artboard.originY,
    ];

    for (let objectId = 1; objectId < artboard.objects.length; objectId++) {
      const object = artboard.objects[objectId];
      const nodeType = nodeTypeForObject(object);
      if (!nodeType) continue;
      const parent = this.findParentNode(artboard, object);
      const node = createNode(parent, nodeType);
      const runtime = createRuntime(object, objectId, node, nodeType, artboard, prepared);
      this.nodes[objectId] = runtime;
      applyRuntime(runtime);
      if (nodeType === 'poster') {
        applyPoster(runtime, prepared);
      } else if (nodeType === 'rectangle' || nodeType === 'ellipse') {
        const colorObjectId = findSolidColorObjectId(artboard, objectId);
        if (colorObjectId >= 0) {
          const colorObject = artboard.objects[colorObjectId];
          runtime.color = numberProperty(colorObject, 'colorValue', 0xff747474);
          const consumers = this.colorConsumers[colorObjectId] || [];
          consumers.push(runtime);
          this.colorConsumers[colorObjectId] = consumers;
        }
        applyRectangle(runtime);
      } else if (nodeType === 'label') {
        const styleObjectId = findTextStyleObjectId(artboard, objectId);
        const colorObjectId = findPaintColorObjectId(artboard, styleObjectId);
        if (colorObjectId >= 0) {
          runtime.color = numberProperty(
            artboard.objects[colorObjectId],
            'colorValue',
            RIVE_OPAQUE_WHITE
          );
          const consumers = this.colorConsumers[colorObjectId] || [];
          consumers.push(runtime);
          this.colorConsumers[colorObjectId] = consumers;
        }
        applyLabel(runtime);
      }
    }
  }

  private findParentNode(artboard: RiveArtboard, object: RiveRuntimeObject): ISGNGroup {
    let parentId = numberProperty(object, 'parentId', 0);
    const visited: Record<number, boolean> = {};
    while (parentId > 0 && !visited[parentId]) {
      visited[parentId] = true;
      const runtime = this.nodes[parentId];
      if (runtime) return runtime.node;
      const parentObject = artboard.objects[parentId];
      if (!parentObject) break;
      parentId = numberProperty(parentObject, 'parentId', 0);
    }
    if (!this.artboardRoot) throw new Error('Rive artboard root is unavailable');
    return this.artboardRoot;
  }

  private resetRuntimeValues(artboard: RiveArtboard): void {
    for (const objectId of Object.keys(this.nodes)) {
      const numericObjectId = parseInt(objectId, 10) || 0;
      const runtime = this.nodes[numericObjectId];
      resetRuntime(runtime);
      applyRuntime(runtime);
      if (runtime.nodeType === 'rectangle' || runtime.nodeType === 'ellipse') {
        const colorObjectId = findSolidColorObjectId(artboard, numericObjectId);
        if (colorObjectId >= 0) {
          runtime.color = numberProperty(
            artboard.objects[colorObjectId],
            'colorValue',
            0xff747474
          );
        }
        applyRectangle(runtime);
      } else if (runtime.nodeType === 'label') {
        const styleObjectId = findTextStyleObjectId(artboard, numericObjectId);
        const colorObjectId = findPaintColorObjectId(artboard, styleObjectId);
        if (colorObjectId >= 0) {
          runtime.color = numberProperty(
            artboard.objects[colorObjectId],
            'colorValue',
            RIVE_OPAQUE_WHITE
          );
        }
        applyLabel(runtime);
      }
    }
  }

  private renderProgress(progress: number): void {
    if (!this.timeline || !this.prepared) return;
    const touched: Record<number, boolean> = {};
    for (const track of this.timeline.animation.tracks) {
      const value = interpolateRiveTrack(
        track,
        this.timeline.animation,
        this.prepared.artboard,
        progress
      );
      if (value === undefined) continue;
      const runtime = this.nodes[track.objectId];
      if (runtime) {
        setRuntimeProperty(runtime, track.propertyKey, value);
        touched[track.objectId] = true;
      }
      const colorConsumers = this.colorConsumers[track.objectId];
      if (track.propertyKey === 37 && colorConsumers) {
        for (const consumer of colorConsumers) {
          consumer.color = value;
          applyPaint(consumer);
        }
      }
    }
    for (const objectId of Object.keys(touched)) {
      const runtime = this.nodes[parseInt(objectId, 10) || 0];
      applyRuntime(runtime);
      if (runtime.nodeType === 'rectangle' || runtime.nodeType === 'ellipse') {
        applyRectangle(runtime);
      } else if (runtime.nodeType === 'label') {
        applyLabel(runtime);
      }
    }
  }

  private disposeNodes(): void {
    if (this.artboardRoot) {
      const parent = this.artboardRoot.getParent() as ISGNGroup | undefined;
      if (parent) parent.removeChild(this.artboardRoot);
    }
    for (const objectId of Object.keys(this.nodes)) {
      delete this.nodes[parseInt(objectId, 10) || 0];
    }
    this.artboardRoot = undefined;
    this.colorConsumers = {};
  }
}

function createNode(
  parent: ISGNGroup,
  nodeKind: RiveNodeRuntime['nodeType']
): ISGNGroup {
  if (nodeKind === 'poster') return parent.createChild<ISGNPoster>('Poster');
  if (nodeKind === 'label') return parent.createChild<ISGNSimpleLabel>('SimpleLabel');
  if (nodeKind === 'rectangle' || nodeKind === 'ellipse') {
    return parent.createChild<ISGNRectangle>('Rectangle');
  }
  return parent.createChild<ISGNGroup>('Group');
}

function nodeTypeForObject(
  object: RiveRuntimeObject
): RiveNodeRuntime['nodeType'] | undefined {
  if (object.typeName === 'Node' || object.typeName === 'Shape') return 'group';
  if (object.typeName === 'Rectangle') return 'rectangle';
  if (object.typeName === 'Ellipse') return 'ellipse';
  if (object.typeName === 'Image') return 'poster';
  if (object.typeName === 'Text') return 'label';
  return undefined;
}

function createRuntime(
  object: RiveRuntimeObject,
  objectId: number,
  node: ISGNGroup,
  nodeType: RiveNodeRuntime['nodeType'],
  artboard: RiveArtboard,
  prepared: PreparedRiveFile
): RiveNodeRuntime {
  const assetId = numberProperty(object, 'assetId', -1);
  const asset =
    nodeType === 'poster'
      ? prepared.file.assets[assetId]
      : undefined;
  const textStyleObjectId =
    nodeType === 'label' ? findTextStyleObjectId(artboard, objectId) : -1;
  const textStyle =
    textStyleObjectId >= 0 ? artboard.objects[textStyleObjectId] : undefined;
  const fontAssetIndex = numberProperty(textStyle, 'fontAssetId', -1);
  return {
    object,
    node,
    nodeType,
    x: numberProperty(object, 'x', 0),
    y: numberProperty(object, 'y', 0),
    rotation: numberProperty(object, 'rotation', 0),
    scaleX: numberProperty(object, 'scaleX', 1),
    scaleY: numberProperty(object, 'scaleY', 1),
    opacity: numberProperty(object, 'opacity', 1),
    width: numberProperty(object, 'width', asset?.width || 0),
    height: numberProperty(object, 'height', asset?.height || 0),
    originX: numberProperty(object, 'originX', nodeType === 'group' ? 0 : 0.5),
    originY: numberProperty(object, 'originY', nodeType === 'group' ? 0 : 0.5),
    color: 0xff747474,
    cornerRadius: numberProperty(object, 'cornerRadiusTL', 0),
    text: nodeType === 'label' ? textForObject(artboard, objectId) : '',
    fontUri:
      prepared.assetPaths[`asset-index-${fontAssetIndex}`] ||
      prepared.assetPaths[`asset-${fontAssetIndex}`] ||
      '',
    fontSize: numberProperty(textStyle, 'fontSize', 16),
    textAlign: numberProperty(object, 'alignValue', 0),
    verticalAlign: numberProperty(object, 'verticalAlignValue', 0),
    textOrigin: numberProperty(object, 'originValue', 0),
  };
}

function resetRuntime(runtime: RiveNodeRuntime): void {
  const object = runtime.object;
  runtime.x = numberProperty(object, 'x', 0);
  runtime.y = numberProperty(object, 'y', 0);
  runtime.rotation = numberProperty(object, 'rotation', 0);
  runtime.scaleX = numberProperty(object, 'scaleX', 1);
  runtime.scaleY = numberProperty(object, 'scaleY', 1);
  runtime.opacity = numberProperty(object, 'opacity', 1);
  runtime.width = numberProperty(object, 'width', runtime.width);
  runtime.height = numberProperty(object, 'height', runtime.height);
  runtime.originX = numberProperty(object, 'originX', runtime.originX);
  runtime.originY = numberProperty(object, 'originY', runtime.originY);
  runtime.cornerRadius = numberProperty(object, 'cornerRadiusTL', 0);
}

function setRuntimeProperty(
  runtime: RiveNodeRuntime,
  propertyKey: number,
  value: number
): void {
  if (propertyKey === 13 || propertyKey === 9) runtime.x = value;
  else if (propertyKey === 14 || propertyKey === 10) runtime.y = value;
  else if (propertyKey === 15) runtime.rotation = value;
  else if (propertyKey === 16) runtime.scaleX = value;
  else if (propertyKey === 17) runtime.scaleY = value;
  else if (propertyKey === 18) runtime.opacity = value;
  else if (propertyKey === 20 || propertyKey === 207) runtime.width = value;
  else if (propertyKey === 21 || propertyKey === 208) runtime.height = value;
  else if (propertyKey === 31) runtime.cornerRadius = value;
  else if (propertyKey === 123 || propertyKey === 380) runtime.originX = value;
  else if (propertyKey === 124 || propertyKey === 381) runtime.originY = value;
}

function applyRuntime(runtime: RiveNodeRuntime): void {
  const hasNodeManagedOrigin =
    runtime.nodeType === 'group' || runtime.nodeType === 'label';
  const localOriginX = hasNodeManagedOrigin ? 0 : runtime.originX * runtime.width;
  const localOriginY = hasNodeManagedOrigin ? 0 : runtime.originY * runtime.height;
  runtime.node.translation = [
    runtime.x - localOriginX,
    runtime.y - localOriginY,
  ];
  runtime.node.rotation = runtime.rotation * (180 / Math.PI);
  runtime.node.scale = [runtime.scaleX, runtime.scaleY];
  runtime.node.opacity = runtime.opacity;
  runtime.node.visible = runtime.opacity > 0;
  runtime.node.scaleRotateCenter = [localOriginX, localOriginY];
}

function applyPaint(runtime: RiveNodeRuntime): void {
  if (runtime.nodeType === 'label') applyLabel(runtime);
  else applyRectangle(runtime);
}

function applyRectangle(runtime: RiveNodeRuntime): void {
  const rectangle = runtime.node as ISGNRectangle;
  rectangle.width = Math.max(0, runtime.width);
  rectangle.height = Math.max(0, runtime.height);
  rectangle.color = riveColorToHosanna(runtime.color);
  rectangle.blendingEnabled = true;
}

function applyLabel(runtime: RiveNodeRuntime): void {
  const label = runtime.node as ISGNSimpleLabel;
  label.text = runtime.text;
  label.color = riveColorToHosanna(runtime.color);
  label.fontUri = runtime.fontUri;
  label.fontSize = Math.max(1, runtime.fontSize);
  label.width = Math.max(0, runtime.width);
  label.height = Math.max(0, runtime.height);
  label.horizOrigin = textHorizontalOrigin(runtime);
  label.vertOrigin = textVerticalOrigin(runtime);
}

function applyPoster(runtime: RiveNodeRuntime, prepared: PreparedRiveFile): void {
  const poster = runtime.node as ISGNPoster;
  const assetId = numberProperty(runtime.object, 'assetId', -1);
  poster.uri =
    prepared.assetPaths[`asset-index-${assetId}`] ||
    prepared.assetPaths[`asset-${assetId}`] ||
    '';
  poster.width = runtime.width;
  poster.height = runtime.height;
  poster.loadWidth = runtime.width;
  poster.loadHeight = runtime.height;
  poster.loadDisplayMode = SGImageLoadDisplayMode.ScaleToFill;
}

function findSolidColorObjectId(artboard: RiveArtboard, pathObjectId: number): number {
  const path = artboard.objects[pathObjectId];
  const shapeId = numberProperty(path, 'parentId', -1);
  return findPaintColorObjectId(artboard, shapeId);
}

function findPaintColorObjectId(artboard: RiveArtboard, paintOwnerId: number): number {
  if (paintOwnerId < 0) return -1;
  let fillId = -1;
  for (const object of artboard.objects) {
    if (
      object.typeName === 'Fill' &&
      numberProperty(object, 'parentId', -1) === paintOwnerId &&
      object.objectId !== undefined
    ) {
      fillId = object.objectId;
      break;
    }
  }
  if (fillId < 0) return -1;
  for (const object of artboard.objects) {
    if (
      object.typeName === 'SolidColor' &&
      numberProperty(object, 'parentId', -1) === fillId &&
      object.objectId !== undefined
    ) {
      return object.objectId;
    }
  }
  return -1;
}

function findTextStyleObjectId(artboard: RiveArtboard, textObjectId: number): number {
  for (const object of artboard.objects) {
    if (
      object.typeName === 'TextValueRun' &&
      numberProperty(object, 'parentId', -1) === textObjectId
    ) {
      return numberProperty(object, 'styleId', -1);
    }
  }
  return -1;
}

function textForObject(artboard: RiveArtboard, textObjectId: number): string {
  let text = '';
  for (const object of artboard.objects) {
    if (
      object.typeName === 'TextValueRun' &&
      numberProperty(object, 'parentId', -1) === textObjectId
    ) {
      text += stringProperty(object, 'text', '');
    }
  }
  return text;
}

function textHorizontalOrigin(runtime: RiveNodeRuntime): SGSimpleLabelHorizOrigin {
  if (runtime.originX >= 0.75 || runtime.textAlign === 1) {
    return SGSimpleLabelHorizOrigin.Right;
  }
  if (runtime.originX >= 0.25 || runtime.textAlign === 2) {
    return SGSimpleLabelHorizOrigin.Center;
  }
  return SGSimpleLabelHorizOrigin.Left;
}

function textVerticalOrigin(runtime: RiveNodeRuntime): SGSimpleLabelVertOrigin {
  if (runtime.textOrigin === 1) return SGSimpleLabelVertOrigin.Baseline;
  if (runtime.originY >= 0.75 || runtime.verticalAlign === 1) {
    return SGSimpleLabelVertOrigin.Bottom;
  }
  if (runtime.originY >= 0.25 || runtime.verticalAlign === 2) {
    return SGSimpleLabelVertOrigin.Center;
  }
  return SGSimpleLabelVertOrigin.Top;
}

function riveColorToHosanna(color: number): string {
  const alpha = Math.floor(color / 16777216) & 0xff;
  const red = Math.floor(color / 65536) & 0xff;
  const green = Math.floor(color / 256) & 0xff;
  const blue = color & 0xff;
  return `#${hex(red)}${hex(green)}${hex(blue)}${hex(alpha)}`;
}

function hex(value: number): string {
  return Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0');
}

function numberProperty(
  object: RiveRuntimeObject | undefined,
  name: string,
  fallback: number
): number {
  const value = object?.properties[name];
  return typeof value === 'number' ? value : fallback;
}

function stringProperty(
  object: RiveRuntimeObject | undefined,
  name: string,
  fallback: string
): string {
  const value = object?.properties[name];
  return typeof value === 'string' ? value : fallback;
}

function progressForFrame(animation: RiveLinearAnimation, frame: number): number {
  const duration = animation.endFrame - animation.startFrame;
  if (duration <= 0) return 0;
  return Math.max(0, Math.min((frame - animation.startFrame) / duration, 1));
}

function frameForProgress(animation: RiveLinearAnimation, progress: number): number {
  return animation.startFrame +
    Math.max(0, Math.min(progress, 1)) * (animation.endFrame - animation.startFrame);
}
