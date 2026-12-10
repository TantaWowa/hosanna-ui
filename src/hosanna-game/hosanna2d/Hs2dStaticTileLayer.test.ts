import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameCamera } from '../camera/GameCamera';
import type { GameRegionSource, GameScreen } from '../core/types';
import type { GameSceneRenderer, SceneRenderSurface } from '../scene';
import { Hs2dStaticTileLayer } from './Hs2dStaticTileLayer';

function surface(width: number, height: number): SceneRenderSurface {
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

function region(width: number, height: number): GameRegionSource {
  return {
    GetWidth: (): number => width,
    GetHeight: (): number => height,
    Offset: vi.fn(),
  } as unknown as GameRegionSource;
}

function camera(x: number, y: number, viewportWidth = 320, viewportHeight = 240, scale = 2): GameCamera {
  return { x, y, viewportWidth, viewportHeight, scale } as GameCamera;
}

function setup(
  worldColumns = 10,
  worldRows = 8,
  tileSize = 64,
  options: { composition?: 'viewport-surface' | 'direct-to-screen'; viewportClearColor?: number } = {}
) {
  const surfaces: SceneRenderSurface[] = [];
  const regions: GameRegionSource[] = [];
  const createSurface = vi.fn((_id: string, width: number, height: number) => {
    const created = surface(width, height);
    surfaces.push(created);
    return created;
  });
  const createRegion = vi.fn((_source: unknown, _x: number, _y: number, width: number, height: number) => {
    const created = region(width, height);
    regions.push(created);
    return created;
  });
  const layer = new Hs2dStaticTileLayer({
    id: 'terrain',
    tileWidth: tileSize,
    tileHeight: tileSize,
    worldColumns,
    worldRows,
    tileKinds: new Array(worldColumns * worldRows).fill(-1),
    regions: [],
    ...options,
  });
  layer.attach({ createSurface, createRegion } as unknown as GameSceneRenderer);
  return { layer, surfaces, regions, createRegion };
}

describe('Hs2dStaticTileLayer viewport pan cache', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses one crop region via Offset and skips viewport clears on fully covered pans', () => {
    const { layer, surfaces, regions, createRegion } = setup(10, 8, 64, { composition: 'viewport-surface' });

    layer.update(camera(100, 40));
    const viewport = surfaces[1];
    const crop = regions[0];
    layer.update(camera(101, 40));

    expect(createRegion).toHaveBeenCalledTimes(1);
    expect(crop.Offset).toHaveBeenCalledWith(1, 0, 0, 0);
    expect(viewport.Clear).toHaveBeenCalledTimes(1);
    expect(viewport.DrawScaledObject).toHaveBeenCalledTimes(2);
    expect(layer.getStats()).toMatchObject({
      id: 'terrain',
      drawableChanges: 2,
      movedTiles: 0,
    });
  });

  it('redraws sub-world-pixel camera motion at screen-pixel precision', () => {
    const { layer, surfaces, regions, createRegion } = setup(10, 8, 64, { composition: 'viewport-surface' });

    layer.update(camera(100, 40));
    const viewport = surfaces[1];
    const crop = regions[0];
    layer.update(camera(100.5, 40));

    expect(createRegion).toHaveBeenCalledTimes(1);
    expect(crop.Offset).not.toHaveBeenCalled();
    expect(viewport.DrawScaledObject).toHaveBeenLastCalledWith(-1, 0, 2, 2, crop);
    expect(viewport.Clear).toHaveBeenCalledTimes(1);
    expect(layer.getStats().drawableChanges).toBe(2);

    // 100.5 and 100.6 both round to the same screen-pixel offset at scale 2.
    layer.update(camera(100.6, 40));
    expect(viewport.DrawScaledObject).toHaveBeenCalledTimes(2);
    expect(layer.getStats().drawableChanges).toBe(2);
  });

  it('clears and rebuilds the crop for scale and viewport-surface changes', () => {
    const { layer, surfaces, createRegion } = setup(10, 8, 64, { composition: 'viewport-surface' });

    layer.update(camera(100, 40));
    const firstViewport = surfaces[1];
    layer.update(camera(100, 40, 320, 240, 1.5));

    expect(createRegion).toHaveBeenCalledTimes(2);
    expect(firstViewport.Clear).toHaveBeenCalledTimes(2);

    layer.update(camera(100, 40, 400, 240, 1.5));
    const resizedViewport = surfaces[2];
    expect(createRegion).toHaveBeenCalledTimes(3);
    expect(resizedViewport.Clear).toHaveBeenCalledTimes(1);
  });

  it('keeps clearing pure pans when the crop cannot cover the whole viewport', () => {
    const { layer, surfaces } = setup(10, 1, 64, { composition: 'viewport-surface' });

    layer.update(camera(100, 0));
    const viewport = surfaces[1];
    layer.update(camera(101, 0));

    expect(viewport.Clear).toHaveBeenCalledTimes(2);
  });
});

describe('Hs2dStaticTileLayer direct-to-screen composition', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allocates only the world surface and composes its cached crop every frame', () => {
    const { layer, surfaces, regions } = setup(10, 8, 64, { composition: 'direct-to-screen' });
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(100, 40));
    layer.compose(screen);
    layer.compose(screen);

    expect(surfaces).toHaveLength(1);
    expect(regions).toHaveLength(1);
    expect(screen.DrawScaledObject).toHaveBeenCalledTimes(2);
    expect(screen.DrawScaledObject).toHaveBeenLastCalledWith(0, 0, 2, 2, regions[0]);
    expect(screen.DrawObject).not.toHaveBeenCalled();
  });

  it('reuses one crop via Offset and preserves fractional camera alignment', () => {
    const { layer, regions, createRegion } = setup(10, 8, 64, { composition: 'direct-to-screen' });
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(100.5, 40.5));
    layer.compose(screen);
    const crop = regions[0];
    expect(screen.DrawScaledObject).toHaveBeenLastCalledWith(-1, -1, 2, 2, crop);

    layer.update(camera(101.5, 41.5));
    layer.compose(screen);

    expect(createRegion).toHaveBeenCalledTimes(1);
    expect(crop.Offset).toHaveBeenCalledWith(1, 1, 0, 0);
    expect(screen.DrawScaledObject).toHaveBeenLastCalledWith(-1, -1, 2, 2, crop);
  });

  it('edge-snaps the crop at the right and bottom world bounds', () => {
    const { layer, regions, createRegion } = setup(10, 8, 64, { composition: 'direct-to-screen' });
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(10_000, 10_000));
    layer.compose(screen);

    expect(createRegion).toHaveBeenCalledWith(expect.anything(), 479, 391, 161, 121);
    expect(screen.DrawScaledObject).toHaveBeenLastCalledWith(-2, -2, 2, 2, regions[0]);
    expect(screen.Clear).not.toHaveBeenCalled();
  });

  it('rebuilds crop dimensions for scale and viewport changes without a viewport surface', () => {
    const { layer, surfaces, createRegion } = setup(10, 8, 64, { composition: 'direct-to-screen' });
    const screen = surface(400, 240) as unknown as GameScreen;

    layer.update(camera(100, 40));
    layer.update(camera(100, 40, 320, 240, 1.5));
    layer.update(camera(100, 40, 400, 240, 1.5));
    layer.compose(screen);

    expect(surfaces).toHaveLength(1);
    expect(createRegion).toHaveBeenCalledTimes(3);
    expect(createRegion).toHaveBeenNthCalledWith(2, expect.anything(), 100, 40, 215, 161);
    expect(createRegion).toHaveBeenNthCalledWith(3, expect.anything(), 100, 40, 268, 161);
    expect(screen.DrawScaledObject).toHaveBeenLastCalledWith(0, 0, 1.5, 1.5, expect.anything());
  });

  it('clears only when an undersized world cannot cover the viewport', () => {
    const { layer } = setup(2, 1, 64, {
      composition: 'direct-to-screen',
      viewportClearColor: 0x123456ff,
    });
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(0, 0, 320, 240, 0.5));
    layer.compose(screen);
    layer.compose(screen);

    expect(screen.Clear).toHaveBeenCalledTimes(2);
    expect(screen.Clear).toHaveBeenLastCalledWith(0x123456ff);
  });

  it('uses direct-to-screen composition by default', () => {
    const { layer, surfaces, regions } = setup();
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(100, 40));
    layer.compose(screen);

    expect(surfaces).toHaveLength(1);
    expect(regions).toHaveLength(1);
    expect(screen.DrawScaledObject).toHaveBeenCalledWith(0, 0, 2, 2, regions[0]);
  });

  it('does not quantize small continuous zoom changes', () => {
    const { layer } = setup();
    const screen = surface(320, 240) as unknown as GameScreen;

    layer.update(camera(100, 40, 320, 240, 1.0001));
    layer.compose(screen);
    layer.update(camera(100, 40, 320, 240, 1.0002));
    layer.compose(screen);

    expect(screen.DrawScaledObject).toHaveBeenNthCalledWith(1, 0, 0, 1.0001, 1.0001, expect.anything());
    expect(screen.DrawScaledObject).toHaveBeenNthCalledWith(2, 0, 0, 1.0002, 1.0002, expect.anything());
  });
});
