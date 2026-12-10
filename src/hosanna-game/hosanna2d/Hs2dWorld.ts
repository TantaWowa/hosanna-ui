import type { GameCameraBounds } from '../camera/GameCamera';
import { Hs2dTextRenderer } from '../core/Hs2dTextRenderer';
import type { GameBitmapSource, GameRegionSource, GameScreen } from '../core/types';
import { CompositorSurfaceLayer, GameSceneRenderer, type GameSceneLayer, HudLayer, Hs2dParallaxLayer, type Hs2dParallaxLayerOptions, type ParallaxSpriteItemOptions, ParallaxSpriteGroup, SkyLayer, SpriteLayer, type SpriteLayerOptions } from '../scene';
import { Hs2dDirectParallaxLayer, type Hs2dDirectParallaxLayerOptions } from './Hs2dDirectParallaxLayer';
import { Hs2dDirectSpriteLayer, type Hs2dDirectSpriteLayerOptions } from './Hs2dDirectSpriteLayer';
import { CompositorParticleSystem } from '../particles';
import type { Hs2dCameraController, Hs2dCameraUpdateResult } from './Hs2dCameraController';
import { Hs2dCachedSurfaceLayer, Hs2dCustomLayer, type Hs2dCachedSurfaceLayerOptions, type Hs2dCustomLayerOptions } from './Hs2dCachedSurfaceLayer';
import { Hs2dChunkedTileLayer } from './Hs2dChunkedTileLayer';
import { Hs2dParticleLayer } from './Hs2dParticleLayer';
import { Hs2dRingTileLayer } from './Hs2dRingTileLayer';
import { Hs2dSpriteLayer, type Hs2dSpriteLayerOptions } from './Hs2dSpriteLayer';
import { Hs2dSpritePool, type Hs2dSpritePoolDefinitionOptions, type Hs2dSpritePoolManualOptions } from './Hs2dSpritePool';
import { Hs2dStaticTileLayer } from './Hs2dStaticTileLayer';
import { Hs2dTileLayer } from './Hs2dTileLayer';
import type { Hs2dLayerDebugSummary, Hs2dParticleStats, Hs2dSpriteDebugSummary, Hs2dWorldSnapshot, Hs2dSpritePoolStats, Hs2dTileLayerStats } from './types';

export interface Hs2dWorldOptions {
  viewportWidth: number;
  viewportHeight: number;
  worldWidth: number;
  worldHeight: number;
  x?: number;
  y?: number;
  scale?: number;
  clearColor?: number;
  /**
   * Clear the screen before layer composition. Set false only when the first
   * layer provides opaque viewport coverage and clears any exposed margins.
   */
  clearScreen?: boolean;
}

export interface Hs2dSkyOptions {
  source: GameBitmapSource;
  clearColor?: number;
}

export interface Hs2dWorldDynamicTileLayerOptions {
  id: string;
  mode?: 'dynamic' | 'auto';
  /** Required by the default sprite-pool renderer; omitted for ring-surface. */
  layer?: string | SpriteLayer;
  /**
   * `ring-surface` keeps an opaque toroidal tile bitmap, repainting only rows
   * and columns entering the camera. This is the Roku fast path for scrolling
   * maps whose tile data can change at runtime.
   */
  renderMode?: 'sprite-pool' | 'ring-surface';
  tileWidth: number;
  tileHeight: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  /** Smallest camera scale the layer must support; sizes the pool once (C2). */
  minScale?: number;
  projectionScaleRatio?: number;
  poolPadding?: number;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
  clearColor?: number;
  /** Ring-surface overlays use transparent backing surfaces. */
  alphaEnable?: boolean;
  /** Atlas tiles incrementally prepared per update by ring-surface layers. */
  preparationTileBudget?: number;
}

export type Hs2dWorldSpritePoolTileLayerOptions = Hs2dWorldDynamicTileLayerOptions & {
  layer: string | SpriteLayer;
  renderMode?: 'sprite-pool';
};

export type Hs2dWorldRingTileLayerOptions = Hs2dWorldDynamicTileLayerOptions & {
  renderMode: 'ring-surface';
};

export interface Hs2dWorldStaticTileLayerOptions {
  id: string;
  mode: 'static';
  tileWidth: number;
  tileHeight: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  clearColor?: number;
  viewportClearColor?: number;
  allowLargeWorldSurface?: boolean;
  composition?: 'viewport-surface' | 'direct-to-screen';
}

export interface Hs2dWorldCachedTileLayerOptions {
  id: string;
  mode: 'cached';
  tileWidth: number;
  tileHeight: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  chunkWidth?: number;
  chunkHeight?: number;
  surfaceClearColor?: number;
  /** Disable only when every cached chunk is intentionally opaque. */
  alphaEnable?: boolean;
}

export type Hs2dWorldTileLayer = Hs2dTileLayer | Hs2dRingTileLayer | Hs2dStaticTileLayer | Hs2dChunkedTileLayer;

export type Hs2dWorldTileLayerOptions = Hs2dWorldDynamicTileLayerOptions | Hs2dWorldStaticTileLayerOptions | Hs2dWorldCachedTileLayerOptions;

export type Hs2dWorldParallaxLayerOptions = Hs2dParallaxLayerOptions & { mode?: 'auto' };

export interface Hs2dWorldParallaxSpritesOptions {
  id: string;
  layer: string | SpriteLayer;
  items: ParallaxSpriteItemOptions[];
  offscreenX?: number;
  offscreenY?: number;
}

export interface Hs2dWorldParticleLayerOptions {
  id: string;
  layer: string | SpriteLayer;
  regions: ConstructorParameters<typeof CompositorParticleSystem>[0]['regions'];
  poolSize: number;
  projectionScaleRatio?: number;
}

export interface Hs2dWorldUpdateOptions {
  x?: number;
  y?: number;
  scale?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  updateSpriteLayers?: boolean;
}

export interface Hs2dWorldTickOptions {
  deltaMs: number;
  scale?: number;
  updateSpriteLayers?: boolean;
}

export class Hs2dWorld {
  readonly renderer: GameSceneRenderer;
  readonly camera: GameSceneRenderer['camera'];
  readonly textRenderer = new Hs2dTextRenderer();
  private readonly bounds: GameCameraBounds;
  private readonly tileLayers: Hs2dWorldTileLayer[] = [];
  private readonly spritePools: Array<Hs2dSpritePool<unknown>> = [];
  private readonly particleLayers: Hs2dParticleLayer[] = [];
  private readonly hs2dSpriteLayers: Hs2dSpriteLayer[] = [];
  private readonly directSpriteLayers: Hs2dDirectSpriteLayer[] = [];
  private readonly parallaxSpriteGroups: ParallaxSpriteGroup[] = [];
  private readonly spriteLayers: Record<string, SpriteLayer> = {};
  private readonly spritePoolLayerIds: string[] = [];
  private cameraController?: Hs2dCameraController;
  // Reused for per-frame camera updates (C2: no object literals in the frame loop).
  private readonly cameraUpdateOptions = { x: 0, y: 0, viewportWidth: 0, viewportHeight: 0, scale: 1 };
  private readonly tickUpdateOptions: Hs2dWorldUpdateOptions = { updateSpriteLayers: true };

  private constructor(options: Hs2dWorldOptions) {
    this.renderer = new GameSceneRenderer({
      x: options.x ?? 0,
      y: options.y ?? 0,
      viewportWidth: options.viewportWidth,
      viewportHeight: options.viewportHeight,
      scale: options.scale ?? 1,
      clearColor: options.clearColor,
      clearScreen: options.clearScreen,
    });
    this.camera = this.renderer.camera;
    this.bounds = { width: options.worldWidth, height: options.worldHeight };
  }

  static create(options: Hs2dWorldOptions): Hs2dWorld {
    return new Hs2dWorld(options);
  }

  addSky(options: Hs2dSkyOptions): this {
    this.renderer.addLayer(new SkyLayer(options));
    return this;
  }

  /** Free all compositor surfaces/sprites + pooled layers (Roku leak guard). */
  dispose(): void {
    this.renderer.dispose();
    this.tileLayers.length = 0;
    this.spritePools.length = 0;
    this.particleLayers.length = 0;
    this.hs2dSpriteLayers.length = 0;
    this.directSpriteLayers.length = 0;
    this.parallaxSpriteGroups.length = 0;
    this.spritePoolLayerIds.length = 0;
    for (const key in this.spriteLayers) {
      delete this.spriteLayers[key];
    }
  }

  addParallaxStrip(options: Hs2dParallaxLayerOptions): this {
    // camera.viewportWidth is already screen pixels (Hs2dCameraLike contract).
    this.renderer.addLayer(new Hs2dParallaxLayer(options, Math.ceil(this.camera.viewportWidth)));
    return this;
  }

  addParallaxLayer(options: Hs2dWorldParallaxLayerOptions): this {
    this.renderer.addLayer(new Hs2dParallaxLayer(options, Math.ceil(this.camera.viewportWidth)));
    return this;
  }

  /** Surface-less strip: one clipped blit per frame (see Hs2dDirectParallaxLayer). */
  addDirectParallaxLayer(options: Hs2dDirectParallaxLayerOptions): this {
    this.renderer.addLayer(new Hs2dDirectParallaxLayer(options));
    return this;
  }

  /**
   * Surface-less retained sprites for low actor counts. Projection happens once
   * in renderer order immediately before direct screen composition.
   */
  addDirectSpriteLayer(options: Hs2dDirectSpriteLayerOptions): Hs2dDirectSpriteLayer {
    const layer = this.renderer.addLayer(new Hs2dDirectSpriteLayer(options));
    this.directSpriteLayers.push(layer);
    return layer;
  }

  addSpriteLayer(options: Omit<SpriteLayerOptions, 'width' | 'height'> & Partial<Pick<SpriteLayerOptions, 'width' | 'height'>>): this {
    const layer = this.renderer.addLayer(new SpriteLayer({
      id: options.id,
      width: options.width ?? this.camera.viewportWidth,
      height: options.height ?? this.camera.viewportHeight,
      clearColor: options.clearColor,
      drawX: options.drawX,
      drawY: options.drawY,
      compositorMarginX: options.compositorMarginX,
      compositorMarginY: options.compositorMarginY,
      zoomScaleRatio: options.zoomScaleRatio,
      minScale: options.minScale,
      maxScale: options.maxScale,
      isScaleFromTopLeft: options.isScaleFromTopLeft,
    }));
    this.spriteLayers[options.id] = layer;
    return this;
  }

  addHs2dSpriteLayer(options: Hs2dSpriteLayerOptions): Hs2dSpriteLayer {
    const layer = this.renderer.addLayer(new Hs2dSpriteLayer({
      id: options.id,
      width: options.width ?? this.camera.viewportWidth,
      height: options.height ?? this.camera.viewportHeight,
      clearColor: options.clearColor,
      drawX: options.drawX,
      drawY: options.drawY,
      compositorMarginX: options.compositorMarginX,
      compositorMarginY: options.compositorMarginY,
      zoomScaleRatio: options.zoomScaleRatio,
      minScale: options.minScale,
      maxScale: options.maxScale,
      isScaleFromTopLeft: options.isScaleFromTopLeft,
      cullPadding: options.cullPadding,
      offscreenX: options.offscreenX,
      offscreenY: options.offscreenY,
      projectionScaleRatio: options.projectionScaleRatio,
    }));
    this.spriteLayers[options.id] = layer;
    this.hs2dSpriteLayers.push(layer);
    return layer;
  }

  addSpriteLayerInstance<TLayer extends SpriteLayer>(layer: TLayer): TLayer {
    const attached = this.renderer.addLayer(layer);
    this.spriteLayers[attached.id] = attached;
    return attached;
  }

  getSpriteLayer(id: string): SpriteLayer | undefined {
    return this.spriteLayers[id];
  }

  requireSpriteLayer(id: string): SpriteLayer {
    const layer = this.getSpriteLayer(id);
    if (!layer) {
      throw new Error(`Hosanna2D sprite layer not found: ${id}`);
    }
    return layer;
  }

  addParallaxSpriteGroup(layer: SpriteLayer, items: ParallaxSpriteItemOptions[], offscreenX = -1000, offscreenY = -1000): ParallaxSpriteGroup {
    return new ParallaxSpriteGroup(layer.getCompositor(), { items, offscreenX, offscreenY });
  }

  addParallaxSprites(options: Hs2dWorldParallaxSpritesOptions): ParallaxSpriteGroup {
    const layer = this.resolveSpriteLayer(options.layer);
    const group = new ParallaxSpriteGroup(layer.getCompositor(), {
      items: options.items,
      offscreenX: options.offscreenX,
      offscreenY: options.offscreenY,
    });
    this.parallaxSpriteGroups.push(group);
    return group;
  }

  addSpritePool(options: (Omit<Hs2dSpritePoolManualOptions, 'compositor'> | Omit<Hs2dSpritePoolDefinitionOptions, 'compositor'>) & { layer: string | SpriteLayer }): Hs2dSpritePool<unknown> {
    const layer = this.resolveSpriteLayer(options.layer);
    const pool = new Hs2dSpritePool<unknown>({
      ...options,
      compositor: layer.getCompositor(),
    });
    this.spritePools.push(pool);
    this.spritePoolLayerIds.push(layer.id);
    return pool;
  }

  addTileLayer(options: Hs2dWorldStaticTileLayerOptions): Hs2dStaticTileLayer;
  addTileLayer(options: Hs2dWorldCachedTileLayerOptions): Hs2dChunkedTileLayer;
  addTileLayer(options: Hs2dWorldRingTileLayerOptions): Hs2dRingTileLayer;
  addTileLayer(options: Hs2dWorldSpritePoolTileLayerOptions): Hs2dTileLayer;
  addTileLayer(options: Hs2dWorldTileLayerOptions): Hs2dWorldTileLayer {
    if (options.mode === 'static') {
      const layer = this.renderer.addLayer(new Hs2dStaticTileLayer({
        id: options.id,
        tileWidth: options.tileWidth,
        tileHeight: options.tileHeight,
        worldColumns: options.worldColumns,
        worldRows: options.worldRows,
        tileKinds: options.tileKinds,
        regions: options.regions,
        clearColor: options.clearColor,
        viewportClearColor: options.viewportClearColor,
        allowLargeWorldSurface: options.allowLargeWorldSurface,
        composition: options.composition,
      }));
      this.tileLayers.push(layer);
      return layer;
    }
    if (options.mode === 'cached') {
      const layer = this.renderer.addLayer(new Hs2dChunkedTileLayer({
        id: options.id,
        tileWidth: options.tileWidth,
        tileHeight: options.tileHeight,
        worldColumns: options.worldColumns,
        worldRows: options.worldRows,
        tileKinds: options.tileKinds,
        regions: options.regions,
        chunkWidth: options.chunkWidth,
        chunkHeight: options.chunkHeight,
        surfaceClearColor: options.surfaceClearColor,
        alphaEnable: options.alphaEnable,
      }));
      this.tileLayers.push(layer);
      return layer;
    }
    if (options.renderMode === 'ring-surface') {
      const layer = this.renderer.addLayer(new Hs2dRingTileLayer({
        id: options.id,
        tileWidth: options.tileWidth,
        tileHeight: options.tileHeight,
        viewportWidth: this.camera.viewportWidth,
        viewportHeight: this.camera.viewportHeight,
        minScale: options.minScale,
        poolPadding: options.poolPadding,
        worldColumns: options.worldColumns,
        worldRows: options.worldRows,
        tileKinds: options.tileKinds,
        regions: options.regions,
        clearColor: options.clearColor,
        alphaEnable: options.alphaEnable,
        preparationTileBudget: options.preparationTileBudget,
      }));
      this.tileLayers.push(layer);
      return layer;
    }
    if (!options.layer) {
      throw new Error('Hosanna2D dynamic sprite-pool tile layer requires a SpriteLayer');
    }
    const spriteLayer = this.resolveSpriteLayer(options.layer);
    return this.registerTileLayer(new Hs2dTileLayer({
      id: options.id,
      compositor: spriteLayer.getCompositor(),
      tileWidth: options.tileWidth,
      tileHeight: options.tileHeight,
      viewportWidth: this.camera.viewportWidth,
      viewportHeight: this.camera.viewportHeight,
      worldColumns: options.worldColumns,
      worldRows: options.worldRows,
      tileKinds: options.tileKinds,
      regions: options.regions,
      minScale: options.minScale,
      projectionScaleRatio: options.projectionScaleRatio,
      poolPadding: options.poolPadding,
      zIndex: options.zIndex,
      offscreenX: options.offscreenX,
      offscreenY: options.offscreenY,
    }));
  }

  addCachedSurfaceLayer(options: Hs2dCachedSurfaceLayerOptions): Hs2dCachedSurfaceLayer {
    const layer = new Hs2dCachedSurfaceLayer(options);
    this.renderer.addLayer(layer);
    return layer;
  }

  addCustomLayer(options: Hs2dCustomLayerOptions): Hs2dCustomLayer {
    const layer = new Hs2dCustomLayer(options);
    this.renderer.addLayer(layer);
    return layer;
  }

  addHud(target: { drawHud(screen: GameScreen): void }): this {
    this.renderer.addLayer(new HudLayer({ target }));
    return this;
  }

  addParticleLayer(options: Hs2dWorldParticleLayerOptions): Hs2dParticleLayer {
    const layer = new Hs2dParticleLayer({
      id: options.id,
      system: new CompositorParticleSystem({
        compositor: this.resolveSpriteLayer(options.layer).getCompositor(),
        regions: options.regions,
        poolSize: options.poolSize,
      }),
      projectionScaleRatio: options.projectionScaleRatio,
    });
    this.particleLayers.push(layer);
    return layer;
  }

  addSceneLayer<TLayer extends GameSceneLayer>(layer: TLayer): TLayer {
    return this.renderer.addLayer(layer);
  }

  registerTileLayer(layer: Hs2dTileLayer): Hs2dTileLayer {
    this.tileLayers.push(layer);
    return layer;
  }

  registerSpritePool<TItem>(pool: Hs2dSpritePool<TItem>): Hs2dSpritePool<TItem> {
    this.spritePools.push(pool as unknown as Hs2dSpritePool<unknown>);
    return pool;
  }

  registerParticleLayer(layer: Hs2dParticleLayer): Hs2dParticleLayer {
    this.particleLayers.push(layer);
    return layer;
  }

  /**
   * Advance time-based parallax drift on every parallax strip. Call once per
   * frame with the frame delta from game code that drives render() directly
   * (rather than tick()), so drifting layers (clouds) keep moving while the
   * camera is still.
   *
   * @hotPath — per-frame; must not allocate (C2).
   */
  advanceParallaxDrift(deltaMs: number): this {
    const layers = this.renderer.getLayers();
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (layer instanceof Hs2dParallaxLayer) {
        layer.advanceDrift(deltaMs);
      } else if (layer instanceof Hs2dDirectParallaxLayer) {
        layer.advanceDrift(deltaMs);
      }
    }
    return this;
  }

  setCameraController(controller: Hs2dCameraController | undefined): this {
    this.cameraController = controller;
    return this;
  }

  updateCamera(deltaMs: number): Hs2dCameraUpdateResult | undefined {
    const controller = this.cameraController;
    if (!controller) {
      return undefined;
    }
    const result = controller.update(deltaMs, this.camera);
    this.clampToBounds();
    return result;
  }

/** @hotPath — per-frame camera/layer tick; must not allocate (C2). */
  tick(options: Hs2dWorldTickOptions): Hs2dCameraUpdateResult | undefined {
    if (options.scale !== undefined) {
      this.setScale(options.scale);
    }
    const result = this.updateCamera(options.deltaMs);
    this.tickUpdateOptions.updateSpriteLayers = options.updateSpriteLayers;
    this.update(this.tickUpdateOptions);
    return result;
  }

  setCamera(x: number, y: number): this {
    this.renderer.setPosition(x, y);
    return this;
  }

  /** @hotPath — called every frame via tick(); must not allocate. */
  setScale(scale: number): this {
    const cameraOptions = this.cameraUpdateOptions;
    cameraOptions.x = this.camera.x;
    cameraOptions.y = this.camera.y;
    cameraOptions.viewportWidth = this.camera.viewportWidth;
    cameraOptions.viewportHeight = this.camera.viewportHeight;
    cameraOptions.scale = scale;
    this.camera.update(cameraOptions);
    const layers = this.renderer.getLayers();
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.isHudLayer && layer instanceof CompositorSurfaceLayer) {
        layer.setRenderScale(scale);
      }
    }
    return this;
  }

  setZoom(scale: number): this {
    return this.setScale(scale);
  }

  clampToBounds(bounds = this.bounds): this {
    this.renderer.clampToBounds(bounds);
    return this;
  }

  /** @hotPath — the per-frame world update; must not allocate. */
  update(options: Hs2dWorldUpdateOptions): void {
    const scale = options.scale ?? this.camera.scale;
    const cameraOptions = this.cameraUpdateOptions;
    cameraOptions.x = options.x ?? this.camera.x;
    cameraOptions.y = options.y ?? this.camera.y;
    cameraOptions.viewportWidth = options.viewportWidth ?? this.camera.viewportWidth;
    cameraOptions.viewportHeight = options.viewportHeight ?? this.camera.viewportHeight;
    cameraOptions.scale = scale;
    this.camera.update(cameraOptions);
    if (options.scale !== undefined) {
      const layers = this.renderer.getLayers();
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        if (!layer.isHudLayer && layer instanceof CompositorSurfaceLayer) {
          layer.setRenderScale(scale);
        }
      }
    }
    this.clampToBounds();
    // Sprite-pool tile layers feed sprites into a SpriteLayer compositor, but
    // are not themselves GameSceneLayers. Keep their visible-window sync here;
    // renderer.prepareFrame() below owns updates for actual scene layers such
    // as ring/static tiles and Hs2dSpriteLayer, so each system updates once.
    for (let i = 0; i < this.tileLayers.length; i++) {
      const layer = this.tileLayers[i];
      if (layer instanceof Hs2dTileLayer) {
        layer.update(this.camera);
      }
    }
    for (let i = 0; i < this.parallaxSpriteGroups.length; i++) {
      this.parallaxSpriteGroups[i].update(this.camera, this.camera.viewportWidth, this.camera.viewportHeight);
    }
    // Bind the camera to every retained scene layer once. renderFrame consumes
    // this prepared state instead of repeating tile recycle, sprite projection,
    // parallax, and dirty checks a second time in the same frame. Level-scene
    // users pass updateSpriteLayers:false because they synchronize logical
    // entity positions after ticking the camera; leave the renderer unprepared
    // in that case so renderFrame performs the one projection at the later,
    // correct point in the frame.
    if (options.updateSpriteLayers !== false) {
      this.renderer.prepareFrame();
    }
  }

/** @hotPath — per-frame world render; must not allocate (C2). */
  render(screen: GameScreen): void {
    this.renderer.renderFrame(screen);
  }

  getSnapshot(): Hs2dWorldSnapshot {
    const tileLayers: Hs2dTileLayerStats[] = [];
    const spritePools: Hs2dSpritePoolStats[] = [];
    const sprites: Hs2dSpriteDebugSummary[] = [];
    const particleLayers: Hs2dParticleStats[] = [];
    const rendererLayers = this.renderer.getLayers();
    const layers: Hs2dLayerDebugSummary[] = [];
    for (let i = 0; i < rendererLayers.length; i++) {
      layers.push(this.getLayerDebugSummary(rendererLayers[i], i));
    }
    for (let i = 0; i < this.tileLayers.length; i++) {
      tileLayers.push(this.tileLayers[i].getStats());
    }
    for (let i = 0; i < this.spritePools.length; i++) {
      const stats = this.spritePools[i].getStats();
      spritePools.push(stats);
      sprites.push({
        ...stats,
        layerId: this.spritePoolLayerIds[i] ?? '',
        type: 'spritePool',
      });
    }
    for (let i = 0; i < this.hs2dSpriteLayers.length; i++) {
      const layerSpritePools = this.hs2dSpriteLayers[i].getSpritePoolStats();
      for (let j = 0; j < layerSpritePools.length; j++) {
        const stats = layerSpritePools[j];
        spritePools.push(stats);
        sprites.push({
          ...stats,
          layerId: this.hs2dSpriteLayers[i].id,
          type: 'hs2dSpriteLayerPool',
        });
      }
    }
    for (let i = 0; i < this.directSpriteLayers.length; i++) {
      const layerSpriteGroups = this.directSpriteLayers[i].getSpriteGroupStats();
      for (let j = 0; j < layerSpriteGroups.length; j++) {
        const stats = layerSpriteGroups[j];
        spritePools.push(stats);
        sprites.push({
          ...stats,
          layerId: this.directSpriteLayers[i].id,
          type: 'hs2dDirectSpriteGroup',
        });
      }
    }
    for (let i = 0; i < this.particleLayers.length; i++) {
      particleLayers.push(this.particleLayers[i].getStats());
    }
    return {
      camera: {
        x: this.camera.x,
        y: this.camera.y,
        viewportWidth: this.camera.viewportWidth,
        viewportHeight: this.camera.viewportHeight,
        scale: this.camera.scale,
      },
      layerCount: rendererLayers.length,
      tileLayers,
      spritePools,
      sprites,
      particleLayers,
      layers,
    };
  }

  private getLayerDebugSummary(layer: GameSceneLayer, order: number): Hs2dLayerDebugSummary {
    const summary: Hs2dLayerDebugSummary = {
      id: layer.id,
      type: this.getLayerDebugType(layer),
      order,
      isHudLayer: layer.isHudLayer,
    };
    if (layer instanceof CompositorSurfaceLayer) {
      return {
        ...summary,
        ...layer.getDebugSurfaceInfo(),
      };
    }
    return summary;
  }

  private getLayerDebugType(layer: GameSceneLayer): string {
    if (layer instanceof SkyLayer) return 'sky';
    if (layer instanceof Hs2dDirectSpriteLayer) return 'hs2dDirectSprite';
    if (layer instanceof Hs2dSpriteLayer) return 'hs2dSprite';
    if (layer instanceof SpriteLayer) return 'sprite';
    if (layer instanceof HudLayer) return 'hud';
    if (layer instanceof Hs2dParallaxLayer || layer instanceof Hs2dDirectParallaxLayer) return 'parallax';
    if (layer instanceof Hs2dCachedSurfaceLayer) return 'cached';
    if (layer instanceof Hs2dRingTileLayer) return 'ringTile';
    if (layer instanceof Hs2dCustomLayer) return 'custom';
    if (layer instanceof CompositorSurfaceLayer) return 'surface';
    return 'layer';
  }

  private resolveSpriteLayer(layer: string | SpriteLayer): SpriteLayer {
    return typeof layer === 'string' ? this.requireSpriteLayer(layer) : layer;
  }
}
