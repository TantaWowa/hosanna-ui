import type { GameBitmapSource, GameRegionSource, GameScreen } from '../core/types';
import type { ParallaxSpriteItemOptions, ParallaxSpriteGroup } from '../scene';
import { Hs2dAssetGate } from './game/Hs2dAssetGate';
import type { Hs2dChunkedTileLayer } from './Hs2dChunkedTileLayer';
import type { Hs2dCollisionBridge } from './Hs2dCollisionBridge';
import type { Hs2dSpriteFrame } from './Hs2dSprite';
import { Hs2dSpriteLayer, type Hs2dLayerSprite, type Hs2dSpriteGroup } from './Hs2dSpriteLayer';
import type { Hs2dStaticTileLayer } from './Hs2dStaticTileLayer';
import type { Hs2dTileLayer } from './Hs2dTileLayer';
import { Hs2dWorld } from './Hs2dWorld';
import type { Hs2dLevel, Hs2dLevelImageLayer, Hs2dLevelObject, Hs2dLevelTileLayer, Hs2dPropertySource } from './level/Hs2dLevel';
import type { Hs2dParsedObjectGroup } from './level/Hs2dTiledLevel';

export interface Hs2dWorldEntityBinding {
  /** Physical sprite budget; the group virtualizes any number of placed objects over it. */
  capacity: number;
  /** Atlas asset name registered on the asset gate. */
  asset: string;
  frames: Hs2dSpriteFrame[];
  initialFrameId: string;
  /** Hosting sprite layer id; defaults to the builder's foreground layer. */
  layer?: string;
  boundsWidth?: number;
  boundsHeight?: number;
  anchor?: { x: number; y: number };
  zIndex?: number;
  collisionBridge?: Hs2dCollisionBridge;
  /** Build-time hook, once per placed object, to write initial entity state. */
  spawn?: (object: Hs2dLevelObject, sprite: Hs2dLayerSprite, index: number, level: Hs2dLevel) => void;
}

export type Hs2dTileLayerBuildMode = 'auto' | 'dynamic' | 'static' | 'cached';

export interface Hs2dTileLayerChunkSize {
  width?: number;
  height?: number;
}

export interface Hs2dWorldFromLevelOptions {
  level: Hs2dLevel;
  /** Must be ready (poll() === true) before building. */
  assets: Hs2dAssetGate;
  viewportWidth: number;
  viewportHeight: number;
  cameraX?: number;
  cameraY?: number;
  /** Origin for parallax strips; defaults to cameraX/cameraY. */
  parallaxOriginX?: number;
  parallaxOriginY?: number;
  scale?: number;
  /** Fallback when the map has no hs2d:clearColor property. */
  clearColor?: number;
  /** Default foreground sprite layer configuration. */
  spriteLayerId?: string;
  cullPadding?: number;
  zoomScaleRatio?: number;
  projectionScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
  isScaleFromTopLeft?: boolean;
  tileLayerModes?: Record<string, Hs2dTileLayerBuildMode>;
  tileLayerChunkSizes?: Record<string, Hs2dTileLayerChunkSize>;
  offscreenX?: number;
  offscreenY?: number;
  /** Asset name for the tileset image; defaults to the tileset name in the map. */
  tilesetAsset?: string;
  /**
   * Visual scale baked into tile/entity art at build time (one-time bitmap
   * scale). Compositor sprites cannot scale art per frame, so a camera scale
   * needs matching pre-scaled regions — positions project at camera.scale and
   * the art must be authored (or baked) at the same scale. Default 1.
   */
  worldArtScale?: number;
  /** Decor frame name → asset name; defaults to the frame name itself. */
  decorFrames?: Record<string, string>;
  /** Object class → entity binding for hs2d:role 'entities' layers. */
  entities?: Record<string, Hs2dWorldEntityBinding>;
  hud?: { drawHud(screen: GameScreen): void };
}

export interface Hs2dBuiltWorld {
  world: Hs2dWorld;
  level: Hs2dLevel;
  /** The builder's default foreground sprite layer (created on first need). */
  spriteLayer: Hs2dSpriteLayer | undefined;
  tileLayers: Record<string, Hs2dTileLayer | Hs2dStaticTileLayer | Hs2dChunkedTileLayer>;
  tileRegions: GameRegionSource[];
  decorGroups: Record<string, ParallaxSpriteGroup>;
  entityGroups: Record<string, Hs2dSpriteGroup>;
  entitySprites: Record<string, Hs2dLayerSprite[]>;
  /** Object classes placed in the map with no binding — diagnostics, not an error. */
  unboundEntityTypes: string[];
}

const DEFAULT_SPRITE_LAYER_ID = 'hs2d-foreground';
const DEFAULT_OFFSCREEN = -1000;
const DEFAULT_CULL_PADDING = 128;
const DEFAULT_DECOR_CULL_PADDING_X = 512;
const DEFAULT_DECOR_CULL_PADDING_Y = 512;
const DEFAULT_TILE_POOL_PADDING = 2;
const LAYER_Z_STRIDE = 10;
// Largest dynamic tile pool 'auto' accepts before switching a layer to cached
// chunks. A full 1080p window of 32px tiles at scale 1.0 is ~2.4k tiles (the
// proven dynamic path); 4096 allows mild zoom-out, beyond that the per-tile
// recycle loop can't hold 60fps on device (docs/reports/roku-game-compiler-slowness.md).
const AUTO_MAX_DYNAMIC_POOL_TILES = 4096;

/**
 * Tier 1 construction: builds an Hs2dWorld from a parsed Tiled level plus
 * code-side bindings. The map is read exactly once, here, at build time —
 * layer file order becomes render order, image layers become sky/parallax
 * strips, tile layers become static or dynamic tile layers, and object layers
 * become decor sprites or bound entity groups. Everything is allocated before
 * this function returns; nothing reads the level during the frame loop.
 *
 * Implemented on the public imperative Hs2dWorld API (Tier 2), which remains
 * available for games without maps.
 */
export class Hs2dWorldBuilder {
  static fromLevel(options: Hs2dWorldFromLevelOptions): Hs2dBuiltWorld {
    return new Hs2dWorldBuilder(options).build();
  }

  private readonly level: Hs2dLevel;
  private readonly assets: Hs2dAssetGate;
  private readonly offscreenX: number;
  private readonly offscreenY: number;
  private readonly spriteLayerId: string;
  private readonly decorRegionsByAsset: Record<string, GameRegionSource> = {};
  private world!: Hs2dWorld;
  private spriteLayer: Hs2dSpriteLayer | undefined;
  private tileRegions: GameRegionSource[] = [];
  private readonly tileLayers: Record<string, Hs2dTileLayer | Hs2dStaticTileLayer | Hs2dChunkedTileLayer> = {};
  private readonly decorGroups: Record<string, ParallaxSpriteGroup> = {};
  private readonly entityGroups: Record<string, Hs2dSpriteGroup> = {};
  private readonly entitySprites: Record<string, Hs2dLayerSprite[]> = {};
  private readonly unboundEntityTypes: string[] = [];

  private constructor(private readonly options: Hs2dWorldFromLevelOptions) {
    this.level = options.level;
    this.assets = options.assets;
    this.offscreenX = options.offscreenX ?? DEFAULT_OFFSCREEN;
    this.offscreenY = options.offscreenY ?? DEFAULT_OFFSCREEN;
    this.spriteLayerId = options.spriteLayerId ?? DEFAULT_SPRITE_LAYER_ID;
  }

  private build(): Hs2dBuiltWorld {
    if (!this.assets.poll()) {
      throw new Error('Hs2dWorldBuilder requires a ready asset gate; missing: ' + this.assets.getMissingNames().join(', '));
    }
    const level = this.level;
    this.world = Hs2dWorld.create({
      x: this.options.cameraX ?? 0,
      y: this.options.cameraY ?? 0,
      viewportWidth: this.options.viewportWidth,
      viewportHeight: this.options.viewportHeight,
      scale: this.options.scale ?? 1,
      worldWidth: level.worldWidth,
      worldHeight: level.worldHeight,
      clearColor: this.resolveClearColor(),
    });
    for (let i = 0; i < level.layerOrder.length; i++) {
      const ref = level.layerOrder[i];
      if (ref.kind === 'image') {
        this.buildImageLayer(level.getImageLayer(ref.id), i);
      } else if (ref.kind === 'tile') {
        this.buildTileLayer(level.getTileLayer(ref.id), i);
      } else {
        this.buildObjectLayer(level.getObjectGroup(ref.id), i);
      }
    }
    if (this.options.hud) {
      this.world.addHud(this.options.hud);
    }
    return {
      world: this.world,
      level,
      spriteLayer: this.spriteLayer,
      tileLayers: this.tileLayers,
      tileRegions: this.tileRegions,
      decorGroups: this.decorGroups,
      entityGroups: this.entityGroups,
      entitySprites: this.entitySprites,
      unboundEntityTypes: this.unboundEntityTypes,
    };
  }

  private resolveClearColor(): number {
    const mapColor = parseHs2dColorProperty(this.level.properties['hs2d:clearColor']);
    if (mapColor !== undefined) return mapColor;
    return this.options.clearColor ?? 0x000000ff;
  }

  private buildImageLayer(layer: Hs2dLevelImageLayer | undefined, order: number): void {
    if (!layer || !layer.visible) return;
    const assetName = this.level.getStringProperty(layer, 'hs2d:asset', layer.id);
    const role = this.level.getStringProperty(layer, 'hs2d:role', 'parallax');
    if (role === 'sky') {
      const skyClearColor = parseHs2dColorProperty(layer.properties['hs2d:clearColor']) ?? this.resolveClearColor();
      // Maps are screen-agnostic: the sky always composes screen-fit (one
      // build-time scale blit; identity when the art already matches).
      this.world.addSky({
        source: this.fitBitmap(this.assets.requireBitmap(assetName), this.options.viewportWidth, this.options.viewportHeight),
        clearColor: skyClearColor,
      });
      return;
    }
    // hs2d:designHeight declares the screen height the strip art was authored
    // for; the builder rescales the bitmap and every pixel-space option once at
    // build time so one map serves 720p and 1080p screens alike.
    let source = this.assets.requireBitmap(assetName);
    const designHeight = this.level.getNumberProperty(layer, 'hs2d:designHeight', 0);
    let fit = 1;
    if (designHeight > 0 && designHeight !== this.options.viewportHeight) {
      fit = this.options.viewportHeight / designHeight;
      source = this.fitBitmap(source, Math.round(source.GetWidth() * fit), Math.round(source.GetHeight() * fit));
    }
    // hs2d:compose 'direct' skips the intermediate surface entirely — one
    // clipped blit per frame instead of sprite-move + surface render + compose.
    if (this.level.getStringProperty(layer, 'hs2d:compose', 'surface') === 'direct') {
      // World-space bottom anchor (see Hs2dDirectParallaxLayer): world pixels,
      // so NOT design-fit scaled — the camera projection handles resolution.
      const anchorBottomWorldY = this.level.getNumberProperty(layer, 'hs2d:anchorBottomWorldY', -1);
      const anchorWorldHeight = this.level.getNumberProperty(layer, 'hs2d:anchorWorldHeight', -1);
      this.world.addDirectParallaxLayer({
        id: layer.id,
        source,
        parallaxX: layer.parallaxX,
        parallaxY: layer.parallaxY,
        cameraOriginX: this.options.parallaxOriginX ?? this.options.cameraX ?? 0,
        cameraOriginY: this.options.parallaxOriginY ?? this.options.cameraY ?? 0,
        drawX: Math.floor(layer.offsetX * fit),
        drawY: Math.floor(layer.offsetY * fit),
        scrollSlack: Math.round(this.level.getNumberProperty(layer, 'hs2d:scrollSlack', 0) * fit),
        driftXPxPerSec: this.level.getNumberProperty(layer, 'hs2d:driftX', 0) * fit,
        anchorBottomWorldY: anchorBottomWorldY >= 0 ? anchorBottomWorldY : undefined,
        anchorWorldHeight: anchorWorldHeight > 0 ? anchorWorldHeight : undefined,
      });
      return;
    }
    const surfaceWidth = Math.round(this.level.getNumberProperty(layer, 'hs2d:surfaceWidth', source.GetWidth()) * fit);
    const surfaceHeight = Math.round(this.level.getNumberProperty(layer, 'hs2d:surfaceHeight', source.GetHeight()) * fit);
    const zIndex = this.level.getNumberProperty(layer, 'hs2d:z', -1);
    this.world.addParallaxLayer({
      id: layer.id,
      source,
      surfaceWidth,
      surfaceHeight,
      drawX: Math.floor(layer.offsetX * fit),
      drawY: Math.floor(layer.offsetY * fit),
      parallaxX: layer.parallaxX,
      parallaxY: layer.parallaxY,
      cameraOriginX: this.options.parallaxOriginX ?? this.options.cameraX ?? 0,
      cameraOriginY: this.options.parallaxOriginY ?? this.options.cameraY ?? 0,
      scrollSlack: Math.round(this.level.getNumberProperty(layer, 'hs2d:scrollSlack', 0) * fit),
      driftXPxPerSec: this.level.getNumberProperty(layer, 'hs2d:driftX', 0) * fit,
      repeatHeight: layer.repeatY ? surfaceHeight : undefined,
      isSideLayer: false,
      zoomScaleRatio: this.level.getNumberProperty(layer, 'hs2d:zoomScaleRatio', 0),
      minScale: this.level.getNumberProperty(layer, 'hs2d:minScale', 1),
      maxScale: this.level.getNumberProperty(layer, 'hs2d:maxScale', 1),
      zIndex: zIndex >= 0 ? zIndex : undefined,
      mode: 'auto',
    });
  }

  /** Build-time screen-fit scale; returns the source untouched when it already fits. */
  private fitBitmap(source: GameBitmapSource, width: number, height: number): GameBitmapSource {
    if (source.GetWidth() === width && source.GetHeight() === height) {
      return source;
    }
    const scaled = CreateObject<GameBitmapSource & {
      Clear(color?: number): void;
      DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
    }>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
    scaled.Clear(0x00000000);
    scaled.DrawScaledObject(0, 0, width / source.GetWidth(), height / source.GetHeight(), source);
    return scaled;
  }

  private buildTileLayer(layer: Hs2dLevelTileLayer | undefined, order: number): void {
    if (!layer || layer.visible === false) return;
    const regions = this.ensureTileRegions();
    const mode = this.resolveTileLayerMode(layer);
    if (mode === 'static') {
      this.tileLayers[layer.id] = this.world.addTileLayer({
        id: layer.id,
        mode: 'static',
        tileWidth: this.level.tileWidth,
        tileHeight: this.level.tileHeight,
        worldColumns: this.level.width,
        worldRows: this.level.height,
        tileKinds: layer.tileKinds,
        regions,
        allowLargeWorldSurface: this.level.getBooleanProperty(layer, 'hs2d:allowLargeWorldSurface', false),
        clearColor: parseHs2dColorProperty(layer.properties?.['hs2d:clearColor']),
        viewportClearColor: parseHs2dColorProperty(layer.properties?.['hs2d:viewportClearColor']),
      });
      return;
    }
    if (mode === 'cached') {
      const chunkSize = this.options.tileLayerChunkSizes?.[layer.id];
      this.tileLayers[layer.id] = this.world.addTileLayer({
        id: layer.id,
        mode: 'cached',
        tileWidth: this.level.tileWidth,
        tileHeight: this.level.tileHeight,
        worldColumns: this.level.width,
        worldRows: this.level.height,
        tileKinds: layer.tileKinds,
        regions,
        chunkWidth: chunkSize?.width ?? this.level.getNumberProperty(layer, 'hs2d:chunkWidth', 512),
        chunkHeight: chunkSize?.height ?? this.level.getNumberProperty(layer, 'hs2d:chunkHeight', 512),
        surfaceClearColor: parseHs2dColorProperty(layer.properties?.['hs2d:clearColor']),
      });
      return;
    }
    this.tileLayers[layer.id] = this.world.addTileLayer({
      id: layer.id,
      mode: 'auto',
      layer: this.resolveSpriteLayer(layer),
      tileWidth: this.level.tileWidth,
      tileHeight: this.level.tileHeight,
      worldColumns: this.level.width,
      worldRows: this.level.height,
      tileKinds: layer.tileKinds,
      regions,
      minScale: this.options.minScale,
      projectionScaleRatio: this.options.projectionScaleRatio,
      poolPadding: this.level.getNumberProperty(layer, 'hs2d:poolPadding', DEFAULT_TILE_POOL_PADDING),
      zIndex: this.level.getNumberProperty(layer, 'hs2d:z', order * LAYER_Z_STRIDE),
      offscreenX: this.offscreenX,
      offscreenY: this.offscreenY,
    });
  }

  private getTileLayerMode(layer: Hs2dLevelTileLayer): Hs2dTileLayerBuildMode {
    const override = this.options.tileLayerModes?.[layer.id];
    if (override) return override;
    const mode = this.level.getStringProperty(layer, 'hs2d:mode', 'auto');
    if (mode === 'auto' || mode === 'dynamic' || mode === 'static' || mode === 'cached') {
      return mode;
    }
    return 'auto';
  }

  /**
   * 'auto' picks dynamic pooled tiles while the zoom envelope keeps the pool
   * small, and cached chunk surfaces once zooming out would make the per-tile
   * recycle loop the frame budget. Mirrors Hs2dTileLayer's own pool sizing
   * (viewport / minScale window + padding) so the estimate matches what the
   * dynamic layer would actually allocate and walk every frame.
   */
  private resolveTileLayerMode(layer: Hs2dLevelTileLayer): Hs2dTileLayerBuildMode {
    const mode = this.getTileLayerMode(layer);
    if (mode !== 'auto') {
      return mode;
    }
    return this.getWorstCaseDynamicPoolTiles(layer) > AUTO_MAX_DYNAMIC_POOL_TILES ? 'cached' : 'auto';
  }

  private getWorstCaseDynamicPoolTiles(layer: Hs2dLevelTileLayer): number {
    const minScale = Math.max(0.1, this.options.minScale ?? 1);
    const poolPadding = this.level.getNumberProperty(layer, 'hs2d:poolPadding', DEFAULT_TILE_POOL_PADDING);
    const columns = Math.floor(this.options.viewportWidth / minScale / this.level.tileWidth) + poolPadding * 2;
    const rows = Math.floor(this.options.viewportHeight / minScale / this.level.tileHeight) + poolPadding * 2;
    return columns * rows;
  }

  private buildObjectLayer(layer: Hs2dParsedObjectGroup | undefined, order: number): void {
    if (!layer || layer.visible === false) return;
    const role = this.level.getStringProperty(layer, 'hs2d:role', 'entities');
    if (role === 'decor') {
      this.buildDecorLayer(layer, order);
    } else if (role === 'entities') {
      this.buildEntityLayer(layer, order);
    }
    // 'zones' and unknown roles stay data-only; games query the level directly.
  }

  private buildDecorLayer(layer: Hs2dParsedObjectGroup, order: number): void {
    const specs = this.level.getParallaxSpriteSpecs(layer.id, {
      parallaxX: layer.parallaxX ?? 1,
      parallaxY: layer.parallaxY ?? 1,
      zIndex: this.level.getNumberProperty(layer, 'hs2d:z', order * LAYER_Z_STRIDE),
      cullPaddingX: this.level.getNumberProperty(layer, 'hs2d:cullPaddingX', DEFAULT_DECOR_CULL_PADDING_X),
      cullPaddingY: this.level.getNumberProperty(layer, 'hs2d:cullPaddingY', DEFAULT_DECOR_CULL_PADDING_Y),
    });
    const items: ParallaxSpriteItemOptions[] = [];
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      items.push({
        source: this.resolveDecorRegion(spec.frame, layer.id),
        worldX: spec.worldX,
        worldY: spec.worldY,
        parallaxX: spec.parallaxX,
        parallaxY: spec.parallaxY,
        zIndex: spec.zIndex,
        cullPaddingX: spec.cullPaddingX,
        cullPaddingY: spec.cullPaddingY,
      });
    }
    this.ensureSpriteLayer();
    this.decorGroups[layer.id] = this.world.addParallaxSprites({
      id: layer.id,
      layer: this.resolveSpriteLayer(layer),
      items,
      offscreenX: this.offscreenX,
      offscreenY: this.offscreenY,
    });
  }

  private buildEntityLayer(layer: Hs2dParsedObjectGroup, order: number): void {
    const bindings = this.options.entities ?? {};
    for (let i = 0; i < layer.objects.length; i++) {
      const object = layer.objects[i];
      const binding = bindings[object.type];
      if (!binding) {
        if (object.type.length > 0 && this.unboundEntityTypes.indexOf(object.type) < 0) {
          this.unboundEntityTypes.push(object.type);
        }
        continue;
      }
      const group = this.ensureEntityGroup(object.type, binding, layer, order);
      const sprites = this.entitySprites[object.type];
      const sprite = group.createSprite(`${layer.id}:${object.type}:${object.id}`);
      sprite.setFrame(binding.initialFrameId);
      sprite.setWorldPosition(object.x, object.y);
      sprite.setVisible(true);
      sprites.push(sprite);
      if (binding.spawn) {
        binding.spawn(object, sprite, sprites.length - 1, this.level);
      }
    }
  }

  private ensureEntityGroup(entityType: string, binding: Hs2dWorldEntityBinding, layer: Hs2dParsedObjectGroup, order: number): Hs2dSpriteGroup {
    const existing = this.entityGroups[entityType];
    if (existing) return existing;
    const hostLayer = binding.layer !== undefined ? this.requireNamedSpriteLayer(binding.layer) : this.resolveSpriteLayer(layer);
    // Statement form (see sky clearColor note) — also keeps an explicit zIndex of 0 intact.
    let groupZIndex = binding.zIndex;
    if (groupZIndex === undefined) {
      groupZIndex = this.level.getNumberProperty(layer, 'hs2d:z', order * LAYER_Z_STRIDE);
    }
    const artScale = this.options.worldArtScale ?? 1;
    let source = this.assets.requireBitmap(binding.asset);
    let frames = binding.frames;
    if (artScale !== 1) {
      source = scaleHs2dAtlasBitmap(source, binding.frames, artScale);
      frames = scaleHs2dSpriteFrames(binding.frames, artScale);
    }
    const group = hostLayer.addSpriteGroup({
      id: `hs2d-entities:${entityType}`,
      capacity: binding.capacity,
      boundsWidth: binding.boundsWidth,
      boundsHeight: binding.boundsHeight,
      definition: {
        source,
        frames,
      },
      initialFrameId: binding.initialFrameId,
      anchor: binding.anchor,
      zIndex: groupZIndex,
      offscreenX: this.offscreenX,
      offscreenY: this.offscreenY,
      collisionBridge: binding.collisionBridge,
    });
    this.entityGroups[entityType] = group;
    this.entitySprites[entityType] = [];
    return group;
  }

  private resolveSpriteLayer(layer: Hs2dPropertySource): Hs2dSpriteLayer {
    const layerId = this.level.getStringProperty(layer, 'hs2d:spriteLayer', this.spriteLayerId);
    if (layerId === this.spriteLayerId) {
      return this.ensureSpriteLayer();
    }
    return this.requireNamedSpriteLayer(layerId);
  }

  private requireNamedSpriteLayer(layerId: string): Hs2dSpriteLayer {
    const named = this.world.getSpriteLayer(layerId);
    if (!(named instanceof Hs2dSpriteLayer)) {
      throw new Error(`Hs2dWorldBuilder sprite layer not found: ${layerId} (add it before building, or omit hs2d:spriteLayer to use the default)`);
    }
    return named;
  }

  private ensureSpriteLayer(): Hs2dSpriteLayer {
    if (this.spriteLayer) return this.spriteLayer;
    this.spriteLayer = this.world.addHs2dSpriteLayer({
      id: this.spriteLayerId,
      width: this.options.viewportWidth,
      height: this.options.viewportHeight,
      clearColor: 0x00000000,
      zoomScaleRatio: this.options.zoomScaleRatio ?? 1,
      projectionScaleRatio: this.options.projectionScaleRatio,
      minScale: this.options.minScale,
      maxScale: this.options.maxScale,
      isScaleFromTopLeft: this.options.isScaleFromTopLeft,
      cullPadding: this.options.cullPadding ?? DEFAULT_CULL_PADDING,
      offscreenX: this.offscreenX,
      offscreenY: this.offscreenY,
    });
    return this.spriteLayer;
  }

  private ensureTileRegions(): GameRegionSource[] {
    if (this.tileRegions.length > 0) return this.tileRegions;
    const tileset = this.level.tileset;
    if (!tileset || tileset.columns <= 0 || tileset.tileCount <= 0) {
      throw new Error('Hs2dWorldBuilder requires tileset metadata (columns, tilecount) to build tile layers');
    }
    const artScale = this.options.worldArtScale ?? 1;
    let bitmap = this.assets.requireBitmap(this.options.tilesetAsset ?? tileset.name);
    const sourceTileWidth = tileset.tileWidth > 0 ? tileset.tileWidth : this.level.tileWidth;
    const sourceTileHeight = tileset.tileHeight > 0 ? tileset.tileHeight : this.level.tileHeight;
    // ceil: region must cover the projected tile spacing (floor'd positions
    // accumulate fractional spacing) — a sub-pixel overlap beats hairline gaps.
    // The bitmap scales by the SAME exact ratio so the region grid fits it.
    const tileWidth = Math.ceil(sourceTileWidth * artScale);
    const tileHeight = Math.ceil(sourceTileHeight * artScale);
    if (artScale !== 1) {
      bitmap = createScaledHs2dBitmap(
        bitmap,
        Math.round(bitmap.GetWidth() * (tileWidth / sourceTileWidth)),
        Math.round(bitmap.GetHeight() * (tileHeight / sourceTileHeight))
      );
    }
    for (let kind = 0; kind < tileset.tileCount; kind++) {
      const x = (kind % tileset.columns) * tileWidth;
      const y = Math.floor(kind / tileset.columns) * tileHeight;
      this.tileRegions.push(createHs2dRegion(bitmap, x, y, tileWidth, tileHeight));
    }
    return this.tileRegions;
  }

  private resolveDecorRegion(frame: string, layerId: string): GameRegionSource {
    const assetName = this.options.decorFrames?.[frame] ?? frame;
    const cached = this.decorRegionsByAsset[assetName];
    if (cached) return cached;
    const bitmap = this.assets.getBitmap(assetName);
    if (!bitmap) {
      throw new Error(`Hs2dWorldBuilder decor frame '${frame}' in layer '${layerId}' needs asset '${assetName}' on the gate (or a decorFrames mapping)`);
    }
    const region = createHs2dRegion(bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight());
    this.decorRegionsByAsset[assetName] = region;
    return region;
  }
}

/**
 * Effective per-axis scales for a uniform atlas grid: the frame size rounds UP
 * (a sub-pixel overlap beats hairline gaps between floor'd tile positions) and
 * every other coordinate scales by the SAME exact ratio so frame rects always
 * stay inside the equally-scaled bitmap.
 */
function getHs2dAtlasScales(frames: Hs2dSpriteFrame[], scale: number): { x: number; y: number } {
  if (frames.length === 0 || frames[0].width <= 0 || frames[0].height <= 0) {
    return { x: scale, y: scale };
  }
  return {
    x: Math.ceil(frames[0].width * scale) / frames[0].width,
    y: Math.ceil(frames[0].height * scale) / frames[0].height,
  };
}

/** Scales atlas frame rects to match art pre-scaled by worldArtScale. */
export function scaleHs2dSpriteFrames(frames: Hs2dSpriteFrame[], scale: number): Hs2dSpriteFrame[] {
  const axis = getHs2dAtlasScales(frames, scale);
  const scaled: Hs2dSpriteFrame[] = [];
  for (const frame of frames) {
    scaled.push({
      id: frame.id,
      x: Math.round(frame.x * axis.x),
      y: Math.round(frame.y * axis.y),
      width: Math.round(frame.width * axis.x),
      height: Math.round(frame.height * axis.y),
    });
  }
  return scaled;
}

/** Scales an atlas bitmap by the same exact ratios as scaleHs2dSpriteFrames. */
export function scaleHs2dAtlasBitmap(source: GameBitmapSource, frames: Hs2dSpriteFrame[], scale: number): GameBitmapSource {
  const axis = getHs2dAtlasScales(frames, scale);
  return createScaledHs2dBitmap(source, Math.round(source.GetWidth() * axis.x), Math.round(source.GetHeight() * axis.y));
}

/** One-time build-time bitmap scale (C2-safe; never call per frame). */
export function createScaledHs2dBitmap(source: GameBitmapSource, width: number, height: number): GameBitmapSource {
  if (source.GetWidth() === width && source.GetHeight() === height) {
    return source;
  }
  const scaled = CreateObject<GameBitmapSource & {
    Clear(color?: number): void;
    DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  }>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
  scaled.Clear(0x00000000);
  scaled.DrawScaledObject(0, 0, width / source.GetWidth(), height / source.GetHeight(), source);
  return scaled;
}

export function createHs2dRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku roRegion accepts bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', bitmap, x, y, width, height);
}

/** Tiled color strings are '#RRGGBB' or '#AARRGGBB'; Hs2d colors are 0xRRGGBBAA. */
export function parseHs2dColorProperty(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || value.length === 0) return undefined;
  let hex = value;
  if (hex.charAt(0) === '#') hex = hex.substring(1);
  let parsed = 0;
  for (let i = 0; i < hex.length; i++) {
    const digit = hexDigitValue(hex.charAt(i));
    if (digit < 0) return undefined;
    parsed = parsed * 16 + digit;
  }
  if (hex.length === 6) {
    return parsed * 256 + 0xff;
  }
  if (hex.length === 8) {
    // AARRGGBB -> RRGGBBAA
    const alpha = Math.floor(parsed / 0x1000000);
    const rgb = parsed % 0x1000000;
    return rgb * 256 + alpha;
  }
  return undefined;
}

function hexDigitValue(char: string): number {
  if (char === '0') return 0;
  if (char === '1') return 1;
  if (char === '2') return 2;
  if (char === '3') return 3;
  if (char === '4') return 4;
  if (char === '5') return 5;
  if (char === '6') return 6;
  if (char === '7') return 7;
  if (char === '8') return 8;
  if (char === '9') return 9;
  if (char === 'a' || char === 'A') return 10;
  if (char === 'b' || char === 'B') return 11;
  if (char === 'c' || char === 'C') return 12;
  if (char === 'd' || char === 'D') return 13;
  if (char === 'e' || char === 'E') return 14;
  if (char === 'f' || char === 'F') return 15;
  return -1;
}
