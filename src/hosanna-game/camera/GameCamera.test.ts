import { describe, expect, it, vi } from 'vitest';
import type { GameBitmapSource } from '../assets';
import type { GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { drawTiledParallaxLayer, GameCamera, GameCameraCuller } from './GameCamera';

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  } as unknown as GameScreen;
}

function bitmap(width = 100, height = 50): GameBitmapSource {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    getDrawSource: () => undefined,
  } as unknown as GameBitmapSource;
}

function spriteHandle(): GameSpriteHandle {
  return {
    MoveTo: vi.fn(),
    MoveOffset: vi.fn(),
    GetX: vi.fn(() => 0),
    GetY: vi.fn(() => 0),
    SetZ: vi.fn(),
    GetZ: vi.fn(() => 0),
    SetDrawableFlag: vi.fn(),
    GetDrawableFlag: vi.fn(() => true),
    SetMemberFlags: vi.fn(),
    GetMemberFlags: vi.fn(() => 1),
    SetCollidableFlags: vi.fn(),
    GetCollidableFlags: vi.fn(() => 1),
    SetRegion: vi.fn(),
    GetRegion: vi.fn(() => bitmap(1, 1) as unknown as GameRegionSource),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(),
    Remove: vi.fn(),
  };
}

function compositor(): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn(() => spriteHandle()),
    NewAnimatedSprite: vi.fn(),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

describe('GameCamera', () => {
  it('transforms world coordinates into screen coordinates', () => {
    const camera = new GameCamera({ x: 100, y: 50, viewportWidth: 320, viewportHeight: 180, scale: 2 });

    expect(camera.toScreenX(112)).toBe(24);
    expect(camera.toScreenY(70)).toBe(40);
    expect(camera.toScreenSize(16)).toBe(32);
    expect(camera.worldToScreen(112, 70)).toEqual({ x: 24, y: 40 });
  });

  it('checks visible world rects with optional padding', () => {
    const camera = new GameCamera({ x: 100, y: 50, viewportWidth: 320, viewportHeight: 180 });

    expect(camera.isRectVisible(420, 80, 8, 8)).toBe(true);
    expect(camera.isRectVisible(429, 80, 8, 8)).toBe(false);
    expect(camera.isRectVisible(429, 80, 8, 8, 16)).toBe(true);
  });

  it('clamps camera position within world bounds', () => {
    const camera = new GameCamera({ x: -20, y: 260, viewportWidth: 320, viewportHeight: 180 });

    camera.clampToBounds({ width: 800, height: 360 });
    expect({ x: camera.x, y: camera.y }).toEqual({ x: 0, y: 180 });

    camera.update({ x: 500, y: 50, viewportWidth: 900, viewportHeight: 400 });
    camera.clampToBounds({ width: 800, height: 360 });
    expect({ x: camera.x, y: camera.y }).toEqual({ x: 0, y: 0 });
  });

  it('owns layered render surfaces and composes them in deterministic order', () => {
    const target = screen();
    const skySurface = { ...bitmap(320, 180), id: 'sky' };
    const parallaxSurface = bitmap(320, 196);
    const foregroundSurface = { ...bitmap(320, 180), id: 'foreground' };
    const skyCompositor = compositor();
    const parallaxCompositor = compositor();
    const foregroundCompositor = compositor();
    const drawOrder: string[] = [];
    vi.mocked(target.DrawObject).mockImplementation((_x, _y, source) => {
      drawOrder.push((source as unknown as { id: string }).id);
      return true;
    });
    const camera = new GameCamera({ x: 100, y: 50, viewportWidth: 320, viewportHeight: 180 });
    camera.configureRenderer({
      createSurface: vi.fn((id, width, height) => ({ ...bitmap(width, height), id })),
      createCompositor: vi.fn((id) => {
        if (id === 'sky') return skyCompositor;
        if (id === 'foreground') return foregroundCompositor;
        return parallaxCompositor;
      }),
      createRegion: vi.fn((surface) => surface as unknown as GameRegionSource),
      sky: { surface: skySurface, clearColor: 0x2f80edff },
      foreground: { surface: foregroundSurface, clearColor: 0x00000000 },
      parallaxLayers: [{
        id: 'mountains',
        layerY: 80,
        layerHeight: 100,
        source: bitmap(1280, 196),
        parallaxX: 0.25,
        parallaxY: 0.5,
        zIndex: 1,
      }],
    });

    camera.renderFrame(target, {
      drawForeground: (foreground) => foreground.DrawRect(1, 2, 3, 4, 0xffffffff),
      drawHud: (screenTarget) => screenTarget.DrawText('hud', 4, 5, 0xffffffff, {}),
    });

    expect(parallaxSurface.GetHeight()).toBe(196);
    expect(parallaxCompositor.NewSprite).toHaveBeenCalledWith(-480, 0, expect.anything(), 1);
    expect(parallaxCompositor.Draw).toHaveBeenCalledTimes(1);
    expect(foregroundCompositor.Draw).toHaveBeenCalledTimes(1);
    expect(target.Clear).toHaveBeenCalledWith(0x000000ff);
    expect(drawOrder).toEqual(['sky', 'mountains', 'foreground']);
    expect(target.DrawObject).toHaveBeenNthCalledWith(2, 0, 32, expect.objectContaining({ id: 'mountains' }));
    expect(target.DrawText).toHaveBeenCalledWith('hud', 4, 5, 0xffffffff, {});
  });

  it('redraws dirty parallax surfaces only after quantized sprite movement changes', () => {
    const target = screen();
    const parallaxCompositor = compositor();
    const handle = spriteHandle();
    vi.mocked(parallaxCompositor.NewSprite).mockReturnValue(handle);
    const camera = new GameCamera({ x: 0, y: 0, viewportWidth: 320, viewportHeight: 180 });
    camera.configureRenderer({
      createSurface: vi.fn((id, width, height) => ({ ...bitmap(width, height), id })),
      createCompositor: vi.fn((id) => id === 'mountains' ? parallaxCompositor : compositor()),
      createRegion: vi.fn((surface) => surface as unknown as GameRegionSource),
      parallaxLayers: [{
        id: 'mountains',
        layerY: 80,
        layerHeight: 100,
        source: bitmap(1280, 196),
        parallaxX: 0.25,
        parallaxY: 0.5,
        zIndex: 1,
      }],
    });

    camera.renderFrame(target);
    camera.update({ x: -0.2, y: -0.4, viewportWidth: 320, viewportHeight: 180 });
    camera.renderFrame(target);
    camera.update({ x: 8, y: 4, viewportWidth: 320, viewportHeight: 180 });
    camera.renderFrame(target);

    expect(handle.MoveTo).toHaveBeenCalledTimes(2);
    expect(handle.MoveTo).toHaveBeenLastCalledWith(-482, -2);
    expect(parallaxCompositor.Draw).toHaveBeenCalledTimes(2);
  });

  it('uses a parallax camera origin for native rig camera-delta movement', () => {
    const target = screen();
    const parallaxCompositor = compositor();
    const handle = spriteHandle();
    vi.mocked(parallaxCompositor.NewSprite).mockReturnValue(handle);
    const camera = new GameCamera({ x: 1000, y: 500, viewportWidth: 320, viewportHeight: 180 });
    camera.configureRenderer({
      createSurface: vi.fn((id, width, height) => ({ ...bitmap(width, height), id })),
      createCompositor: vi.fn((id) => id === 'mountains' ? parallaxCompositor : compositor()),
      createRegion: vi.fn((surface) => surface as unknown as GameRegionSource),
      parallaxLayers: [{
        id: 'mountains',
        layerY: 80,
        layerHeight: 100,
        source: bitmap(1280, 196),
        parallaxX: 0.25,
        parallaxY: 0.5,
        cameraOriginX: 1000,
        cameraOriginY: 500,
      }],
    });

    camera.renderFrame(target);
    camera.update({ x: 1008, y: 504, viewportWidth: 320, viewportHeight: 180 });
    camera.renderFrame(target);

    expect(handle.MoveTo).toHaveBeenLastCalledWith(-482, -2);
  });
});

describe('GameCameraCuller', () => {
  it('precomputes padded bounds for repeated checks', () => {
    const culler = new GameCameraCuller({ x: 100, y: 50, viewportWidth: 320, viewportHeight: 180 }, 8);

    expect(culler.isRectVisible(92, 42, 1, 1)).toBe(true);
    expect(culler.isRectVisible(91, 42, 1, 1)).toBe(true);
    expect(culler.isRectVisible(90, 42, 1, 1)).toBe(false);
    expect(culler.isPointVisible(428, 230)).toBe(true);
    expect(culler.isPointVisible(429, 230)).toBe(false);
  });
});

describe('drawTiledParallaxLayer', () => {
  it('draws tiled bitmap rows using camera parallax offset', () => {
    const target = screen();
    const source = bitmap(100, 50);

    const draws = drawTiledParallaxLayer(target, {
      bitmap: source,
      cameraX: 25,
      cameraY: 10,
      screenWidth: 220,
      screenHeight: 110,
      scrollFactorX: 0.5,
      scrollFactorY: 0.25,
      renderScale: 2,
    });

    expect(draws).toBe(4);
    expect(target.DrawScaledObject).toHaveBeenCalledTimes(4);
    expect(target.DrawScaledObject).toHaveBeenNthCalledWith(1, -25, -5, 2, 2, source);
    expect(target.DrawObject).not.toHaveBeenCalled();
  });

  it('skips missing parallax bitmaps', () => {
    const target = screen();

    const draws = drawTiledParallaxLayer(target, {
      bitmap: undefined,
      cameraX: 0,
      screenWidth: 220,
      screenHeight: 110,
    });

    expect(draws).toBe(0);
    expect(target.DrawObject).not.toHaveBeenCalled();
    expect(target.DrawScaledObject).not.toHaveBeenCalled();
  });
});
