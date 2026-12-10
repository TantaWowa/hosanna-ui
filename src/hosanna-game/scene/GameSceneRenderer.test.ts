import { describe, expect, it, vi } from 'vitest';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { GameSceneRenderer, Hs2dParallaxLayer, HudLayer, SkyLayer, SpriteLayer } from './GameSceneRenderer';

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function surface(id: string, width: number, height: number, drawOrder?: string[]): GameBitmapSource {
  return {
    id,
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
    DrawObject: vi.fn((_x: number, _y: number, source: unknown) => {
      drawOrder?.push((source as { id: string }).id);
      return true;
    }),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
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
    GetRegion: vi.fn(),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(),
    Remove: vi.fn(),
  };
}

function compositor(handle: GameSpriteHandle): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn(() => handle),
    NewAnimatedSprite: vi.fn(),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

describe('GameSceneRenderer', () => {
  it('consumes a prepared frame once and elides clear for an opaque first layer', () => {
    const target = screen();
    const layer = {
      id: 'opaque-terrain',
      isHudLayer: false,
      ownsTargetClear: true,
      attach: vi.fn(),
      update: vi.fn(),
      render: vi.fn(),
      compose: vi.fn((output: GameScreen) => output.DrawRect(0, 0, 320, 180, 0x112233ff)),
    };
    const renderer = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: 320,
      viewportHeight: 180,
    });
    renderer.addLayer(layer);

    renderer.prepareFrame();
    renderer.renderFrame(target);

    expect(layer.update).toHaveBeenCalledTimes(1);
    expect(layer.render).toHaveBeenCalledTimes(1);
    expect(target.Clear).not.toHaveBeenCalled();

    renderer.renderFrame(target);
    expect(layer.update).toHaveBeenCalledTimes(2);
  });

  it('re-prepares when the public camera changes after preparation', () => {
    const target = screen();
    const layer = {
      id: 'legacy-layer',
      isHudLayer: false,
      attach: vi.fn(),
      update: vi.fn(),
      render: vi.fn(),
      compose: vi.fn(),
    };
    const renderer = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: 320,
      viewportHeight: 180,
    });
    renderer.addLayer(layer);

    renderer.prepareFrame();
    renderer.camera.setScale(1.25);
    renderer.renderFrame(target);

    // Custom layers written before ownsTargetClear remain source-compatible
    // and safe; a camera change also cannot consume stale prepared state.
    expect(layer.update).toHaveBeenCalledTimes(2);
    expect(target.Clear).toHaveBeenCalledWith(0x000000ff);
  });

  it('can skip the target clear when an opaque first layer owns full coverage', () => {
    const target = screen();
    const renderer = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: 320,
      viewportHeight: 180,
      clearScreen: false,
    });
    renderer.addLayer(new HudLayer({ target: { drawHud: (hudTarget) => hudTarget.DrawRect(0, 0, 320, 180, 0x112233ff) } }));

    renderer.renderFrame(target);

    expect(target.Clear).not.toHaveBeenCalled();
    expect(target.DrawRect).toHaveBeenCalledWith(0, 0, 320, 180, 0x112233ff);
  });

  it('composes sky, parallax, sprite, and HUD layers in deterministic order', () => {
    const target = screen();
    const handles = [spriteHandle(), spriteHandle()];
    const compositors: Record<string, GameCompositor> = {};
    const surfaceIds = ['sky', 'clouds', 'sprites'];
    const compositorIds = ['sky', 'clouds', 'sprites'];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        const id = surfaceIds.shift() ?? 'surface';
        return surface(id, options.width, options.height);
      }
      if (type === 'roCompositor') {
        const id = compositorIds.shift() ?? 'compositor';
        const comp = compositor(handles.shift() ?? spriteHandle());
        compositors[id] = comp;
        return comp;
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const renderer = new GameSceneRenderer({
      x: 100,
      y: 50,
      viewportWidth: 320,
      viewportHeight: 180,
    });
    const drawOrder: string[] = [];
    vi.mocked(target.DrawObject).mockImplementation((_x, _y, source) => {
      drawOrder.push((source as unknown as { id: string }).id);
      return true;
    });

    renderer.addLayer(new SkyLayer({ source: surface('skySource', 320, 180), clearColor: 0x2f80edff }));
    renderer.addLayer(new Hs2dParallaxLayer({
      id: 'clouds',
      layerY: 80,
      layerHeight: 100,
      source: surface('cloudSource', 1280, 196),
      parallaxX: 0.25,
      parallaxY: 0.5,
      cameraOriginX: 100,
      cameraOriginY: 50,
    }, 320));
    renderer.addLayer(new SpriteLayer({ id: 'sprites', width: 320, height: 180 }));
    renderer.addLayer(new HudLayer({ target: { drawHud: (hudTarget) => hudTarget.DrawText('hud', 4, 5, 0xffffffff, {}) } }));

    renderer.renderFrame(target);

    expect(target.Clear).toHaveBeenCalledWith(0x000000ff);
    expect(drawOrder).toEqual(['sky', 'clouds', 'sprites']);
    expect(target.DrawScaledObject).not.toHaveBeenCalled();
    expect(target.DrawText).toHaveBeenCalledWith('hud', 4, 5, 0xffffffff, {});
    expect(compositors.clouds.Draw).toHaveBeenCalledTimes(1);
    expect(compositors.sprites.Draw).toHaveBeenCalledTimes(1);
  });

  it('keeps parallax final drawY stable while moving only the inner sprite', () => {
    const target = screen();
    const handle = spriteHandle();
    const surfaceIds = ['mountains'];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return surface(surfaceIds.shift() ?? 'surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handle);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const renderer = new GameSceneRenderer({
      x: 1000,
      y: 500,
      viewportWidth: 320,
      viewportHeight: 180,
    });
    renderer.addLayer(new Hs2dParallaxLayer({
      id: 'mountains',
      layerY: 80,
      layerHeight: 100,
      source: surface('mountainsSource', 1280, 196),
      parallaxX: 0.25,
      parallaxY: 0.5,
      cameraOriginX: 1000,
      cameraOriginY: 500,
    }, 320));

    renderer.renderFrame(target);
    renderer.setPosition(1008, 504);
    renderer.renderFrame(target);

    expect(target.DrawObject).toHaveBeenNthCalledWith(1, 0, 32, expect.objectContaining({ id: 'mountains' }));
    expect(target.DrawObject).toHaveBeenNthCalledWith(2, 0, 32, expect.objectContaining({ id: 'mountains' }));
    expect(handle.MoveTo).toHaveBeenLastCalledWith(-482, -2);
  });

  it('auto-drifts a parallax strip over time while the camera is stationary', () => {
    const target = screen();
    const handle = spriteHandle();
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return surface('clouds', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handle);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const renderer = new GameSceneRenderer({ x: 100, y: 50, viewportWidth: 320, viewportHeight: 180 });
    const layer = renderer.addLayer(new Hs2dParallaxLayer({
      id: 'clouds',
      source: surface('cloudSource', 640, 200),
      parallaxX: 0.1,
      parallaxY: 0,
      cameraOriginX: 100,
      cameraOriginY: 50,
      verticalPad: 0,
      layerHeight: 100,
      surfaceHeight: 200,
      scrollSlack: 1000,
      driftXPxPerSec: 100,
    }, 320));

    // Camera never moves, so the camera-driven offset stays at the period edge.
    renderer.renderFrame(target);
    expect(handle.MoveTo).toHaveBeenLastCalledWith(-1000, -200);
    const movesBeforeDrift = vi.mocked(handle.MoveTo).mock.calls.length;

    // No time advance -> no re-move (the pixel-quantized position is unchanged).
    renderer.renderFrame(target);
    expect(vi.mocked(handle.MoveTo).mock.calls.length).toBe(movesBeforeDrift);

    // Advance 1s of drift at 100px/s -> +100px along the seamless wrap.
    layer.advanceDrift(1000);
    renderer.renderFrame(target);
    expect(handle.MoveTo).toHaveBeenLastCalledWith(-900, -200);
  });

  it('expands sprite layer compositor space without changing caller sprite coordinates', () => {
    const target = screen();
    const handle = spriteHandle();
    const createdBitmapSizes: Array<{ width: number; height: number }> = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        createdBitmapSizes.push({ width: options.width, height: options.height });
        return surface('sprites', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handle);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const renderer = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: 320,
      viewportHeight: 180,
    });
    const layer = renderer.addLayer(new SpriteLayer({
      id: 'sprites',
      width: 320,
      height: 180,
      compositorMarginX: 24,
      compositorMarginY: 16,
    }));
    const sprite = layer.getCompositor().NewSprite(10, 20, surface('spriteSource', 8, 8) as unknown as GameRegionSource, 4);

    sprite.MoveTo(30, 40);
    renderer.renderFrame(target);

    expect(createdBitmapSizes).toContainEqual({ width: 368, height: 212 });
    expect(handle.MoveTo).toHaveBeenLastCalledWith(54, 56);
    expect(sprite.GetX()).toBe(-24);
    expect(sprite.GetY()).toBe(-16);
    expect(target.DrawObject).toHaveBeenCalledWith(-24, -16, expect.objectContaining({ id: 'sprites' }));
  });
});
