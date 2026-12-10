import type { CollisionData } from '../collision';
import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';
import type { Hs2dCollisionBridge } from './Hs2dCollisionBridge';
import { Hs2dSprite, type Hs2dSpriteAnchor, type Hs2dSpriteAnimation, type Hs2dSpriteDefinition } from './Hs2dSprite';
import type { Hs2dCameraLike, Hs2dSpritePoolStats } from './types';

interface SpritePoolEntry {
  sprite: Hs2dSprite;
  handle: GameSpriteHandle;
  region: GameRegionSource;
  regionIndex: number;
  isVisible: boolean;
  collisionId?: string;
}

export interface Hs2dSpritePoolCollisionOptions<TItem> {
  bridge: Hs2dCollisionBridge;
  idFor(item: TItem, poolIndex: number): string;
  member: number;
  collidesWith: number;
  dataFor(item: TItem, poolIndex: number): CollisionData;
}

export interface Hs2dSpritePoolOptions<TItem> {
  id: string;
  compositor: GameCompositor;
  poolSize: number;
  initialRegion: GameRegionSource;
  anchor?: Hs2dSpriteAnchor;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
  isVisible(item: TItem, camera: Hs2dCameraLike): boolean;
  getRegion(item: TItem, poolIndex: number): GameRegionSource;
  getPosition(item: TItem, camera: Hs2dCameraLike, poolIndex: number): { x: number; y: number };
  collision?: Hs2dSpritePoolCollisionOptions<TItem>;
}

export interface Hs2dSpritePoolManualOptions {
  id: string;
  compositor: GameCompositor;
  regions: GameRegionSource[];
  size: number;
  anchor?: Hs2dSpriteAnchor;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
}

export interface Hs2dSpritePoolDefinitionOptions {
  id: string;
  compositor: GameCompositor;
  definition: Hs2dSpriteDefinition;
  initialFrameId: string;
  capacity?: number;
  size?: number;
  anchor?: Hs2dSpriteAnchor;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
  collisionBridge?: Hs2dCollisionBridge;
}

type Hs2dSpritePoolConstructorOptions<TItem> = Hs2dSpritePoolOptions<TItem> | Hs2dSpritePoolManualOptions | Hs2dSpritePoolDefinitionOptions;

export class Hs2dSpritePool<TItem> {
  private readonly id: string;
  private readonly offscreenX: number;
  private readonly offscreenY: number;
  private readonly regions: GameRegionSource[];
  private readonly frameIds: string[];
  private readonly framesById: Record<string, GameRegionSource>;
  private readonly animationsById: Record<string, Hs2dSpriteAnimation>;
  private readonly anchor: Hs2dSpriteAnchor;
  private readonly positionOffsetX: number;
  private readonly positionOffsetY: number;
  private readonly isPositionOffsetNeeded: boolean;
  private readonly isVisible?: (item: TItem, camera: Hs2dCameraLike) => boolean;
  private readonly getRegion?: (item: TItem, poolIndex: number) => GameRegionSource;
  private readonly getPosition?: (item: TItem, camera: Hs2dCameraLike, poolIndex: number) => { x: number; y: number };
  private readonly collision?: Hs2dSpritePoolCollisionOptions<TItem>;
  private readonly collisionBridge?: Hs2dCollisionBridge;
  private readonly entries: SpritePoolEntry[] = [];
  private readonly acquiredById: Record<string, number> = {};
  private activeSprites = 0;
  // ADDITIVE/OPT-IN (native sprite batch): parallel handle+region caches indexed
  // by pool slot, populated lazily on the first flushNativeBatch call. The native
  // flush reads plain local arrays (the hs_native_roku body cannot walk the
  // SpritePoolEntry object graph efficiently), so these mirror handle/region per
  // slot. Untouched by the interpreted update()/setBatch paths.
  private readonly nativeBatchHandles: GameSpriteHandle[] = [];
  private readonly nativeBatchRegions: GameRegionSource[] = [];
  private nativeBatchActiveCount = 0;
  /** OPT-IN: when true, Hs2dSpriteLayer skips this pool's per-sprite projection
   * sweep because the owner drives positioning through flushNativeBatch. */
  isExternallyBatched = false;

  constructor(options: Hs2dSpritePoolConstructorOptions<TItem>) {
    this.id = options.id;
    this.offscreenX = options.offscreenX ?? -1000;
    this.offscreenY = options.offscreenY ?? -1000;
    this.anchor = options.anchor ?? { x: 0, y: 0 };
    const frameCatalog = this.createFrameCatalog(options);
    this.regions = frameCatalog.regions;
    this.frameIds = frameCatalog.frameIds;
    this.framesById = frameCatalog.framesById;
    this.animationsById = frameCatalog.animationsById;
    this.collisionBridge = isDefinitionOptions(options) ? options.collisionBridge : undefined;
    this.isVisible = isLegacyAutomaticOptions(options) ? options.isVisible : undefined;
    this.getRegion = isLegacyAutomaticOptions(options) ? options.getRegion : undefined;
    this.getPosition = isLegacyAutomaticOptions(options) ? options.getPosition : undefined;
    this.collision = isLegacyAutomaticOptions(options) ? options.collision : undefined;
    const initialRegion = this.requireRegion(0);
    const poolSize = Math.max(0, Math.floor(getPoolSize(options)));
    const isAnchorPretranslated = this.applyAnchorPretranslation();
    this.positionOffsetX = isAnchorPretranslated ? 0 : -this.anchor.x;
    this.positionOffsetY = isAnchorPretranslated ? 0 : -this.anchor.y;
    this.isPositionOffsetNeeded = this.positionOffsetX !== 0 || this.positionOffsetY !== 0;
    for (let i = 0; i < poolSize; i++) {
      const handle = options.compositor.NewSprite(this.offscreenX, this.offscreenY, initialRegion, options.zIndex ?? 0);
      handle.SetDrawableFlag(false);
      const sprite = new Hs2dSprite({
        poolId: this.id,
        poolIndex: i,
        handle,
        region: initialRegion,
        regionIndex: 0,
        framesById: this.framesById,
        frameIds: this.frameIds,
        initialFrameId: this.frameIds[0],
        animationsById: this.animationsById,
        collisionBridge: this.collisionBridge,
        anchor: this.anchor,
        isAnchorPretranslated,
      });
      this.entries.push({
        sprite,
        handle,
        region: initialRegion,
        regionIndex: 0,
        isVisible: false,
      });
      this.nativeBatchHandles.push(handle);
      this.nativeBatchRegions.push(initialRegion);
    }
  }

  update(items: TItem[], camera: Hs2dCameraLike = defaultCamera): void {
    if (!this.isVisible || !this.getRegion || !this.getPosition) {
      throw new Error(`Hs2d sprite pool ${this.id} was created for manual show/hide updates`);
    }
    let used = 0;
    for (let i = 0; i < items.length && used < this.entries.length; i++) {
      const item = items[i];
      if (!this.isVisible(item, camera)) {
        continue;
      }
      const entry = this.entries[used];
      const region = this.getRegion(item, used);
      if (entry.region !== region) {
        entry.sprite.setRegion(region, entry.regionIndex);
        entry.region = region;
      }
      const position = this.getPosition(item, camera, used);
      if (this.isPositionOffsetNeeded) {
        entry.handle.MoveTo(floorToInt(position.x + this.positionOffsetX), floorToInt(position.y + this.positionOffsetY));
      } else {
        entry.handle.MoveTo(floorToInt(position.x), floorToInt(position.y));
      }
      if (!entry.isVisible) {
        entry.sprite.show();
        entry.isVisible = true;
      }
      this.updateCollision(entry, item, used);
      used++;
    }
    this.hideUnused(used);
    this.activeSprites = used;
  }

  show(index: number, regionIndex: number, x: number, y: number): void {
    this.setTo(index, regionIndex, x, y);
  }

  setTo(index: number, regionIndex: number, x: number, y: number): void {
    const entry = this.requireEntry(index);
    this.setRegion(index, regionIndex);
    this.setEntryTo(entry, x, y);
  }

  setToCurrent(index: number, x: number, y: number): void {
    this.setEntryTo(this.requireEntry(index), x, y);
  }

  setToCurrentWorld(index: number, worldX: number, worldY: number, camera: Hs2dCameraLike): void {
    this.setEntryTo(this.requireEntry(index), worldX - camera.x, worldY - camera.y);
  }

  setToWorld(index: number, regionIndex: number, worldX: number, worldY: number, camera: Hs2dCameraLike): void {
    const entry = this.requireEntry(index);
    this.setRegion(index, regionIndex);
    this.setEntryTo(entry, worldX - camera.x, worldY - camera.y);
  }

  setBatch(indices: number[], regionIndices: number[], xs: number[], ys: number[], count: number): void {
    let limit = count;
    if (limit > indices.length) limit = indices.length;
    if (limit > regionIndices.length) limit = regionIndices.length;
    if (limit > xs.length) limit = xs.length;
    if (limit > ys.length) limit = ys.length;
    for (let i = 0; i < limit; i++) {
      const entry = this.requireEntry(indices[i]);
      const regionIndex = regionIndices[i];
      if (entry.regionIndex !== regionIndex) {
        const region = this.requireRegion(regionIndex);
        entry.sprite.setRegion(region, regionIndex);
        entry.region = entry.sprite.currentRegion;
        entry.regionIndex = entry.sprite.regionIndex;
      }
      if (!entry.isVisible) {
        entry.sprite.show();
        entry.isVisible = true;
        this.activeSprites++;
      }
      if (this.isPositionOffsetNeeded) {
        entry.handle.MoveTo(floorToInt(xs[i] + this.positionOffsetX), floorToInt(ys[i] + this.positionOffsetY));
      } else {
        entry.handle.MoveTo(floorToInt(xs[i]), floorToInt(ys[i]));
      }
    }
  }

  setCurrentBatch(indices: number[], xs: number[], ys: number[], count: number): void {
    let limit = count;
    if (limit > indices.length) limit = indices.length;
    if (limit > xs.length) limit = xs.length;
    if (limit > ys.length) limit = ys.length;
    for (let i = 0; i < limit; i++) {
      const entry = this.requireEntry(indices[i]);
      if (!entry.isVisible) {
        entry.sprite.show();
        entry.isVisible = true;
        this.activeSprites++;
      }
      if (this.isPositionOffsetNeeded) {
        entry.handle.MoveTo(floorToInt(xs[i] + this.positionOffsetX), floorToInt(ys[i] + this.positionOffsetY));
      } else {
        entry.handle.MoveTo(floorToInt(xs[i]), floorToInt(ys[i]));
      }
    }
  }

  setWorldBatch(indices: number[], regionIndices: number[], worldXs: number[], worldYs: number[], count: number, camera: Hs2dCameraLike): void {
    let limit = count;
    if (limit > indices.length) limit = indices.length;
    if (limit > regionIndices.length) limit = regionIndices.length;
    if (limit > worldXs.length) limit = worldXs.length;
    if (limit > worldYs.length) limit = worldYs.length;
    const cameraX = camera.x;
    const cameraY = camera.y;
    for (let i = 0; i < limit; i++) {
      const entry = this.requireEntry(indices[i]);
      const regionIndex = regionIndices[i];
      if (entry.regionIndex !== regionIndex) {
        const region = this.requireRegion(regionIndex);
        entry.sprite.setRegion(region, regionIndex);
        entry.region = entry.sprite.currentRegion;
        entry.regionIndex = entry.sprite.regionIndex;
      }
      if (!entry.isVisible) {
        entry.sprite.show();
        entry.isVisible = true;
        this.activeSprites++;
      }
      if (this.isPositionOffsetNeeded) {
        entry.handle.MoveTo(floorToInt(worldXs[i] - cameraX + this.positionOffsetX), floorToInt(worldYs[i] - cameraY + this.positionOffsetY));
      } else {
        entry.handle.MoveTo(floorToInt(worldXs[i] - cameraX), floorToInt(worldYs[i] - cameraY));
      }
    }
  }

  setCurrentWorldBatch(indices: number[], worldXs: number[], worldYs: number[], count: number, camera: Hs2dCameraLike): void {
    let limit = count;
    if (limit > indices.length) limit = indices.length;
    if (limit > worldXs.length) limit = worldXs.length;
    if (limit > worldYs.length) limit = worldYs.length;
    const cameraX = camera.x;
    const cameraY = camera.y;
    for (let i = 0; i < limit; i++) {
      const entry = this.requireEntry(indices[i]);
      if (!entry.isVisible) {
        entry.sprite.show();
        entry.isVisible = true;
        this.activeSprites++;
      }
      if (this.isPositionOffsetNeeded) {
        entry.handle.MoveTo(floorToInt(worldXs[i] - cameraX + this.positionOffsetX), floorToInt(worldYs[i] - cameraY + this.positionOffsetY));
      } else {
        entry.handle.MoveTo(floorToInt(worldXs[i] - cameraX), floorToInt(worldYs[i] - cameraY));
      }
    }
  }

  /**
   * OPT-IN native batch flush (same proven pattern as CompositorParticleSystem):
   * position the first `count` pool slots from the parallel (regionIndex, worldX,
   * worldY) arrays and park the previously-active tail — the whole
   * project+MoveTo+SetRegion+SetDrawableFlag sweep in ONE hs_native_roku block
   * instead of `count` interpreted native calls, plus the tail-hide in the same
   * block. Camera projection is computed inside the block. Draw order is unchanged:
   * the pool's sprites keep their z-index and are still composited by the layer's
   * single compositor.Draw(); this only changes HOW slots are positioned, not
   * WHEN/WHERE they are drawn.
   *
   * The caller supplies pre-culled entities in slot order 0..count-1 (visible
   * only). Slots [count, previousActive) are hidden. Anchor pretranslation is
   * applied via the same positionOffsetX/Y as the interpreted path.
   *
   * @hotPath — per-frame; must not allocate after warmup (C2).
   */
  flushNativeBatch(regionIndices: number[], worldXs: number[], worldYs: number[], count: number, camera: Hs2dCameraLike): void {
    const poolSize = this.entries.length;
    if (poolSize === 0) {
      this.activeSprites = 0;
      this.nativeBatchActiveCount = 0;
      return;
    }
    let used = count;
    if (used > poolSize) used = poolSize;
    if (used > regionIndices.length) used = regionIndices.length;
    if (used > worldXs.length) used = worldXs.length;
    if (used > worldYs.length) used = worldYs.length;
    // Resolve the region object per requested regionIndex up front (interpreted,
    // but only `used` lookups; the native block cannot index the ragged region
    // catalog safely). Also mirror entry bookkeeping so a later interpreted path
    // sees consistent region/regionIndex/isVisible state.
    const poolRegions = this.regions;
    const batchRegions = this.nativeBatchRegions;
    for (let i = 0; i < used; i++) {
      let regionIndex = regionIndices[i];
      if (regionIndex < 0 || regionIndex >= poolRegions.length) regionIndex = 0;
      const region = poolRegions[regionIndex];
      batchRegions[i] = region;
      const entry = this.entries[i];
      entry.region = region;
      entry.regionIndex = regionIndex;
      entry.isVisible = true;
    }
    const previousActive = this.nativeBatchActiveCount;
    const handles = this.nativeBatchHandles;
    const offsetX = this.positionOffsetX;
    const offsetY = this.positionOffsetY;
    hs2dFlushSpritePoolNative(handles, batchRegions, worldXs, worldYs, used, previousActive, poolSize, camera, offsetX, offsetY);
    for (let i = used; i < previousActive && i < poolSize; i++) {
      this.entries[i].isVisible = false;
    }
    this.nativeBatchActiveCount = used;
    this.activeSprites = used;
  }

  private setEntryTo(entry: SpritePoolEntry, x: number, y: number): void {
    if (!entry.isVisible) {
      entry.sprite.show();
      entry.isVisible = true;
      this.activeSprites++;
    }
    if (this.isPositionOffsetNeeded) {
      entry.handle.MoveTo(floorToInt(x + this.positionOffsetX), floorToInt(y + this.positionOffsetY));
    } else {
      entry.handle.MoveTo(floorToInt(x), floorToInt(y));
    }
  }

  hide(index: number): void {
    const entry = this.requireEntry(index);
    if (entry.isVisible) {
      entry.sprite.hide(this.offscreenX, this.offscreenY);
      entry.isVisible = false;
      this.activeSprites = Math.max(0, this.activeSprites - 1);
      return;
    }
    entry.sprite.hide(this.offscreenX, this.offscreenY);
  }

  markSpriteVisible(index: number): void {
    const entry = this.requireEntry(index);
    if (!entry.isVisible) {
      entry.isVisible = true;
      this.activeSprites++;
    }
  }

  refreshActiveSpriteCount(): void {
    let activeSprites = 0;
    for (let i = 0; i < this.entries.length; i++) {
      if (this.entries[i].sprite.isVisible) {
        activeSprites++;
      }
    }
    this.activeSprites = activeSprites;
  }

  setActiveSpriteCount(activeSprites: number): void {
    this.activeSprites = activeSprites;
  }

  getSize(): number {
    return this.entries.length;
  }

  move(index: number, x: number, y: number): void {
    const entry = this.requireEntry(index);
    if (this.isPositionOffsetNeeded) {
      entry.handle.MoveTo(floorToInt(x + this.positionOffsetX), floorToInt(y + this.positionOffsetY));
    } else {
      entry.handle.MoveTo(floorToInt(x), floorToInt(y));
    }
  }

  setRegion(index: number, regionIndex: number): void {
    const entry = this.requireEntry(index);
    if (entry.regionIndex === regionIndex) {
      return;
    }
    const region = this.requireRegion(regionIndex);
    entry.sprite.setRegion(region, regionIndex);
    entry.region = entry.sprite.currentRegion;
    entry.regionIndex = entry.sprite.regionIndex;
  }

  getSprite(index: number): Hs2dSprite {
    return this.requireEntry(index).sprite;
  }

  acquire(id: string): Hs2dSprite {
    const acquiredIndex = this.acquiredById[id];
    if (acquiredIndex !== undefined) {
      return this.requireEntry(acquiredIndex).sprite;
    }
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (!entry.isVisible) {
        this.acquiredById[id] = i;
        return entry.sprite;
      }
    }
    throw new Error(`Hs2d sprite pool ${this.id} has no available sprite for ${id}`);
  }

  getOrAcquire(id: string): Hs2dSprite {
    return this.acquire(id);
  }

  getSpriteHandle(index: number): GameSpriteHandle {
    return this.requireEntry(index).handle;
  }

  getStats(): Hs2dSpritePoolStats {
    return {
      id: this.id,
      poolSize: this.entries.length,
      activeSprites: this.activeSprites,
    };
  }

  private updateCollision(entry: SpritePoolEntry, item: TItem, poolIndex: number): void {
    if (!this.collision) {
      return;
    }
    const id = this.collision.idFor(item, poolIndex);
    entry.collisionId = id;
    this.collision.bridge.register({
      id,
      sprite: entry.handle,
      member: this.collision.member,
      collidesWith: this.collision.collidesWith,
      data: this.collision.dataFor(item, poolIndex),
    });
  }

  private hideUnused(used: number): void {
    for (let i = used; i < this.entries.length; i++) {
      const entry = this.entries[i];
      entry.sprite.hide(this.offscreenX, this.offscreenY);
      entry.isVisible = false;
      if (entry.collisionId && this.collision) {
        this.collision.bridge.disable(entry.collisionId);
      }
    }
  }

  private requireEntry(index: number): SpritePoolEntry {
    const entry = this.entries[index];
    if (!entry) {
      throw new Error(`Hs2d sprite pool ${this.id} index out of range: ${index}`);
    }
    return entry;
  }

  private requireRegion(index: number): GameRegionSource {
    const region = this.regions[index];
    if (!region) {
      throw new Error(`Hs2d sprite pool ${this.id} region not found: ${index}`);
    }
    return region;
  }

  private applyAnchorPretranslation(): boolean {
    if (this.anchor.x === 0 && this.anchor.y === 0) {
      return true;
    }
    for (let i = 0; i < this.regions.length; i++) {
      if (!setRegionPretranslation(this.regions[i], -this.anchor.x, -this.anchor.y)) {
        return false;
      }
    }
    return true;
  }

  private createFrameCatalog(options: Hs2dSpritePoolConstructorOptions<TItem>): {
    regions: GameRegionSource[];
    frameIds: string[];
    framesById: Record<string, GameRegionSource>;
    animationsById: Record<string, Hs2dSpriteAnimation>;
  } {
    if (isDefinitionOptions(options)) {
      return createDefinitionFrameCatalog(this.id, options.definition, options.initialFrameId);
    }
    if (isManualOptions(options)) {
      return createManualFrameCatalog(options.regions);
    }
    return createManualFrameCatalog([options.initialRegion]);
  }
}

function isManualOptions<TItem>(options: Hs2dSpritePoolConstructorOptions<TItem>): options is Hs2dSpritePoolManualOptions {
  return 'regions' in options;
}

function isDefinitionOptions<TItem>(options: Hs2dSpritePoolConstructorOptions<TItem>): options is Hs2dSpritePoolDefinitionOptions {
  return 'definition' in options;
}

function isLegacyAutomaticOptions<TItem>(options: Hs2dSpritePoolConstructorOptions<TItem>): options is Hs2dSpritePoolOptions<TItem> {
  return 'initialRegion' in options;
}

function getPoolSize<TItem>(options: Hs2dSpritePoolConstructorOptions<TItem>): number {
  if (isDefinitionOptions(options)) {
    return options.capacity ?? options.size ?? 0;
  }
  if (isManualOptions(options)) {
    return options.size;
  }
  return options.poolSize;
}

function createManualFrameCatalog(regions: GameRegionSource[]): {
  regions: GameRegionSource[];
  frameIds: string[];
  framesById: Record<string, GameRegionSource>;
  animationsById: Record<string, Hs2dSpriteAnimation>;
} {
  const frameIds: string[] = [];
  const framesById: Record<string, GameRegionSource> = {};
  for (let i = 0; i < regions.length; i++) {
    const frameId = String(i);
    frameIds.push(frameId);
    framesById[frameId] = regions[i];
  }
  return { regions, frameIds, framesById, animationsById: {} };
}

function createDefinitionFrameCatalog(poolId: string, definition: Hs2dSpriteDefinition, initialFrameId: string): {
  regions: GameRegionSource[];
  frameIds: string[];
  framesById: Record<string, GameRegionSource>;
  animationsById: Record<string, Hs2dSpriteAnimation>;
} {
  const regions: GameRegionSource[] = [];
  const frameIds: string[] = [];
  const framesById: Record<string, GameRegionSource> = {};
  for (let i = 0; i < definition.frames.length; i++) {
    const frame = definition.frames[i];
    if (framesById[frame.id]) {
      throw new Error(`Hs2d sprite pool ${poolId} duplicate frame: ${frame.id}`);
    }
    if (frame.width <= 0 || frame.height <= 0) {
      throw new Error(`Hs2d sprite pool ${poolId} invalid frame size: ${frame.id}`);
    }
    // @ts-expect-error - Roku roRegion accepts bitmap region args, but the shared global overload is narrower.
    const region = CreateObject<GameRegionSource>('roRegion', definition.source, frame.x, frame.y, frame.width, frame.height);
    regions.push(region);
    frameIds.push(frame.id);
    framesById[frame.id] = region;
  }
  if (!framesById[initialFrameId]) {
    throw new Error(`Hs2d sprite pool ${poolId} initial frame not found: ${initialFrameId}`);
  }
  const initialIndex = frameIds.indexOf(initialFrameId);
  if (initialIndex > 0) {
    const region = regions[initialIndex];
    regions.splice(initialIndex, 1);
    frameIds.splice(initialIndex, 1);
    regions.unshift(region);
    frameIds.unshift(initialFrameId);
  }
  const animationsById: Record<string, Hs2dSpriteAnimation> = {};
  const animations = definition.animations ?? [];
  for (let i = 0; i < animations.length; i++) {
    const animation = animations[i];
    if (animationsById[animation.id]) {
      throw new Error(`Hs2d sprite pool ${poolId} duplicate animation: ${animation.id}`);
    }
    if (animation.frameDurationMs <= 0) {
      throw new Error(`Hs2d sprite pool ${poolId} animation ${animation.id} has invalid frame duration`);
    }
    for (let frameIndex = 0; frameIndex < animation.frames.length; frameIndex++) {
      const frameId = animation.frames[frameIndex];
      if (!framesById[frameId]) {
        throw new Error(`Hs2d sprite pool ${poolId} animation ${animation.id} references missing frame: ${frameId}`);
      }
    }
    animationsById[animation.id] = animation;
  }
  return { regions, frameIds, framesById, animationsById };
}

// Module-level so the native block sees plain locals (the hs_native_roku body
// reads parameters by name). Projects world->screen, positions+shows the first
// `used` handles, and hides slots [used, previousActive) that were active last
// frame. The trailing TypeScript loops are the web/test path.
function hs2dFlushSpritePoolNative(
  handles: GameSpriteHandle[],
  regions: GameRegionSource[],
  worldXs: number[],
  worldYs: number[],
  used: number,
  previousActive: number,
  poolSize: number,
  camera: Hs2dCameraLike,
  offsetX: number,
  offsetY: number
): void {
  hs_native_roku(`
    cameraScale = camera.scale
    if cameraScale = invalid then cameraScale = 1
    cameraX = camera.x
    cameraY = camera.y
    i = 0
    while i < used
      handle = handles[i]
      handle.SetRegion(regions[i])
      handle.MoveTo(Int((worldXs[i] - cameraX) * cameraScale + offsetX), Int((worldYs[i] - cameraY) * cameraScale + offsetY))
      handle.SetDrawableFlag(true)
      i++
    end while
    tail = previousActive
    if tail > poolSize then tail = poolSize
    while i < tail
      handle = handles[i]
      handle.SetDrawableFlag(false)
      handle.MoveTo(-1000, -1000)
      i++
    end while
    return invalid
  `);
  const cameraScale = camera.scale;
  const cameraX = camera.x;
  const cameraY = camera.y;
  for (let i = 0; i < used; i++) {
    const handle = handles[i];
    handle.SetRegion(regions[i]);
    handle.MoveTo(
      floorToInt((worldXs[i] - cameraX) * cameraScale + offsetX),
      floorToInt((worldYs[i] - cameraY) * cameraScale + offsetY)
    );
    handle.SetDrawableFlag(true);
  }
  let tail = previousActive;
  if (tail > poolSize) tail = poolSize;
  for (let i = used; i < tail; i++) {
    const handle = handles[i];
    handle.SetDrawableFlag(false);
    handle.MoveTo(-1000, -1000);
  }
}

const defaultCamera: Hs2dCameraLike = {
  x: 0,
  y: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  scale: 1,
  toScreenX: (x: number) => x,
  toScreenY: (y: number) => y,
};

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}

function setRegionPretranslation(region: GameRegionSource, x: number, y: number): boolean {
  const translatedRegion = region as GameRegionSource & { SetPretranslation(x: number, y: number): void };
  translatedRegion.SetPretranslation(x, y);
  return true;
}
