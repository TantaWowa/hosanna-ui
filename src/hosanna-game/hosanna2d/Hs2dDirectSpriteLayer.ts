import type { GameCamera } from '../camera/GameCamera';
import type { GameRegionSource, GameScreen } from '../core/types';
import { BaseSceneLayer } from '../scene';
import type { Hs2dSpriteAnchor } from './Hs2dSprite';
import type { Hs2dSpritePoolStats } from './types';

export interface Hs2dDirectSpriteLayerOptions {
  id: string;
  /** Default world-space cull padding inherited by groups. */
  cullPadding?: number;
}

export interface Hs2dDirectSpriteGroupOptions {
  id: string;
  /** Stable frame catalog. Frame selection is the numeric array index. */
  regions: GameRegionSource[];
  /** Groups compose from low to high z; equal-z groups keep insertion order. */
  zIndex?: number;
  /** World-position anchor in unscaled region pixels. */
  anchor?: Hs2dSpriteAnchor;
  /** World-space camera padding; defaults to the owning layer's value. */
  cullPadding?: number;
  initialFrameIndex?: number;
  initialScale?: number;
}

/**
 * Lightweight logical sprite for {@link Hs2dDirectSpriteLayer}. It keeps only
 * retained state; projection and drawing are owned by the group/layer.
 */
export class Hs2dDirectSprite {
  worldX = 0;
  worldY = 0;
  frameIndex: number;
  scale: number;
  isVisible = false;
  isCameraVisible = false;

  projectedX = 0;
  projectedY = 0;
  projectedScale = 1;
  currentRegion: GameRegionSource;
  frameWidth: number;
  frameHeight: number;

  constructor(
    readonly index: number,
    private readonly regions: GameRegionSource[],
    private readonly regionWidths: number[],
    private readonly regionHeights: number[],
    initialFrameIndex: number,
    initialScale: number,
  ) {
    this.frameIndex = initialFrameIndex;
    this.scale = initialScale;
    this.currentRegion = regions[initialFrameIndex];
    this.frameWidth = regionWidths[initialFrameIndex];
    this.frameHeight = regionHeights[initialFrameIndex];
  }

  setFrameIndex(frameIndex: number): void {
    if (frameIndex === this.frameIndex) {
      return;
    }
    if (frameIndex < 0 || frameIndex >= this.regions.length || frameIndex !== Math.floor(frameIndex)) {
      throw new Error('Hs2d direct sprite frame index out of range: ' + frameIndex);
    }
    this.frameIndex = frameIndex;
    this.currentRegion = this.regions[frameIndex];
    this.frameWidth = this.regionWidths[frameIndex];
    this.frameHeight = this.regionHeights[frameIndex];
  }

  setWorldPosition(worldX: number, worldY: number): void {
    this.worldX = worldX;
    this.worldY = worldY;
  }

  setVisible(isVisible: boolean): void {
    this.isVisible = isVisible;
    if (!isVisible) {
      this.isCameraVisible = false;
    }
  }

  setScale(scale: number): void {
    if (scale <= 0) {
      throw new Error('Hs2d direct sprite scale must be greater than zero');
    }
    this.scale = scale;
  }
}

/**
 * Ordered direct-draw sprite group. Logical slots grow only when a caller asks
 * for a new index; stable frames reuse the same objects and allocate nothing.
 */
export class Hs2dDirectSpriteGroup {
  readonly id: string;
  readonly zIndex: number;

  private readonly regions: GameRegionSource[];
  private readonly regionWidths: number[] = [];
  private readonly regionHeights: number[] = [];
  private readonly anchorX: number;
  private readonly anchorY: number;
  private readonly cullPadding: number;
  private readonly initialFrameIndex: number;
  private readonly initialScale: number;
  private readonly sprites: Hs2dDirectSprite[] = [];
  private activeSprites = 0;

  constructor(options: Hs2dDirectSpriteGroupOptions, layerCullPadding: number) {
    if (options.regions.length === 0) {
      throw new Error('Hs2d direct sprite group ' + options.id + ' requires at least one region');
    }
    const initialFrameIndex = options.initialFrameIndex ?? 0;
    if (initialFrameIndex < 0 || initialFrameIndex >= options.regions.length || initialFrameIndex !== Math.floor(initialFrameIndex)) {
      throw new Error('Hs2d direct sprite group ' + options.id + ' initial frame index out of range: ' + initialFrameIndex);
    }
    const initialScale = options.initialScale ?? 1;
    if (initialScale <= 0) {
      throw new Error('Hs2d direct sprite group ' + options.id + ' initial scale must be greater than zero');
    }
    this.id = options.id;
    this.zIndex = options.zIndex ?? 0;
    this.regions = options.regions;
    this.anchorX = options.anchor?.x ?? 0;
    this.anchorY = options.anchor?.y ?? 0;
    this.cullPadding = options.cullPadding ?? layerCullPadding;
    this.initialFrameIndex = initialFrameIndex;
    this.initialScale = initialScale;
    for (let i = 0; i < this.regions.length; i++) {
      this.regionWidths.push(this.regions[i].GetWidth());
      this.regionHeights.push(this.regions[i].GetHeight());
    }
  }

  /**
   * Return the stable logical slot at `index`, growing through that index when
   * an entity array expands. New slots start hidden.
   */
  getOrCreateSprite(index: number): Hs2dDirectSprite {
    if (index < 0 || index !== Math.floor(index)) {
      throw new Error('Hs2d direct sprite index must be a non-negative integer: ' + index);
    }
    while (this.sprites.length <= index) {
      this.sprites.push(new Hs2dDirectSprite(
        this.sprites.length,
        this.regions,
        this.regionWidths,
        this.regionHeights,
        this.initialFrameIndex,
        this.initialScale,
      ));
    }
    return this.sprites[index];
  }

  getSprite(index: number): Hs2dDirectSprite | undefined {
    return this.sprites[index];
  }

  /** Hide every allocated slot from `count` onward without shrinking the pool. */
  hideFrom(count: number): void {
    let first = Math.floor(count);
    if (first < 0) {
      first = 0;
    }
    for (let i = first; i < this.sprites.length; i++) {
      this.sprites[i].setVisible(false);
    }
  }

  getStats(): Hs2dSpritePoolStats {
    return {
      id: this.id,
      poolSize: this.sprites.length,
      activeSprites: this.activeSprites,
    };
  }

  /** @hotPath — camera projection/culling; stable frames allocate nothing. */
  update(camera: GameCamera): void {
    let cameraScale = camera.scale;
    if (cameraScale < 0.1) {
      cameraScale = 0.1;
    }
    const padding = this.cullPadding;
    const cameraLeft = camera.x - padding;
    const cameraTop = camera.y - padding;
    const cameraRight = camera.x + camera.viewportWidth / cameraScale + padding;
    const cameraBottom = camera.y + camera.viewportHeight / cameraScale + padding;
    let active = 0;
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      if (!sprite.isVisible) {
        sprite.isCameraVisible = false;
        continue;
      }
      const spriteScale = sprite.scale;
      const left = sprite.worldX - this.anchorX * spriteScale;
      const top = sprite.worldY - this.anchorY * spriteScale;
      const right = left + sprite.frameWidth * spriteScale;
      const bottom = top + sprite.frameHeight * spriteScale;
      if (right < cameraLeft || left > cameraRight || bottom < cameraTop || top > cameraBottom) {
        sprite.isCameraVisible = false;
        continue;
      }
      sprite.isCameraVisible = true;
      // Match the direct SpriteSheetDrawHelper path and static-tile camera
      // quantization so actors do not shimmer one pixel against the terrain
      // while the camera moves through fractional world coordinates.
      sprite.projectedX = Math.round((left - camera.x) * cameraScale);
      sprite.projectedY = Math.round((top - camera.y) * cameraScale);
      sprite.projectedScale = cameraScale * spriteScale;
      active++;
    }
    this.activeSprites = active;
  }

  /** @hotPath — direct region blits in stable slot order; no surface/compositor. */
  compose(screen: GameScreen): void {
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      if (!sprite.isVisible || !sprite.isCameraVisible) {
        continue;
      }
      screen.DrawScaledObject(
        sprite.projectedX,
        sprite.projectedY,
        sprite.projectedScale,
        sprite.projectedScale,
        sprite.currentRegion,
      );
    }
  }
}

/**
 * Surface-less retained sprite layer for maps with few actors. Unlike
 * Hs2dSpriteLayer it does not clear/render/scale a viewport-sized alpha bitmap;
 * each visible cached region is projected and blitted straight to GameScreen.
 *
 * @hotPath update/compose run per frame and allocate nothing after group slots
 * have reached their high-water mark.
 */
export class Hs2dDirectSpriteLayer extends BaseSceneLayer {
  private readonly groups: Hs2dDirectSpriteGroup[] = [];
  private readonly cullPadding: number;

  constructor(options: Hs2dDirectSpriteLayerOptions) {
    super(options.id);
    this.cullPadding = options.cullPadding ?? 0;
  }

  addSpriteGroup(options: Hs2dDirectSpriteGroupOptions): Hs2dDirectSpriteGroup {
    for (let i = 0; i < this.groups.length; i++) {
      if (this.groups[i].id === options.id) {
        throw new Error('Hs2d direct sprite group already exists: ' + options.id);
      }
    }
    const group = new Hs2dDirectSpriteGroup(options, this.cullPadding);
    let insertIndex = this.groups.length;
    for (let i = 0; i < this.groups.length; i++) {
      if (group.zIndex < this.groups[i].zIndex) {
        insertIndex = i;
        break;
      }
    }
    this.groups.push(group);
    for (let i = this.groups.length - 1; i > insertIndex; i--) {
      this.groups[i] = this.groups[i - 1];
    }
    this.groups[insertIndex] = group;
    return group;
  }

  getSpriteGroupStats(): Hs2dSpritePoolStats[] {
    const stats: Hs2dSpritePoolStats[] = [];
    for (let i = 0; i < this.groups.length; i++) {
      stats.push(this.groups[i].getStats());
    }
    return stats;
  }

  /** @hotPath — per-frame group projection; must not allocate. */
  override update(camera: GameCamera): void {
    for (let i = 0; i < this.groups.length; i++) {
      this.groups[i].update(camera);
    }
  }

  /** @hotPath — low-to-high z direct composition; must not allocate. */
  override compose(screen: GameScreen): void {
    for (let i = 0; i < this.groups.length; i++) {
      this.groups[i].compose(screen);
    }
  }

  dispose(): void {
    this.groups.length = 0;
  }
}
