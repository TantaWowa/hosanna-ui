import type { CollisionData } from '../collision';
import type { CollisionPretranslation, CollisionShape } from '../collision';
import type { GameBitmapSource, GameRegionSource, GameSpriteHandle } from '../core/types';
import type { Hs2dCameraLike } from './types';
import type { Hs2dCollisionBridge } from './Hs2dCollisionBridge';

export interface Hs2dSpriteFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Hs2dSpriteAnimation {
  id: string;
  frames: string[];
  frameDurationMs: number;
  loopMode: 'once' | 'loop' | 'ping-pong';
}

export interface Hs2dSpriteDefinition {
  source: GameBitmapSource;
  frames: Hs2dSpriteFrame[];
  animations?: Hs2dSpriteAnimation[];
}

export interface Hs2dSpriteAnchor {
  x: number;
  y: number;
}

export interface Hs2dSpriteIdentityData {
  kind: 'hs2dSprite';
  hs2dSpriteId: string;
  poolId: string;
  poolIndex: number;
}

export interface Hs2dSpriteOptions {
  poolId: string;
  poolIndex: number;
  handle: GameSpriteHandle;
  region: GameRegionSource;
  regionIndex: number;
  framesById?: Record<string, GameRegionSource>;
  frameIds?: string[];
  initialFrameId?: string;
  animationsById?: Record<string, Hs2dSpriteAnimation>;
  collisionBridge?: Hs2dCollisionBridge;
  anchor?: Hs2dSpriteAnchor;
  isAnchorPretranslated?: boolean;
}

export interface Hs2dSpriteCollisionOptions {
  id?: string;
  member: number;
  collidesWith: number;
  shape?: CollisionShape;
  pretranslation?: CollisionPretranslation;
}

export class Hs2dSprite {
  readonly id: string;
  readonly poolId: string;
  readonly poolIndex: number;
  readonly handle: GameSpriteHandle;
  region: GameRegionSource;
  regionIndex: number;
  currentFrameId: string;
  currentRegion: GameRegionSource;
  isVisible = false;
  worldX = 0;
  worldY = 0;
  isLayerVisible = false;

  private readonly framesById: Record<string, GameRegionSource>;
  private readonly frameIds: string[];
  private readonly animationsById: Record<string, Hs2dSpriteAnimation>;
  private readonly collisionBridge?: Hs2dCollisionBridge;
  private anchorX: number;
  private anchorY: number;
  private positionOffsetX: number;
  private positionOffsetY: number;
  private readonly identityData: Hs2dSpriteIdentityData;
  private activeAnimation: Hs2dSpriteAnimation | undefined;
  private activeAnimationFrameIndex = 0;
  private animationElapsedMs = 0;
  private animationDirection = 1;
  private collisionId: string | undefined;
  private collisionMember = 0;
  private collisionCollidesWith = 0;
  private collisionData: CollisionData | undefined;

  constructor(options: Hs2dSpriteOptions) {
    this.poolId = options.poolId;
    this.poolIndex = options.poolIndex;
    this.id = `${options.poolId}:${options.poolIndex}`;
    this.handle = options.handle;
    this.region = options.region;
    this.regionIndex = options.regionIndex;
    this.currentRegion = options.region;
    this.frameIds = options.frameIds ?? [String(options.regionIndex)];
    this.currentFrameId = options.initialFrameId ?? this.frameIds[options.regionIndex] ?? String(options.regionIndex);
    this.framesById = options.framesById ?? { [this.currentFrameId]: options.region };
    this.animationsById = options.animationsById ?? {};
    this.collisionBridge = options.collisionBridge;
    this.anchorX = options.anchor?.x ?? 0;
    this.anchorY = options.anchor?.y ?? 0;
    this.positionOffsetX = options.isAnchorPretranslated ? 0 : -this.anchorX;
    this.positionOffsetY = options.isAnchorPretranslated ? 0 : -this.anchorY;
    this.identityData = {
      kind: 'hs2dSprite',
      hs2dSpriteId: this.id,
      poolId: this.poolId,
      poolIndex: this.poolIndex,
    };
    this.handle.SetData(this.identityData);
  }

  setAnchor(anchor: Hs2dSpriteAnchor): void {
    this.anchorX = anchor.x;
    this.anchorY = anchor.y;
    this.positionOffsetX = -anchor.x;
    this.positionOffsetY = -anchor.y;
  }

  setRegion(region: GameRegionSource, regionIndex: number): void {
    this.handle.SetRegion(region);
    this.region = region;
    this.regionIndex = regionIndex;
    this.currentRegion = region;
    this.currentFrameId = this.frameIds[regionIndex] ?? this.currentFrameId;
  }

  setFrame(frameId: string): void {
    const region = this.framesById[frameId];
    if (!region) {
      throw new Error(`Hs2d sprite ${this.id} frame not found: ${frameId}`);
    }
    if (this.currentFrameId !== frameId) {
      this.handle.SetRegion(region);
    }
    this.currentFrameId = frameId;
    this.currentRegion = region;
    this.region = region;
    this.regionIndex = this.indexOfFrame(frameId);
  }

  play(animationId: string): void {
    const animation = this.animationsById[animationId];
    if (!animation || animation.frames.length === 0) {
      throw new Error(`Hs2d sprite ${this.id} animation not found: ${animationId}`);
    }
    this.activeAnimation = animation;
    this.activeAnimationFrameIndex = 0;
    this.animationElapsedMs = 0;
    this.animationDirection = 1;
    this.setFrame(animation.frames[0]);
  }

  stopAnimation(): void {
    this.activeAnimation = undefined;
    this.animationElapsedMs = 0;
  }

  tickAnimation(deltaMs: number): void {
    const animation = this.activeAnimation;
    if (!animation || animation.frames.length <= 1 || animation.frameDurationMs <= 0) {
      return;
    }
    this.animationElapsedMs += deltaMs;
    while (this.animationElapsedMs >= animation.frameDurationMs) {
      this.animationElapsedMs -= animation.frameDurationMs;
      this.advanceAnimationFrame(animation);
    }
  }

  showAt(x: number, y: number): void {
    this.setTo(x, y);
  }

  setTo(x: number, y: number): void {
    if (!this.isVisible) {
      this.handle.SetDrawableFlag(true);
      this.isVisible = true;
      this.enableCollision();
    }
    this.moveTo(x, y);
  }

  moveTo(x: number, y: number): void {
    this.handle.MoveTo(floorToInt(x + this.positionOffsetX), floorToInt(y + this.positionOffsetY));
  }

  setWorldPosition(worldX: number, worldY: number, camera?: Hs2dCameraLike): void {
    this.worldX = worldX;
    this.worldY = worldY;
    if (camera) {
      this.moveTo((worldX - camera.x) * camera.scale, (worldY - camera.y) * camera.scale);
    }
  }

  setVisible(isVisible: boolean): void {
    this.isLayerVisible = isVisible;
  }

  setProjectedPosition(camera: Hs2dCameraLike): void {
    this.setTo((this.worldX - camera.x) * camera.scale, (this.worldY - camera.y) * camera.scale);
  }

  isWorldVisible(camera: Hs2dCameraLike, padding = 0): boolean {
    const width = this.currentRegion.GetWidth();
    const height = this.currentRegion.GetHeight();
    const viewportWidth = getScaledWorldViewportSize(camera.viewportWidth, camera.scale);
    const viewportHeight = getScaledWorldViewportSize(camera.viewportHeight, camera.scale);
    const left = this.worldX - this.anchorX;
    const top = this.worldY - this.anchorY;
    return left + width >= camera.x - padding
      && left <= camera.x + viewportWidth + padding
      && top + height >= camera.y - padding
      && top <= camera.y + viewportHeight + padding;
  }

  show(): void {
    if (!this.isVisible) {
      this.handle.SetDrawableFlag(true);
      this.isVisible = true;
      this.enableCollision();
    }
  }

  hide(offscreenX = -1000, offscreenY = -1000): void {
    if (this.isVisible) {
      this.handle.SetDrawableFlag(false);
      this.isVisible = false;
      this.disableCollision();
    }
    this.handle.MoveTo(offscreenX, offscreenY);
  }

  setCollision(options: Hs2dSpriteCollisionOptions): void {
    if (!this.collisionBridge) {
      throw new Error(`Hs2d sprite ${this.id} has no collision bridge`);
    }
    this.collisionId = options.id ?? this.id;
    this.collisionMember = options.member;
    this.collisionCollidesWith = options.collidesWith;
    if (options.shape) {
      for (let i = 0; i < this.frameIds.length; i++) {
        this.collisionBridge.defineRegion(this.framesById[this.frameIds[i]], options.shape, options.pretranslation);
      }
    }
    this.registerCollision();
  }

  setCollisionData(data: CollisionData): void {
    if (this.collisionData === data) {
      return;
    }
    this.collisionData = data;
    this.registerCollision();
  }

  getIdentityData(): Hs2dSpriteIdentityData {
    return this.identityData;
  }

  private indexOfFrame(frameId: string): number {
    for (let i = 0; i < this.frameIds.length; i++) {
      if (this.frameIds[i] === frameId) return i;
    }
    return this.regionIndex;
  }

  private advanceAnimationFrame(animation: Hs2dSpriteAnimation): void {
    if (animation.loopMode === 'ping-pong') {
      let nextIndex = this.activeAnimationFrameIndex + this.animationDirection;
      if (nextIndex >= animation.frames.length || nextIndex < 0) {
        this.animationDirection = -this.animationDirection;
        nextIndex = this.activeAnimationFrameIndex + this.animationDirection;
      }
      this.activeAnimationFrameIndex = nextIndex;
      this.setFrame(animation.frames[this.activeAnimationFrameIndex]);
      return;
    }
    const nextIndex = this.activeAnimationFrameIndex + 1;
    if (nextIndex < animation.frames.length) {
      this.activeAnimationFrameIndex = nextIndex;
      this.setFrame(animation.frames[this.activeAnimationFrameIndex]);
      return;
    }
    if (animation.loopMode === 'loop') {
      this.activeAnimationFrameIndex = 0;
      this.setFrame(animation.frames[0]);
    } else {
      this.activeAnimationFrameIndex = animation.frames.length - 1;
      this.stopAnimation();
    }
  }

  private registerCollision(): void {
    if (!this.collisionBridge || !this.collisionId || !this.collisionData) {
      return;
    }
    this.collisionBridge.register({
      id: this.collisionId,
      sprite: this.handle,
      member: this.collisionMember,
      collidesWith: this.collisionCollidesWith,
      data: this.collisionData,
    });
    if (!this.isVisible) {
      this.disableCollision();
    }
  }

  private enableCollision(): void {
    if (this.collisionId && this.collisionData) {
      this.registerCollision();
    }
  }

  private disableCollision(): void {
    if (this.collisionBridge && this.collisionId) {
      this.collisionBridge.disable(this.collisionId);
    }
  }
}

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}

function getScaledWorldViewportSize(screenPixels: number, scale: number): number {
  const safeScale = scale < 0.1 ? 0.1 : scale;
  return screenPixels / safeScale;
}
