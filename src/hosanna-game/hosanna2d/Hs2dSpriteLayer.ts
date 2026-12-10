import type { GameCamera } from '../camera/GameCamera';
import type { CollisionData } from '../collision';
import { SpriteLayer, type SpriteLayerOptions } from '../scene';
import { Hs2dSprite } from './Hs2dSprite';
import { Hs2dSpritePool, type Hs2dSpritePoolDefinitionOptions, type Hs2dSpritePoolManualOptions } from './Hs2dSpritePool';
import type { Hs2dCameraLike, Hs2dSpritePoolStats } from './types';

export interface Hs2dSpriteLayerOptions extends Omit<SpriteLayerOptions, 'width' | 'height'>, Partial<Pick<SpriteLayerOptions, 'width' | 'height'>> {
  cullPadding?: number;
  offscreenX?: number;
  offscreenY?: number;
  projectionScaleRatio?: number;
  isScaleFromTopLeft?: boolean;
}

export class Hs2dSpriteLayer extends SpriteLayer {
  private readonly spritePools: Array<Hs2dSpritePool<unknown>> = [];
  private readonly spriteGroups: Hs2dSpriteGroup[] = [];
  private readonly cullPadding: number;
  private readonly offscreenX: number;
  private readonly offscreenY: number;
  private readonly projectionScaleRatio: number;
  private readonly projectionCamera: Hs2dCameraLike = {
    x: 0,
    y: 0,
    viewportWidth: 0,
    viewportHeight: 0,
    scale: 1,
  };

  constructor(options: Hs2dSpriteLayerOptions & { width: number; height: number }) {
    super(options);
    this.cullPadding = options.cullPadding ?? 0;
    this.offscreenX = options.offscreenX ?? -1000;
    this.offscreenY = options.offscreenY ?? -1000;
    this.projectionScaleRatio = options.projectionScaleRatio ?? 1;
  }

  addSpritePool(options: Omit<Hs2dSpritePoolManualOptions, 'compositor'> | Omit<Hs2dSpritePoolDefinitionOptions, 'compositor'>): Hs2dSpritePool<unknown> {
    const pool = new Hs2dSpritePool<unknown>({
      ...options,
      compositor: this.getCompositor(),
    });
    this.spritePools.push(pool);
    return pool;
  }

  registerSpritePool<TItem>(pool: Hs2dSpritePool<TItem>): Hs2dSpritePool<TItem> {
    this.spritePools.push(pool as unknown as Hs2dSpritePool<unknown>);
    return pool;
  }

  addSpriteGroup(options: Hs2dSpriteGroupOptions): Hs2dSpriteGroup {
    const pool = new Hs2dSpritePool<unknown>({
      ...options,
      compositor: this.getCompositor(),
    });
    const group = new Hs2dSpriteGroup({
      ...options,
      pool,
      cullPadding: options.cullPadding ?? this.cullPadding,
      offscreenX: options.offscreenX ?? this.offscreenX,
      offscreenY: options.offscreenY ?? this.offscreenY,
    });
    this.spriteGroups.push(group);
    return group;
  }

  getSpritePoolStats(): Hs2dSpritePoolStats[] {
    const stats: Hs2dSpritePoolStats[] = [];
    for (let i = 0; i < this.spritePools.length; i++) {
      stats.push(this.spritePools[i].getStats());
    }
    for (let i = 0; i < this.spriteGroups.length; i++) {
      stats.push(this.spriteGroups[i].getStats());
    }
    return stats;
  }

  override update(camera: GameCamera): void {
    super.update(camera);
    const projectionCamera = this.getSpriteCamera(camera);
    for (let i = 0; i < this.spritePools.length; i++) {
      this.updateSpritePool(this.spritePools[i], camera, projectionCamera);
    }
    for (let i = 0; i < this.spriteGroups.length; i++) {
      this.spriteGroups[i].update(camera, projectionCamera);
    }
  }

  private getSpriteCamera(camera: GameCamera): Hs2dCameraLike {
    const scale = 1 + (camera.scale - 1) * this.projectionScaleRatio;
    if (scale === camera.scale) {
      return camera;
    }
    const projectionCamera = this.projectionCamera;
    projectionCamera.x = camera.x;
    projectionCamera.y = camera.y;
    projectionCamera.viewportWidth = camera.viewportWidth;
    projectionCamera.viewportHeight = camera.viewportHeight;
    projectionCamera.scale = scale;
    return projectionCamera;
  }

  private updateSpritePool(pool: Hs2dSpritePool<unknown>, visibilityCamera: Hs2dCameraLike, projectionCamera: Hs2dCameraLike): void {
    // OPT-IN native-batch pools drive their own project+position sweep via
    // flushNativeBatch; skip the interpreted per-sprite re-projection here so it
    // isn't done twice. Their sprites still live in this layer's compositor and
    // are composited by the same single Draw() (z-order unchanged).
    if (pool.isExternallyBatched) {
      return;
    }
    const poolSize = pool.getSize();
    let activeSprites = 0;
    for (let i = 0; i < poolSize; i++) {
      const sprite = pool.getSprite(i);
      if (sprite.isLayerVisible && sprite.isWorldVisible(visibilityCamera, this.cullPadding)) {
        sprite.setProjectedPosition(projectionCamera);
        activeSprites++;
      } else if (sprite.isVisible || sprite.isLayerVisible) {
        sprite.hide(this.offscreenX, this.offscreenY);
      }
    }
    pool.setActiveSpriteCount(activeSprites);
  }
}

type Hs2dSpriteGroupPoolOptions = Omit<Hs2dSpritePoolManualOptions, 'compositor'> | Omit<Hs2dSpritePoolDefinitionOptions, 'compositor'>;

export type Hs2dSpriteGroupOptions = Hs2dSpriteGroupPoolOptions & {
  cullPadding?: number;
  boundsWidth?: number;
  boundsHeight?: number;
  getCollisionData?: (sprite: Hs2dLayerSprite, poolIndex: number, spriteIndex: number) => CollisionData;
};

type Hs2dSpriteGroupConstructorOptions = Hs2dSpriteGroupOptions & {
  pool: Hs2dSpritePool<unknown>;
  cullPadding: number;
  offscreenX: number;
  offscreenY: number;
};

export class Hs2dLayerSprite {
  worldX = 0;
  worldY = 0;
  frameId = '';
  isVisible = false;
  isCameraVisible = true;
  collisionData?: CollisionData;

  constructor(readonly id: string, readonly index: number, private readonly owner?: { updateVisibleSprite(sprite: Hs2dLayerSprite): void }) {}

  setWorldPosition(worldX: number, worldY: number): void {
    if (this.worldX === worldX && this.worldY === worldY) return;
    this.worldX = worldX;
    this.worldY = worldY;
  }

  setFrame(frameId: string): void {
    this.frameId = frameId;
  }

  setVisible(isVisible: boolean): void {
    if (this.isVisible === isVisible) return;
    this.isVisible = isVisible;
    if (this.owner) this.owner.updateVisibleSprite(this);
  }

  setCameraVisible(isCameraVisible: boolean): void {
    if (this.isCameraVisible === isCameraVisible) return;
    this.isCameraVisible = isCameraVisible;
    if (this.owner) this.owner.updateVisibleSprite(this);
  }

  setCollisionData(data: CollisionData): void {
    this.collisionData = data;
  }
}

export class Hs2dSpriteGroup {
  private readonly sprites: Hs2dLayerSprite[] = [];
  private readonly visibleSpritesById: Record<string, Hs2dLayerSprite> = {};
  private visibleSprites: Hs2dLayerSprite[] = [];
  private readonly pool: Hs2dSpritePool<unknown>;
  private readonly cullPadding: number;
  private readonly offscreenX: number;
  private readonly offscreenY: number;
  private readonly boundsWidth: number;
  private readonly boundsHeight: number;
  private readonly anchorX: number;
  private readonly anchorY: number;
  private readonly poolSize: number;
  private readonly getCollisionData?: (sprite: Hs2dLayerSprite, poolIndex: number, spriteIndex: number) => CollisionData;
  private activeSprites = 0;
  private visibleSpritesDirty = false;

  constructor(options: Hs2dSpriteGroupConstructorOptions) {
    this.pool = options.pool;
    this.cullPadding = options.cullPadding;
    this.offscreenX = options.offscreenX;
    this.offscreenY = options.offscreenY;
    this.boundsWidth = options.boundsWidth ?? getDefaultBoundsWidth(options);
    this.boundsHeight = options.boundsHeight ?? getDefaultBoundsHeight(options);
    this.anchorX = options.anchor?.x ?? 0;
    this.anchorY = options.anchor?.y ?? 0;
    this.poolSize = this.pool.getSize();
    this.getCollisionData = options.getCollisionData;
  }

  createSprite(id: string): Hs2dLayerSprite {
    const sprite = new Hs2dLayerSprite(id, this.sprites.length, this);
    this.sprites.push(sprite);
    return sprite;
  }

  updateVisibleSprite(sprite: Hs2dLayerSprite): void {
    if (sprite.isVisible && sprite.isCameraVisible) {
      this.visibleSpritesById[sprite.id] = sprite;
    } else {
      delete this.visibleSpritesById[sprite.id];
    }
    this.visibleSpritesDirty = true;
  }

  getSprite(index: number): Hs2dLayerSprite | undefined {
    return this.sprites[index];
  }

  getPhysicalSprite(index: number): Hs2dSprite {
    return this.pool.getSprite(index);
  }

  getActiveSprites(): number {
    return this.activeSprites;
  }

  getStats(): Hs2dSpritePoolStats {
    const stats = this.pool.getStats();
    return {
      id: stats.id,
      poolSize: stats.poolSize,
      activeSprites: this.activeSprites,
    };
  }

/** @hotPath — per-frame sprite sync; must not allocate (C2). */
  update(camera: Hs2dCameraLike, projectionCamera?: Hs2dCameraLike): void {
    let effectiveProjectionCamera = projectionCamera;
    if (effectiveProjectionCamera === undefined) {
      effectiveProjectionCamera = camera;
    }
    this.rebuildVisibleSpritesIfNeeded();
    let used = 0;
    const poolSize = this.poolSize;
    for (let i = 0; i < this.visibleSprites.length && used < poolSize; i++) {
      const layerSprite = this.visibleSprites[i];
      if (!this.isWorldVisible(layerSprite, camera)) {
        continue;
      }
      const physicalSprite = this.pool.getSprite(used);
      if (layerSprite.frameId !== '') {
        physicalSprite.setFrame(layerSprite.frameId);
      }
      physicalSprite.setWorldPosition(layerSprite.worldX, layerSprite.worldY);
      physicalSprite.setVisible(true);
      // hot loop: `??` with a call RHS lowers to a per-sprite IIFE on Roku — keep as explicit if
      let collisionData = layerSprite.collisionData;
      if (collisionData === undefined) {
        collisionData = this.createCollisionData(layerSprite, used, i);
      }
      if (collisionData) {
        physicalSprite.setCollisionData(collisionData);
      }
      physicalSprite.setProjectedPosition(effectiveProjectionCamera);
      used++;
    }
    this.hideUnused(used, poolSize);
    this.activeSprites = used;
    this.pool.setActiveSpriteCount(used);
  }

  private rebuildVisibleSpritesIfNeeded(): void {
    if (!this.visibleSpritesDirty) return;
    const visibleSprites: Hs2dLayerSprite[] = [];
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      if (sprite.isVisible && sprite.isCameraVisible) {
        visibleSprites.push(sprite);
      }
    }
    this.visibleSprites = visibleSprites;
    this.visibleSpritesDirty = false;
  }

  private hideUnused(used: number, poolSize: number): void {
    for (let i = used; i < poolSize; i++) {
      const sprite = this.pool.getSprite(i);
      if (sprite.isVisible || sprite.isLayerVisible) {
        sprite.setVisible(false);
        sprite.hide(this.offscreenX, this.offscreenY);
      }
    }
  }

  private isWorldVisible(sprite: Hs2dLayerSprite, camera: Hs2dCameraLike): boolean {
    const left = sprite.worldX - this.anchorX;
    const top = sprite.worldY - this.anchorY;
    const viewportWidth = getScaledWorldViewportSize(camera.viewportWidth, camera.scale);
    const viewportHeight = getScaledWorldViewportSize(camera.viewportHeight, camera.scale);
    return left + this.boundsWidth >= camera.x - this.cullPadding
      && left <= camera.x + viewportWidth + this.cullPadding
      && top + this.boundsHeight >= camera.y - this.cullPadding
      && top <= camera.y + viewportHeight + this.cullPadding;
  }

  private createCollisionData(sprite: Hs2dLayerSprite, poolIndex: number, spriteIndex: number): CollisionData | undefined {
    if (!this.getCollisionData) {
      return undefined;
    }
    return this.getCollisionData(sprite, poolIndex, spriteIndex);
  }
}

export interface Hs2dSpriteRenderVisibilityOptions {
  boundsWidth: number;
  boundsHeight: number;
  anchorX?: number;
  anchorY?: number;
  padding?: number;
}

export interface Hs2dYSortedSpriteRenderVisibilityState {
  startIndex: number;
  endIndex: number;
  isInitialized: boolean;
}

export function createHs2dYSortedSpriteRenderVisibilityState(): Hs2dYSortedSpriteRenderVisibilityState {
  return { startIndex: 0, endIndex: 0, isInitialized: false };
}

export function updateHs2dSpriteRenderVisibilityForCamera(sprites: Hs2dLayerSprite[], camera: Hs2dCameraLike, options: Hs2dSpriteRenderVisibilityOptions): void {
  const padding = options.padding ?? 0;
  const boundsWidth = options.boundsWidth;
  const boundsHeight = options.boundsHeight;
  const anchorX = options.anchorX ?? 0;
  const anchorY = options.anchorY ?? 0;
  hs_native_roku(`
    scale = camera.scale
    if scale < 0.1 then scale = 0.1
    viewportWorldWidth = camera.viewportWidth / scale
    viewportWorldHeight = camera.viewportHeight / scale
    minWorldX = camera.x - padding - boundsWidth + anchorX
    maxWorldX = camera.x + viewportWorldWidth + padding + anchorX
    minWorldY = camera.y - padding - boundsHeight + anchorY
    maxWorldY = camera.y + viewportWorldHeight + padding + anchorY
    spriteCount = sprites.Count()
    i = 0
    while i < spriteCount
      sprite = sprites[i]
      shouldRender = sprite.worldX >= minWorldX and sprite.worldX <= maxWorldX and sprite.worldY >= minWorldY and sprite.worldY <= maxWorldY
      sprite.setCameraVisible(shouldRender)
      i++
    end while
    return invalid
  `);
  const viewportWidth = getScaledWorldViewportSize(camera.viewportWidth, camera.scale);
  const viewportHeight = getScaledWorldViewportSize(camera.viewportHeight, camera.scale);
  const minWorldX = camera.x - padding - boundsWidth + anchorX;
  const maxWorldX = camera.x + viewportWidth + padding + anchorX;
  const minWorldY = camera.y - padding - boundsHeight + anchorY;
  const maxWorldY = camera.y + viewportHeight + padding + anchorY;
  for (let i = 0; i < sprites.length; i++) {
    const sprite = sprites[i];
    sprite.setCameraVisible(sprite.worldX >= minWorldX && sprite.worldX <= maxWorldX && sprite.worldY >= minWorldY && sprite.worldY <= maxWorldY);
  }
}

export function updateHs2dYSortedSpriteRenderVisibilityForCamera(
  sprites: Hs2dLayerSprite[],
  camera: Hs2dCameraLike,
  options: Hs2dSpriteRenderVisibilityOptions,
  state: Hs2dYSortedSpriteRenderVisibilityState
): void {
  const padding = options.padding ?? 0;
  const boundsWidth = options.boundsWidth;
  const boundsHeight = options.boundsHeight;
  const anchorX = options.anchorX ?? 0;
  const anchorY = options.anchorY ?? 0;
  hs_native_roku(`
    scale = camera.scale
    if scale < 0.1 then scale = 0.1
    viewportWorldWidth = camera.viewportWidth / scale
    viewportWorldHeight = camera.viewportHeight / scale
    minWorldX = camera.x - padding - boundsWidth + anchorX
    maxWorldX = camera.x + viewportWorldWidth + padding + anchorX
    minWorldY = camera.y - padding - boundsHeight + anchorY
    maxWorldY = camera.y + viewportWorldHeight + padding + anchorY
    spriteCount = sprites.Count()
    if not state.isInitialized
      i = 0
      while i < spriteCount
        sprites[i].setCameraVisible(false)
        i++
      end while
    else
      i = state.startIndex
      while i < state.endIndex and i < spriteCount
        sprites[i].setCameraVisible(false)
        i++
      end while
    end if
    low = 0
    high = spriteCount
    while low < high
      mid = Int((low + high) / 2)
      if sprites[mid].worldY < minWorldY
        low = mid + 1
      else
        high = mid
      end if
    end while
    startIndex = low
    low = startIndex
    high = spriteCount
    while low < high
      mid = Int((low + high) / 2)
      if sprites[mid].worldY <= maxWorldY
        low = mid + 1
      else
        high = mid
      end if
    end while
    endIndex = low
    i = startIndex
    while i < endIndex
      sprite = sprites[i]
      shouldRender = sprite.worldX >= minWorldX and sprite.worldX <= maxWorldX
      sprite.setCameraVisible(shouldRender)
      i++
    end while
    state.startIndex = startIndex
    state.endIndex = endIndex
    state.isInitialized = true
    return invalid
  `);
  if (!state.isInitialized) {
    for (let i = 0; i < sprites.length; i++) {
      sprites[i].setCameraVisible(false);
    }
  } else {
    const endIndex = state.endIndex < sprites.length ? state.endIndex : sprites.length;
    for (let i = state.startIndex; i < endIndex; i++) {
      sprites[i].setCameraVisible(false);
    }
  }
  const viewportWidth = getScaledWorldViewportSize(camera.viewportWidth, camera.scale);
  const viewportHeight = getScaledWorldViewportSize(camera.viewportHeight, camera.scale);
  const minWorldX = camera.x - padding - boundsWidth + anchorX;
  const maxWorldX = camera.x + viewportWidth + padding + anchorX;
  const minWorldY = camera.y - padding - boundsHeight + anchorY;
  const maxWorldY = camera.y + viewportHeight + padding + anchorY;
  const startIndex = findFirstSpriteAtOrAfterWorldY(sprites, minWorldY, 0, sprites.length);
  const endIndex = findFirstSpriteAfterWorldY(sprites, maxWorldY, startIndex, sprites.length);
  for (let i = startIndex; i < endIndex; i++) {
    const sprite = sprites[i];
    sprite.setCameraVisible(sprite.worldX >= minWorldX && sprite.worldX <= maxWorldX);
  }
  state.startIndex = startIndex;
  state.endIndex = endIndex;
  state.isInitialized = true;
}

function findFirstSpriteAtOrAfterWorldY(sprites: Hs2dLayerSprite[], worldY: number, low: number, high: number): number {
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (sprites[mid].worldY < worldY) low = mid + 1;
    else high = mid;
  }
  return low;
}

function findFirstSpriteAfterWorldY(sprites: Hs2dLayerSprite[], worldY: number, low: number, high: number): number {
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (sprites[mid].worldY <= worldY) low = mid + 1;
    else high = mid;
  }
  return low;
}

function getScaledWorldViewportSize(screenPixels: number, scale: number): number {
  const safeScale = scale < 0.1 ? 0.1 : scale;
  return screenPixels / safeScale;
}

function getDefaultBoundsWidth(options: Hs2dSpriteGroupOptions): number {
  if ('definition' in options) {
    return options.definition.frames[0]?.width ?? 0;
  }
  if ('regions' in options) {
    return options.regions[0]?.GetWidth() ?? 0;
  }
  return 0;
}

function getDefaultBoundsHeight(options: Hs2dSpriteGroupOptions): number {
  if ('definition' in options) {
    return options.definition.frames[0]?.height ?? 0;
  }
  if ('regions' in options) {
    return options.regions[0]?.GetHeight() ?? 0;
  }
  return 0;
}
