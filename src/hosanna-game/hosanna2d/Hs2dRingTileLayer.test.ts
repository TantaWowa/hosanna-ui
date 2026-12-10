import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameCamera } from '../camera/GameCamera';
import type { GameRegionSource, GameScreen } from '../core/types';
import type { GameSceneRenderer, SceneRenderSurface } from '../scene';
import { Hs2dRingTileLayer } from './Hs2dRingTileLayer';

interface StatefulRegion extends GameRegionSource {
  testX: number;
  testY: number;
  testWidth: number;
  testHeight: number;
}

interface PixelDrawable {
  GetWidth(): number;
  GetHeight(): number;
  pixelAt(x: number, y: number): number;
}

class PixelSurface implements PixelDrawable {
  readonly pixels: Uint32Array;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private alphaEnabled = false,
  ) {
    this.pixels = new Uint32Array(width * height);
  }

  GetWidth(): number { return this.width; }
  GetHeight(): number { return this.height; }
  Offset(): void {}
  pixelAt(x: number, y: number): number {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return 0;
    return this.pixels[y * this.width + x] ?? 0;
  }
  Clear(color = 0): void { this.pixels.fill(color >>> 0); }
  SetAlphaEnable(enabled: boolean): void { this.alphaEnabled = enabled; }
  GetAlphaEnable(): boolean { return this.alphaEnabled; }
  DrawObject(x: number, y: number, source: PixelDrawable): boolean {
    return this.drawScaled(x, y, 1, 1, source);
  }
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: PixelDrawable): boolean {
    return this.drawScaled(x, y, scaleX, scaleY, source);
  }
  DrawRotatedObject(): boolean { return false; }
  DrawText(): boolean { return false; }
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    for (let targetY = Math.max(0, y); targetY < Math.min(this.height, y + height); targetY++) {
      for (let targetX = Math.max(0, x); targetX < Math.min(this.width, x + width); targetX++) {
        this.drawPixel(targetY * this.width + targetX, color);
      }
    }
    return true;
  }

  private drawScaled(x: number, y: number, scaleX: number, scaleY: number, source: PixelDrawable): boolean {
    const targetWidth = Math.round(source.GetWidth() * scaleX);
    const targetHeight = Math.round(source.GetHeight() * scaleY);
    for (let targetY = 0; targetY < targetHeight; targetY++) {
      const drawY = y + targetY;
      if (drawY < 0 || drawY >= this.height) continue;
      const sourceY = Math.min(source.GetHeight() - 1, Math.floor(targetY / scaleY));
      for (let targetX = 0; targetX < targetWidth; targetX++) {
        const drawX = x + targetX;
        if (drawX < 0 || drawX >= this.width) continue;
        const sourceX = Math.min(source.GetWidth() - 1, Math.floor(targetX / scaleX));
        this.drawPixel(drawY * this.width + drawX, source.pixelAt(sourceX, sourceY));
      }
    }
    return true;
  }

  /**
   * Models the binary-alpha clearing contract shared by Roku and Canvas:
   * replacement drawing stores transparent pixels, while an alpha-enabled
   * transparent draw preserves the destination. Round-trip motifs use only
   * alpha 0/255; the partial-alpha branch is Canvas-style test support, not a
   * claim that Roku and Canvas use identical intermediate-alpha arithmetic.
   */
  private drawPixel(index: number, sourceColor: number): void {
    const source = sourceColor >>> 0;
    if (!this.alphaEnabled) {
      this.pixels[index] = source;
      return;
    }
    const sourceAlpha = source & 0xff;
    if (sourceAlpha === 0) {
      return;
    }
    if (sourceAlpha === 0xff) {
      this.pixels[index] = source;
      return;
    }

    const destination = this.pixels[index] ?? 0;
    const destinationAlpha = destination & 0xff;
    const inverseSourceAlpha = 0xff - sourceAlpha;
    const outputAlpha = sourceAlpha + Math.round(destinationAlpha * inverseSourceAlpha / 0xff);
    if (outputAlpha <= 0) {
      this.pixels[index] = 0;
      return;
    }
    const sourceWeight = sourceAlpha;
    const destinationWeight = Math.round(destinationAlpha * inverseSourceAlpha / 0xff);
    const red = Math.round(
      (((source >>> 24) & 0xff) * sourceWeight + ((destination >>> 24) & 0xff) * destinationWeight)
      / outputAlpha
    );
    const green = Math.round(
      (((source >>> 16) & 0xff) * sourceWeight + ((destination >>> 16) & 0xff) * destinationWeight)
      / outputAlpha
    );
    const blue = Math.round(
      (((source >>> 8) & 0xff) * sourceWeight + ((destination >>> 8) & 0xff) * destinationWeight)
      / outputAlpha
    );
    this.pixels[index] = ((red << 24) | (green << 16) | (blue << 8) | outputAlpha) >>> 0;
  }
}

class PixelRegion implements PixelDrawable {
  constructor(
    private readonly source: PixelDrawable,
    private x: number,
    private y: number,
    private width: number,
    private height: number,
  ) {}

  GetWidth(): number { return this.width; }
  GetHeight(): number { return this.height; }
  Offset(dx: number, dy: number, dw: number, dh: number): void {
    this.x += dx;
    this.y += dy;
    this.width += dw;
    this.height += dh;
  }
  pixelAt(x: number, y: number): number { return this.source.pixelAt(this.x + x, this.y + y); }
}

function solidPixelRegion(width: number, height: number, color: number): PixelDrawable {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    pixelAt: () => color,
  };
}

function motifPixelRegion(width: number, height: number, color: number, rightAligned: boolean): PixelDrawable {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    pixelAt: (x: number) => {
      if (rightAligned) return x === width - 1 ? color : 0x00000000;
      return x === 0 ? color : 0x00000000;
    },
  };
}

function fakeSurface(width: number, height: number): SceneRenderSurface {
  return {
    GetWidth: (): number => width,
    GetHeight: (): number => height,
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  } as unknown as SceneRenderSurface;
}

function atlasRegion(width = 10, height = 10): GameRegionSource {
  return {
    GetWidth: (): number => width,
    GetHeight: (): number => height,
    Offset: vi.fn(),
  } as unknown as GameRegionSource;
}

function statefulRegion(x: number, y: number, width: number, height: number): StatefulRegion {
  const region = {
    testX: x,
    testY: y,
    testWidth: width,
    testHeight: height,
    GetWidth: (): number => region.testWidth,
    GetHeight: (): number => region.testHeight,
    Offset: vi.fn((dx: number, dy: number, dw: number, dh: number) => {
      region.testX += dx;
      region.testY += dy;
      region.testWidth += dw;
      region.testHeight += dh;
    }),
  };
  return region as unknown as StatefulRegion;
}

function fakeScreen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function fakeCamera(x = 0, y = 0, scale = 1, viewportWidth = 20, viewportHeight = 20): GameCamera {
  return { x, y, scale, viewportWidth, viewportHeight } as GameCamera;
}

function setup(options?: {
  viewportWidth?: number;
  viewportHeight?: number;
  tileWidth?: number;
  tileHeight?: number;
  minScale?: number;
  poolPadding?: number;
  worldColumns?: number;
  worldRows?: number;
  tileKinds?: number[];
  regions?: GameRegionSource[];
  preparationTileBudget?: number;
  alphaEnable?: boolean;
}) {
  const viewportWidth = options?.viewportWidth ?? 20;
  const viewportHeight = options?.viewportHeight ?? 20;
  const tileWidth = options?.tileWidth ?? 10;
  const tileHeight = options?.tileHeight ?? 10;
  const worldColumns = options?.worldColumns ?? 10;
  const worldRows = options?.worldRows ?? 10;
  const tileKinds = options?.tileKinds ?? new Array(worldColumns * worldRows).fill(0);
  const regions = options?.regions ?? [atlasRegion()];
  const surfaces: SceneRenderSurface[] = [];
  const crops: StatefulRegion[] = [];
  const createSurface = vi.fn((_id: string, width: number, height: number, _alphaEnabled: boolean) => {
    const result = fakeSurface(width, height);
    surfaces.push(result);
    return result;
  });
  const createRegion = vi.fn((_source: unknown, x: number, y: number, width: number, height: number) => {
    const result = statefulRegion(x, y, width, height);
    crops.push(result);
    return result;
  });
  const camera = fakeCamera(0, 0, 1, viewportWidth, viewportHeight);
  const scene = { camera, createSurface, createRegion } as unknown as GameSceneRenderer;
  const layer = new Hs2dRingTileLayer({
    id: 'terrain',
    tileWidth,
    tileHeight,
    viewportWidth,
    viewportHeight,
    minScale: options?.minScale ?? 1,
    poolPadding: options?.poolPadding ?? 0,
    worldColumns,
    worldRows,
    tileKinds,
    regions,
    clearColor: 0x112233ff,
    alphaEnable: options?.alphaEnable,
    preparationTileBudget: options?.preparationTileBudget,
  });
  layer.attach(scene);

  const move = (x: number, y: number, scale = 1): void => {
    camera.x = x;
    camera.y = y;
    camera.scale = scale;
    layer.update(camera);
  };

  return { layer, move, camera, surface: surfaces[0], surfaces, crops, createSurface, createRegion, tileKinds, regions };
}

type PixelRoundTripMode = 'opaque' | 'overlay' | 'composed';

const PIXEL_ROUND_TRIP_TILE_SIZE = 2;
const PIXEL_ROUND_TRIP_VIEWPORT_WIDTH = 8;
const PIXEL_ROUND_TRIP_VIEWPORT_HEIGHT = 6;
const PIXEL_ROUND_TRIP_WORLD_COLUMNS = 64;
const PIXEL_ROUND_TRIP_WORLD_ROWS = 64;
const PIXEL_ROUND_TRIP_CAMERA_X = 32;
const PIXEL_ROUND_TRIP_CAMERA_Y = 32;
const PIXEL_ROUND_TRIP_BACKGROUND = 0x102030ff;
const PIXEL_ROUND_TRIP_POISON = 0xdeadbeef;

interface PixelRoundTripRig {
  overlayLayer?: Hs2dRingTileLayer;
  overlayTileKinds: number[];
  renderAt(x: number, y: number): Uint32Array;
  getMaxComposedRegions(): number;
}

function createPixelRoundTripRig(mode: PixelRoundTripMode): PixelRoundTripRig {
  const underlayTileKinds: number[] = [];
  const overlayTileKinds: number[] = [];
  for (let row = 0; row < PIXEL_ROUND_TRIP_WORLD_ROWS; row++) {
    for (let column = 0; column < PIXEL_ROUND_TRIP_WORLD_COLUMNS; column++) {
      underlayTileKinds.push(positiveTestMod(column * 3 + row * 5, 2));
      const motif = positiveTestMod(column * 7 + row * 11, 9);
      if (motif === 0) {
        overlayTileKinds.push(0);
      } else if (motif === 1) {
        overlayTileKinds.push(1);
      } else {
        overlayTileKinds.push(-1);
      }
    }
  }

  const underlayRegions = [
    solidPixelRegion(PIXEL_ROUND_TRIP_TILE_SIZE, PIXEL_ROUND_TRIP_TILE_SIZE, 0x304860ff),
    solidPixelRegion(PIXEL_ROUND_TRIP_TILE_SIZE, PIXEL_ROUND_TRIP_TILE_SIZE, 0x486078ff),
  ] as unknown as GameRegionSource[];
  const overlayRegions = [
    motifPixelRegion(PIXEL_ROUND_TRIP_TILE_SIZE, PIXEL_ROUND_TRIP_TILE_SIZE, 0xf05040ff, false),
    motifPixelRegion(PIXEL_ROUND_TRIP_TILE_SIZE, PIXEL_ROUND_TRIP_TILE_SIZE, 0x40d070ff, true),
  ] as unknown as GameRegionSource[];
  const camera = fakeCamera(
    PIXEL_ROUND_TRIP_CAMERA_X,
    PIXEL_ROUND_TRIP_CAMERA_Y,
    1,
    PIXEL_ROUND_TRIP_VIEWPORT_WIDTH,
    PIXEL_ROUND_TRIP_VIEWPORT_HEIGHT,
  );
  const scene = {
    camera,
    createSurface: (_id: string, width: number, height: number, alphaEnabled: boolean) => (
      new PixelSurface(width, height, alphaEnabled)
    ),
    createRegion: (source: PixelDrawable, x: number, y: number, width: number, height: number) => (
      new PixelRegion(source, x, y, width, height)
    ),
  } as unknown as GameSceneRenderer;
  const layers: Hs2dRingTileLayer[] = [];
  let overlayLayer: Hs2dRingTileLayer | undefined;

  if (mode !== 'overlay') {
    const underlayLayer = new Hs2dRingTileLayer({
      id: 'pixel-underlay',
      tileWidth: PIXEL_ROUND_TRIP_TILE_SIZE,
      tileHeight: PIXEL_ROUND_TRIP_TILE_SIZE,
      viewportWidth: PIXEL_ROUND_TRIP_VIEWPORT_WIDTH,
      viewportHeight: PIXEL_ROUND_TRIP_VIEWPORT_HEIGHT,
      poolPadding: 0,
      worldColumns: PIXEL_ROUND_TRIP_WORLD_COLUMNS,
      worldRows: PIXEL_ROUND_TRIP_WORLD_ROWS,
      tileKinds: underlayTileKinds,
      regions: underlayRegions,
      clearColor: 0x182838ff,
    });
    underlayLayer.attach(scene);
    layers.push(underlayLayer);
  }
  if (mode !== 'opaque') {
    overlayLayer = new Hs2dRingTileLayer({
      id: 'pixel-overlay',
      tileWidth: PIXEL_ROUND_TRIP_TILE_SIZE,
      tileHeight: PIXEL_ROUND_TRIP_TILE_SIZE,
      viewportWidth: PIXEL_ROUND_TRIP_VIEWPORT_WIDTH,
      viewportHeight: PIXEL_ROUND_TRIP_VIEWPORT_HEIGHT,
      poolPadding: 0,
      worldColumns: PIXEL_ROUND_TRIP_WORLD_COLUMNS,
      worldRows: PIXEL_ROUND_TRIP_WORLD_ROWS,
      tileKinds: overlayTileKinds,
      regions: overlayRegions,
      clearColor: 0x00000000,
      alphaEnable: true,
    });
    overlayLayer.attach(scene);
    layers.push(overlayLayer);
  }

  // The production game enables alpha blending on roScreen before composing.
  const screen = new PixelSurface(
    PIXEL_ROUND_TRIP_VIEWPORT_WIDTH,
    PIXEL_ROUND_TRIP_VIEWPORT_HEIGHT,
    true,
  );
  if (mode !== 'overlay') screen.Clear(PIXEL_ROUND_TRIP_POISON);
  let maxComposedRegions = 0;
  const renderAt = (x: number, y: number): Uint32Array => {
    camera.x = x;
    camera.y = y;
    for (let i = 0; i < layers.length; i++) {
      layers[i].update(camera);
    }
    // Overlay-only needs a known background each frame. Opaque and composed
    // paths deliberately retain the target: the first ring must own complete
    // coverage without relying on a redundant screen clear.
    if (mode === 'overlay') screen.Clear(PIXEL_ROUND_TRIP_BACKGROUND);
    for (let i = 0; i < layers.length; i++) {
      layers[i].compose(screen as unknown as GameScreen);
      maxComposedRegions = Math.max(maxComposedRegions, layers[i].getStats().composedRegions);
    }
    return screen.pixels.slice();
  };

  return {
    overlayLayer,
    overlayTileKinds,
    renderAt,
    getMaxComposedRegions: () => maxComposedRegions,
  };
}

describe('Hs2dRingTileLayer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allocates only the opaque ring by default and paints every physical slot initially', () => {
    const { layer, move, surface, createSurface, createRegion } = setup();

    move(0, 0);

    // 2 visible columns/rows + one trailing-edge slot.
    expect(createSurface).toHaveBeenCalledOnce();
    expect(createSurface).toHaveBeenNthCalledWith(1, 'terrain:ring', 30, 30, false);
    expect(createRegion).toHaveBeenCalledTimes(4);
    expect(surface.Clear).toHaveBeenCalledTimes(2);
    expect(surface.DrawObject).toHaveBeenCalledTimes(9);
    expect(surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(layer.ownsTargetClear).toBe(true);
    const stats = layer.getStats();
    expect(layer.getStats()).toBe(stats);
    expect(stats).toMatchObject({
      id: 'terrain',
      renderMode: 'ring-surface',
      poolSize: 9,
      visibleTiles: 4,
      recycledTiles: 9,
      regionChanges: 9,
      drawableChanges: 9,
      repaintedTiles: 9,
      paintedTiles: 9,
      clearOperations: 1,
      composedRegions: 0,
      preparationEnabled: false,
      preparationTileBudget: 0,
    });
  });

  it('supports a transparent overlay ring without claiming the target clear', () => {
    const { layer, createSurface } = setup({ alphaEnable: true });

    expect(createSurface).toHaveBeenCalledWith('terrain:ring', 30, 30, true);
    expect(layer.ownsTargetClear).toBe(false);
  });

  it('clamps symmetric padding so a 1080p diagnostic ring stays within the Roku texture cap', () => {
    const { layer, move, createSurface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      poolPadding: 2,
      worldColumns: 80,
      worldRows: 45,
    });

    // The requested padding would produce a 2160px-wide texture. The visible
    // 40 columns plus one trailing-edge slot fit safely at 1968px instead.
    expect(createSurface).toHaveBeenCalledWith('terrain:ring', 1968, 1152, false);
    move(0, 0);
    expect(layer.getStats().poolSize).toBe(41 * 24);
  });

  it('fails before allocation when the visible window and trailing slot exceed 2048px', () => {
    expect(() => setup({
      viewportWidth: 2048,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      poolPadding: 0,
    })).toThrow(/requires at least 2112x1152 pixels.*2048px surface dimension limit/);
  });

  it('ignores legacy nonzero preparation budgets and keeps one direct ring surface', () => {
    const { layer, move, surface, createSurface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      worldColumns: 400,
      worldRows: 300,
      regions: [atlasRegion(48, 48)],
      preparationTileBudget: 33,
    });
    expect(createSurface).toHaveBeenCalledOnce();
    expect(createSurface).toHaveBeenCalledWith('terrain:ring', 1968, 1152, false);
    expect(layer.getStats()).toMatchObject({ preparationEnabled: false, preparationTileBudget: 0 });

    move(2000, 2000);
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawObject).mockClear();
    move(2048, 2048);

    expect(surface.DrawRect).toHaveBeenCalledTimes(2);
    expect(surface.DrawObject).toHaveBeenCalledTimes(64);
    expect(layer.getStats()).toMatchObject({
      fallbackStrips: 2,
      preparedTiles: 0,
      preparedStripBlits: 0,
      preparationEnabled: false,
    });
  });

  it('reports the direct-strip policy with an explicit zero legacy budget', () => {
    const { layer, move, createSurface } = setup({ preparationTileBudget: 0 });
    expect(createSurface).toHaveBeenCalledOnce();
    move(0, 0);
    move(10, 0);
    expect(layer.getStats()).toMatchObject({
      fallbackStrips: 1,
      preparationEnabled: false,
      preparationTileBudget: 0,
    });
  });

  it('tolerates sparse region arrays during construction and refresh', () => {
    const missing = undefined as unknown as GameRegionSource;
    const tileKinds = new Array(100).fill(1);
    const { layer, move, surface } = setup({
      tileKinds,
      regions: [atlasRegion(), missing],
    });
    expect(() => move(0, 0)).not.toThrow();
    expect(surface.DrawObject).not.toHaveBeenCalled();
    expect(() => layer.refreshRegions()).not.toThrow();
    expect(surface.DrawObject).not.toHaveBeenCalled();
  });

  it('rebuilds the ring and crop pool when an attached viewport grows', () => {
    const { layer, move, camera, surfaces, crops, createSurface, createRegion } = setup();
    const screen = fakeScreen();
    move(0, 0);

    camera.viewportWidth = 40;
    camera.viewportHeight = 30;
    layer.update(camera);
    layer.compose(screen);

    expect(createSurface).toHaveBeenCalledTimes(2);
    expect(createSurface).toHaveBeenNthCalledWith(2, 'terrain:ring', 50, 40, false);
    expect(createRegion).toHaveBeenCalledTimes(8);
    expect(createRegion).toHaveBeenNthCalledWith(5, surfaces[1], 0, 0, 1, 1);
    expect(surfaces[1].DrawObject).toHaveBeenCalledTimes(20);
    expect(surfaces[1].DrawScaledObject).not.toHaveBeenCalled();
    expect(crops[4]).toMatchObject({ testX: 0, testY: 0, testWidth: 41, testHeight: 31 });
    expect(screen.DrawObject).toHaveBeenCalledWith(0, 0, crops[4]);
    expect(screen.DrawScaledObject).not.toHaveBeenCalled();
    expect(layer.getStats()).toMatchObject({
      poolSize: 20,
      visibleTiles: 12,
      recycledTiles: 20,
      repaintedTiles: 20,
      paintedTiles: 20,
      clearOperations: 1,
      composedRegions: 1,
    });

    layer.update(camera);
    layer.update(camera);
    expect(createSurface).toHaveBeenCalledTimes(2);
  });

  it('rebuilds when growth consumes retained padding even if pixel width is unchanged', () => {
    const { layer, move, camera, createSurface } = setup({
      viewportWidth: 1824,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      poolPadding: 2,
      worldColumns: 80,
      worldRows: 45,
    });
    move(0, 0);

    camera.viewportWidth = 1920;
    layer.update(camera);

    expect(createSurface).toHaveBeenCalledTimes(2);
    expect(createSurface).toHaveBeenNthCalledWith(1, 'terrain:ring', 1968, 1248, false);
    expect(createSurface).toHaveBeenNthCalledWith(2, 'terrain:ring', 1968, 1152, false);
    expect(layer.getStats().poolSize).toBe(41 * 24);
  });

  it('rejects viewport growth that cannot fit within the Roku surface cap', () => {
    const { layer, move, camera, createSurface } = setup({
      viewportWidth: 960,
      tileWidth: 48,
      tileHeight: 48,
      poolPadding: 0,
      worldColumns: 100,
    });
    move(0, 0);

    camera.viewportWidth = 2048;

    expect(() => layer.update(camera)).toThrow(
      /requires at least 2112x96 pixels.*2048px surface dimension limit/
    );
    expect(createSurface).toHaveBeenCalledOnce();
  });

  it('does not repaint the live ring or allocate during sub-cell camera movement', () => {
    const { layer, move, surface, createSurface, createRegion } = setup();
    const screen = fakeScreen();
    move(0, 0);
    layer.compose(screen);
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawScaledObject).mockClear();

    for (let x = 1; x < 10; x++) {
      move(x, 4.5);
      layer.compose(screen);
    }

    expect(surface.DrawRect).not.toHaveBeenCalled();
    expect(surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(layer.getStats().recycledTiles).toBe(0);
    expect(createSurface).toHaveBeenCalledOnce();
    expect(createRegion).toHaveBeenCalledTimes(4);
  });

  it('repaints only one entering column or row at a one-cell crossing', () => {
    const horizontal = setup();
    horizontal.move(0, 0);
    vi.mocked(horizontal.surface.DrawRect).mockClear();
    vi.mocked(horizontal.surface.DrawObject).mockClear();
    vi.mocked(horizontal.surface.DrawScaledObject).mockClear();
    horizontal.move(10, 0);

    expect(horizontal.surface.DrawRect).toHaveBeenCalledOnce();
    expect(horizontal.surface.DrawRect).toHaveBeenCalledWith(0, 0, 10, 30, 0x112233ff);
    expect(horizontal.surface.DrawObject).toHaveBeenCalledTimes(3);
    expect(horizontal.surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(horizontal.layer.getStats()).toMatchObject({
      recycledTiles: 3,
      repaintedTiles: 3,
      paintedTiles: 3,
      clearOperations: 1,
    });
    // Composition belongs to the same prepared frame and must not erase the
    // boundary repaint counters before diagnostics can sample them.
    horizontal.layer.compose(fakeScreen());
    expect(horizontal.layer.getStats()).toMatchObject({
      repaintedTiles: 3,
      paintedTiles: 3,
      clearOperations: 1,
      composedRegions: 2,
    });
    // The next frame's idle update reports zero work immediately. Hs2dWorld
    // and GameSceneRenderer no longer update renderer-owned layers twice.
    horizontal.move(10, 0);
    expect(horizontal.surface.DrawRect).toHaveBeenCalledOnce();
    expect(horizontal.layer.getStats()).toMatchObject({
      recycledTiles: 0,
      repaintedTiles: 0,
      paintedTiles: 0,
      clearOperations: 0,
    });

    const vertical = setup();
    vertical.move(0, 0);
    vi.mocked(vertical.surface.DrawRect).mockClear();
    vi.mocked(vertical.surface.DrawObject).mockClear();
    vi.mocked(vertical.surface.DrawScaledObject).mockClear();
    vertical.move(0, 10);

    expect(vertical.surface.DrawRect).toHaveBeenCalledOnce();
    expect(vertical.surface.DrawRect).toHaveBeenCalledWith(0, 0, 30, 10, 0x112233ff);
    expect(vertical.surface.DrawObject).toHaveBeenCalledTimes(3);
    expect(vertical.surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(vertical.layer.getStats()).toMatchObject({ repaintedTiles: 3, paintedTiles: 3, clearOperations: 1 });
  });

  it('bounds a 1080p diagonal boundary crossing to two strip clears', () => {
    const { layer, move, surface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      worldColumns: 80,
      worldRows: 45,
      regions: [atlasRegion(48, 48)],
    });
    move(0, 0);
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawObject).mockClear();
    vi.mocked(surface.DrawScaledObject).mockClear();

    move(48, 48);

    // 41x24 retained slots: one entering column (24) plus one entering row
    // (41), with their intersection painted once = 64 repainted slots. The
    // bitmap work is two strip clears, not 64 per-cell clears.
    expect(surface.DrawRect).toHaveBeenCalledTimes(2);
    expect(surface.DrawRect).toHaveBeenNthCalledWith(1, 0, 0, 48, 1152, 0x112233ff);
    expect(surface.DrawRect).toHaveBeenNthCalledWith(2, 0, 0, 1968, 48, 0x112233ff);
    expect(surface.DrawObject).toHaveBeenCalledTimes(64);
    expect(surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(layer.getStats()).toMatchObject({
      poolSize: 41 * 24,
      repaintedTiles: 64,
      paintedTiles: 64,
      clearOperations: 2,
    });
  });

  it('defaults to bounded direct strips at the Roku 1200px/s cadence', () => {
    const { layer, move, surface, createSurface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      worldColumns: 400,
      worldRows: 300,
      regions: [atlasRegion(48, 48)],
    });
    expect(createSurface).toHaveBeenCalledOnce();
    expect(layer.getStats()).toMatchObject({
      preparationEnabled: false,
      preparationTileBudget: 0,
    });

    move(2000, 2000);
    let cameraX = 2000;
    let cameraY = 2000;
    let maxAtlasDraws = 0;
    let maxClears = 0;
    let directStrips = 0;
    let preparedTiles = 0;
    let preparedBlits = 0;
    for (let frame = 0; frame < 120; frame++) {
      const cadenceMs = 19 + frame % 3;
      cameraX += 1200 * cadenceMs / 1000;
      cameraY += 600 * cadenceMs / 1000;
      move(cameraX, cameraY);
      const stats = layer.getStats();
      maxAtlasDraws = Math.max(maxAtlasDraws, stats.paintedTiles);
      maxClears = Math.max(maxClears, stats.clearOperations);
      directStrips += stats.fallbackStrips;
      preparedTiles += stats.preparedTiles;
      preparedBlits += stats.preparedStripBlits;
    }

    // One 41-slot row plus one 24-slot column, with the corner painted once.
    expect(maxAtlasDraws).toBeLessThanOrEqual(64);
    expect(maxClears).toBeLessThanOrEqual(2);
    expect(directStrips).toBeGreaterThan(0);
    expect(preparedTiles).toBe(0);
    expect(preparedBlits).toBe(0);
  });

  it('bounds sustained negative cadence and reversal with direct strips', () => {
    const { layer, move, surface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      worldColumns: 400,
      worldRows: 300,
      regions: [atlasRegion(48, 48)],
      preparationTileBudget: 33,
    });
    let cameraX = 6030;
    let cameraY = 5010;
    move(cameraX, cameraY);
    let maxAtlasDraws = 0;
    let maxClears = 0;
    let directStrips = 0;
    for (let frame = 0; frame < 200; frame++) {
      const cadenceMs = 19 + frame % 3;
      cameraX -= 1200 * cadenceMs / 1000;
      cameraY -= 600 * cadenceMs / 1000;
      move(cameraX, cameraY);
      const stats = layer.getStats();
      maxAtlasDraws = Math.max(maxAtlasDraws, stats.paintedTiles);
      maxClears = Math.max(maxClears, stats.clearOperations);
      directStrips += stats.fallbackStrips;
      expect(stats).toMatchObject({
        preparedTiles: 0,
        preparedStripBlits: 0,
        preparationEnabled: false,
        preparationTileBudget: 0,
      });
    }

    for (let frame = 0; frame < 200; frame++) {
      const cadenceMs = 19 + frame % 3;
      cameraX += 1200 * cadenceMs / 1000;
      cameraY += 600 * cadenceMs / 1000;
      move(cameraX, cameraY);
      const stats = layer.getStats();
      maxAtlasDraws = Math.max(maxAtlasDraws, stats.paintedTiles);
      maxClears = Math.max(maxClears, stats.clearOperations);
      directStrips += stats.fallbackStrips;
    }

    expect(maxAtlasDraws).toBeLessThanOrEqual(64);
    expect(maxClears).toBeLessThanOrEqual(2);
    expect(directStrips).toBeGreaterThan(0);
  });

  it('keeps non-aligned 19/20/21ms phases bounded in all diagonal directions', () => {
    const { layer, move, surface } = setup({
      viewportWidth: 1920,
      viewportHeight: 1080,
      tileWidth: 48,
      tileHeight: 48,
      worldColumns: 400,
      worldRows: 300,
      regions: [atlasRegion(48, 48)],
      preparationTileBudget: 33,
    });
    const phaseX = [0, 4, 20, 44];
    const phaseY = [8, 20, 4, 36];
    const directionX = [-1, 1, -1, 1];
    const directionY = [-1, -1, 1, 1];

    for (let scenario = 0; scenario < 4; scenario++) {
      let cameraX = 8000 + phaseX[scenario];
      let cameraY = 6000 + phaseY[scenario];
      move(cameraX, cameraY);
      let directStrips = 0;
      let maxAtlasDraws = 0;
      let maxClears = 0;
      for (let frame = 0; frame < 180; frame++) {
        const cadenceMs = 19 + (frame + scenario) % 3;
        cameraX += directionX[scenario] * 1200 * cadenceMs / 1000;
        cameraY += directionY[scenario] * 600 * cadenceMs / 1000;
        move(cameraX, cameraY);
        if (frame >= 12) {
          const stats = layer.getStats();
          directStrips += stats.fallbackStrips;
          maxAtlasDraws = Math.max(maxAtlasDraws, stats.paintedTiles);
          maxClears = Math.max(maxClears, stats.clearOperations);
          expect(stats).toMatchObject({
            preparedTiles: 0,
            preparedStripBlits: 0,
            deadlinePreparedTiles: 0,
            preparationEnabled: false,
          });
        }
      }
      expect(directStrips).toBeGreaterThan(0);
      expect(maxAtlasDraws).toBeLessThanOrEqual(64);
      expect(maxClears).toBeLessThanOrEqual(2);
    }
  });

  it('models transparent DrawRect as a no-op until destination alpha blending is disabled', () => {
    const surface = new PixelSurface(1, 1, true);
    surface.Clear(0xf05040ff);

    surface.DrawRect(0, 0, 1, 1, 0x00000000);
    expect(surface.pixelAt(0, 0)).toBe(0xf05040ff);

    surface.SetAlphaEnable(false);
    surface.DrawRect(0, 0, 1, 1, 0x00000000);
    expect(surface.pixelAt(0, 0)).toBe(0x00000000);
  });

  const roundTripModes: PixelRoundTripMode[] = ['opaque', 'overlay', 'composed'];
  for (let modeIndex = 0; modeIndex < roundTripModes.length; modeIndex++) {
    const mode = roundTripModes[modeIndex];
    it('keeps ' + mode + ' pixels stable through repeated horizontal, vertical, diagonal, and toroidal A/B/A recycling', () => {
      const scenarios = [
        { name: 'horizontal', dx: PIXEL_ROUND_TRIP_TILE_SIZE, dy: 0, steps: 13, expectedRegions: 2 },
        { name: 'vertical', dx: 0, dy: PIXEL_ROUND_TRIP_TILE_SIZE, steps: 11, expectedRegions: 2 },
        {
          name: 'diagonal',
          dx: PIXEL_ROUND_TRIP_TILE_SIZE,
          dy: PIXEL_ROUND_TRIP_TILE_SIZE,
          steps: 13,
          expectedRegions: 4,
        },
        {
          name: 'toroidal-wrap',
          dx: -PIXEL_ROUND_TRIP_TILE_SIZE,
          dy: PIXEL_ROUND_TRIP_TILE_SIZE,
          steps: 13,
          expectedRegions: 4,
        },
      ];

      for (let scenarioIndex = 0; scenarioIndex < scenarios.length; scenarioIndex++) {
        const scenario = scenarios[scenarioIndex];
        const rig = createPixelRoundTripRig(mode);
        const firstA = rig.renderAt(PIXEL_ROUND_TRIP_CAMERA_X, PIXEL_ROUND_TRIP_CAMERA_Y);
        const endpointX = PIXEL_ROUND_TRIP_CAMERA_X + scenario.dx * scenario.steps;
        const endpointY = PIXEL_ROUND_TRIP_CAMERA_Y + scenario.dy * scenario.steps;
        const freshB = createPixelRoundTripRig(mode).renderAt(endpointX, endpointY);
        if (mode !== 'overlay') {
          expect(firstA.includes(PIXEL_ROUND_TRIP_POISON)).toBe(false);
          expect(freshB.includes(PIXEL_ROUND_TRIP_POISON)).toBe(false);
        }
        let returnedA = firstA;
        for (let cycle = 0; cycle < 5; cycle++) {
          let reachedB = firstA;
          for (let step = 1; step <= scenario.steps; step++) {
            reachedB = rig.renderAt(
              PIXEL_ROUND_TRIP_CAMERA_X + scenario.dx * step,
              PIXEL_ROUND_TRIP_CAMERA_Y + scenario.dy * step,
            );
          }
          expect(
            reachedB,
            mode + ' ' + scenario.name + ' cycle ' + String(cycle + 1) + ' changed camera-B pixels',
          ).toEqual(freshB);
          for (let step = scenario.steps - 1; step >= 0; step--) {
            returnedA = rig.renderAt(
              PIXEL_ROUND_TRIP_CAMERA_X + scenario.dx * step,
              PIXEL_ROUND_TRIP_CAMERA_Y + scenario.dy * step,
            );
          }
          expect(
            returnedA,
            mode + ' ' + scenario.name + ' cycle ' + String(cycle + 1) + ' changed camera-A pixels',
          ).toEqual(firstA);
        }
        expect(rig.getMaxComposedRegions()).toBe(scenario.expectedRegions);
      }
    });
  }

  it('erases a visible alpha-ring slot when setTile changes it to empty', () => {
    const rig = createPixelRoundTripRig('overlay');
    const targetColumn = PIXEL_ROUND_TRIP_CAMERA_X / PIXEL_ROUND_TRIP_TILE_SIZE;
    const targetRow = PIXEL_ROUND_TRIP_CAMERA_Y / PIXEL_ROUND_TRIP_TILE_SIZE;
    const targetIndex = targetRow * PIXEL_ROUND_TRIP_WORLD_COLUMNS + targetColumn;
    rig.overlayTileKinds[targetIndex] = 0;

    const painted = rig.renderAt(PIXEL_ROUND_TRIP_CAMERA_X, PIXEL_ROUND_TRIP_CAMERA_Y);
    expect(painted[0]).toBe(0xf05040ff);
    expect(rig.overlayLayer?.setTile(targetColumn, targetRow, -1)).toBe(true);

    const erased = rig.renderAt(PIXEL_ROUND_TRIP_CAMERA_X, PIXEL_ROUND_TRIP_CAMERA_Y);
    expect(erased[0]).toBe(PIXEL_ROUND_TRIP_BACKGROUND);
  });

  it('keeps exact pixels through repeated direct ring rotations', () => {
    const tileSize = 4;
    const viewportWidth = 40;
    const viewportHeight = 24;
    const worldColumns = 200;
    const worldRows = 160;
    const colors = [
      0x1455aaff, 0x279444ff, 0x9b3c24ff, 0xd4b22aff,
      0x7522c0ff, 0x16a6a0ff, 0xe1689cff, 0x58623bff,
    ];
    const regions = colors.map((color) => solidPixelRegion(tileSize, tileSize, color));
    const tileKinds = new Array<number>(worldColumns * worldRows);
    for (let row = 0; row < worldRows; row++) {
      for (let column = 0; column < worldColumns; column++) {
        tileKinds[row * worldColumns + column] = positiveTestMod(column * 3 + row * 5, colors.length);
      }
    }

    const surfaces: PixelSurface[] = [];
    const camera = fakeCamera(128, 128, 1, viewportWidth, viewportHeight);
    const scene = {
      camera,
      createSurface: (_id: string, width: number, height: number) => {
        const surface = new PixelSurface(width, height);
        surfaces.push(surface);
        return surface;
      },
      createRegion: (source: PixelDrawable, x: number, y: number, width: number, height: number) => (
        new PixelRegion(source, x, y, width, height)
      ),
    } as unknown as GameSceneRenderer;
    const layer = new Hs2dRingTileLayer({
      id: 'pixel-ring',
      tileWidth: tileSize,
      tileHeight: tileSize,
      viewportWidth,
      viewportHeight,
      poolPadding: 0,
      worldColumns,
      worldRows,
      tileKinds,
      regions: regions as unknown as GameRegionSource[],
      clearColor: 0x010203ff,
      preparationTileBudget: 16,
    });
    layer.attach(scene);
    const screen = new PixelSurface(viewportWidth, viewportHeight);

    const expectExactViewport = (): void => {
      screen.Clear(0xdeadbeef);
      layer.compose(screen as unknown as GameScreen);
      for (let screenY = 0; screenY < viewportHeight; screenY++) {
        for (let screenX = 0; screenX < viewportWidth; screenX++) {
          const worldX = Math.floor(camera.x) + screenX;
          const worldY = Math.floor(camera.y) + screenY;
          const column = Math.floor(worldX / tileSize);
          const row = Math.floor(worldY / tileSize);
          const kind = tileKinds[row * worldColumns + column] ?? -1;
          expect(screen.pixelAt(screenX, screenY), `pixel ${screenX},${screenY} at camera ${camera.x},${camera.y}`)
            .toBe(colors[kind]);
        }
      }
    };

    layer.update(camera);
    expectExactViewport();
    // Half-tile X and quarter-tile Y movement reproduces the rig's 2:1
    // 1200/600px/s diagonal cadence while repeatedly rotating both ring axes.
    for (let frame = 1; frame <= 80; frame++) {
      camera.x = 128 + frame * 2;
      camera.y = 128 + frame;
      layer.update(camera);
      expectExactViewport();
    }

    expect(surfaces).toHaveLength(1);
    expect(layer.getStats()).toMatchObject({
      preparedTiles: 0,
      preparedStripBlits: 0,
      preparationEnabled: false,
      preparationTileBudget: 0,
    });
  }, 30_000);

  it('splits a wrapped multi-column clear into at most two physical strips', () => {
    const { layer, move, surface } = setup({ worldColumns: 20, worldRows: 10 });
    move(0, 0);
    move(-10, 0);
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawObject).mockClear();

    // Moving two cells right from ring origin 2 makes the two-column physical
    // clear start at column 2 and wrap to column 0.
    move(10, 0);

    expect(surface.DrawRect).toHaveBeenCalledTimes(2);
    expect(surface.DrawRect).toHaveBeenNthCalledWith(1, 20, 0, 10, 30, 0x112233ff);
    expect(surface.DrawRect).toHaveBeenNthCalledWith(2, 0, 0, 10, 30, 0x112233ff);
    expect(surface.DrawObject).toHaveBeenCalledTimes(6);
    expect(layer.getStats()).toMatchObject({ repaintedTiles: 6, paintedTiles: 6, clearOperations: 2 });
  });

  it('caches atlas scale factors outside boundary repaint frames', () => {
    const getWidth = vi.fn(() => 20);
    const getHeight = vi.fn(() => 5);
    const scaledRegion = {
      GetWidth: getWidth,
      GetHeight: getHeight,
      Offset: vi.fn(),
    } as unknown as GameRegionSource;
    const { layer, move, surface } = setup({ regions: [scaledRegion] });

    expect(getWidth).toHaveBeenCalledOnce();
    expect(getHeight).toHaveBeenCalledOnce();
    move(0, 0);
    vi.mocked(surface.DrawScaledObject).mockClear();
    move(10, 0);

    expect(surface.DrawScaledObject).toHaveBeenCalledTimes(3);
    expect(surface.DrawScaledObject).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), 0.5, 2, scaledRegion);
    expect(getWidth).toHaveBeenCalledOnce();
    expect(getHeight).toHaveBeenCalledOnce();

    layer.refreshRegions();
    expect(getWidth).toHaveBeenCalledTimes(2);
    expect(getHeight).toHaveBeenCalledTimes(2);
  });

  it('composes a two-axis wrap with four reused crops and size-delta Offsets', () => {
    const { layer, move, surface, crops, createRegion } = setup();
    const screen = fakeScreen();
    move(0, 0);
    layer.compose(screen);
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawObject).mockClear();
    vi.mocked(surface.DrawScaledObject).mockClear();
    vi.mocked(screen.DrawObject).mockClear();
    vi.mocked(screen.DrawScaledObject).mockClear();
    for (let i = 0; i < crops.length; i++) {
      vi.mocked(crops[i].Offset).mockClear();
    }

    // Advancing one cell rotates both ring origins. A 21x21 source viewport
    // starting at (10,10) wraps at the 30x30 surface boundary in both axes.
    move(10, 10);
    layer.compose(screen);

    expect(createRegion).toHaveBeenCalledTimes(4);
    expect(surface.DrawRect).toHaveBeenCalledTimes(2);
    expect(surface.DrawObject).toHaveBeenCalledTimes(5);
    expect(surface.DrawScaledObject).not.toHaveBeenCalled();
    expect(screen.DrawObject).toHaveBeenCalledTimes(4);
    expect(screen.DrawScaledObject).not.toHaveBeenCalled();
    expect(crops[0].Offset).toHaveBeenCalledWith(10, 10, -1, -1);
    expect(crops[0]).toMatchObject({ testX: 10, testY: 10, testWidth: 20, testHeight: 20 });
    expect(layer.getStats()).toMatchObject({
      recycledTiles: 5,
      movedTiles: 4,
      repaintedTiles: 5,
      paintedTiles: 5,
      clearOperations: 2,
      composedRegions: 4,
    });
  });

  it('shrinks the source window and scales crops at camera zoom', () => {
    const { layer, move, crops } = setup();
    const screen = fakeScreen();

    move(0, 0, 2);
    layer.compose(screen);

    expect(crops[0]).toMatchObject({ testX: 0, testY: 0, testWidth: 11, testHeight: 11 });
    expect(screen.DrawScaledObject).toHaveBeenCalledOnce();
    expect(screen.DrawScaledObject).toHaveBeenCalledWith(0, 0, 2, 2, crops[0]);
    expect(layer.getStats()).toMatchObject({ visibleTiles: 1, movedTiles: 1 });
  });

  it('repaints a loaded setTile immediately and refreshes all region draws', () => {
    const first = atlasRegion();
    const second = atlasRegion(20, 5);
    const { layer, move, surface, tileKinds, createRegion } = setup({ regions: [first, second] });
    move(0, 0);
    vi.mocked(surface.Clear).mockClear();
    vi.mocked(surface.DrawRect).mockClear();
    vi.mocked(surface.DrawObject).mockClear();
    vi.mocked(surface.DrawScaledObject).mockClear();

    expect(layer.setTile(1, 1, 1)).toBe(true);
    expect(tileKinds[11]).toBe(1);
    expect(surface.DrawRect).toHaveBeenCalledWith(10, 10, 10, 10, 0x112233ff);
    expect(surface.DrawScaledObject).toHaveBeenCalledWith(10, 10, 0.5, 2, second);
    expect(surface.DrawObject).not.toHaveBeenCalled();
    expect(layer.getStats()).toMatchObject({
      recycledTiles: 1,
      regionChanges: 1,
      repaintedTiles: 1,
      paintedTiles: 1,
      clearOperations: 1,
    });
    expect(layer.setTile(-1, 0, 1)).toBe(false);

    vi.mocked(surface.DrawObject).mockClear();
    vi.mocked(surface.DrawScaledObject).mockClear();
    layer.refreshRegions();
    expect(surface.Clear).toHaveBeenCalledOnce();
    expect(surface.DrawObject).toHaveBeenCalledTimes(8);
    expect(surface.DrawScaledObject).toHaveBeenCalledTimes(1);
    expect(layer.getStats()).toMatchObject({ repaintedTiles: 9, paintedTiles: 9, clearOperations: 1 });
    expect(createRegion).toHaveBeenCalledTimes(4);

    const screen = fakeScreen();
    layer.dispose();
    layer.compose(screen);
    expect(screen.DrawObject).not.toHaveBeenCalled();
    expect(screen.DrawScaledObject).not.toHaveBeenCalled();
  });
});

function positiveTestMod(value: number, divisor: number): number {
  const result = value % divisor;
  return result < 0 ? result + divisor : result;
}
