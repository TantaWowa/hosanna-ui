import { describe, expect, it } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameBitmapCache, type GameBitmapLoader } from '../../assets/GameBitmapCache';
import type { GameInput } from '../../core/GameInput';
import type { GameBitmapSource, GameScreen } from '../../core/types';
import type { Hs2dWorld } from '../Hs2dWorld';
import { Hs2dAssetGate } from './Hs2dAssetGate';
import { Hs2dLevelScene } from './Hs2dLevelScene';

class FakeBitmapLoader implements GameBitmapLoader {
  readonly available: Record<string, GameBitmapSource> = {};

  getOrCreate(uri: string): GameBitmapSource | undefined {
    return this.available[uri];
  }

  preload(uri: string): HsPromise<GameBitmapSource> {
    return new HsPromise<GameBitmapSource>((resolve, reject) => {
      const bitmap = this.getOrCreate(uri);
      if (bitmap) resolve(bitmap);
      else reject(new Error('missing ' + uri));
    });
  }

  provide(uri: string): void {
    this.available[uri] = { GetWidth: () => 16, GetHeight: () => 16 } as GameBitmapSource;
  }
}

class FakeWorld {
  renderCount = 0;

  render(_screen: GameScreen): void {
    this.renderCount++;
  }
}

class TraceLevelScene extends Hs2dLevelScene {
  readonly events: string[] = [];
  builtWorld: FakeWorld | undefined;

  constructor(assets: Hs2dAssetGate) {
    super({ assets });
  }

  protected override buildWorld(): Hs2dWorld | undefined {
    this.events.push('buildWorld');
    this.builtWorld = new FakeWorld();
    return this.builtWorld as unknown as Hs2dWorld;
  }

  protected override onWorldReady(_world: Hs2dWorld): void {
    this.events.push('onWorldReady');
  }

  protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void {
    this.events.push('onUpdate:' + deltaMs);
  }

  protected override onLoadingUpdate(deltaMs: number, _inputs: GameInput[]): void {
    this.events.push('onLoadingUpdate:' + deltaMs);
  }

  protected override renderLoading(_screen: GameScreen): void {
    this.events.push('renderLoading');
  }
}

function createScene(): { scene: TraceLevelScene; loader: FakeBitmapLoader } {
  const loader = new FakeBitmapLoader();
  const gate = new Hs2dAssetGate({ bitmapCache: new GameBitmapCache(loader) });
  gate.add('ship', 'pkg:/ship.png');
  return { scene: new TraceLevelScene(gate), loader };
}

describe('Hs2dLevelScene', () => {
  it('stays in the loading state until gated assets resolve', () => {
    const { scene } = createScene();

    scene.update(16, []);
    scene.render({} as GameScreen);

    expect(scene.isReady).toBe(false);
    expect(scene.events).toEqual(['onLoadingUpdate:16', 'renderLoading']);
  });

  it('builds the world exactly once when assets become ready', () => {
    const { scene, loader } = createScene();

    scene.update(16, []);
    loader.provide('pkg:/ship.png');
    scene.update(17, []);
    scene.update(18, []);
    scene.render({} as GameScreen);

    expect(scene.isReady).toBe(true);
    expect(scene.events).toEqual([
      'onLoadingUpdate:16',
      'onLoadingUpdate:17',
      'buildWorld',
      'onWorldReady',
      'onUpdate:17',
      'onUpdate:18',
    ]);
    expect(scene.builtWorld?.renderCount).toBe(1);
  });

  it('runs immediately when constructed with a ready world', () => {
    const world = new FakeWorld();

    class ReadyScene extends Hs2dLevelScene {
      updates = 0;

      constructor() {
        super({ world: world as unknown as Hs2dWorld });
      }

      protected override onUpdate(_deltaMs: number, _inputs: GameInput[]): void {
        this.updates++;
      }
    }

    const scene = new ReadyScene();
    scene.update(16, []);
    scene.render({} as GameScreen);

    expect(scene.isReady).toBe(true);
    expect(scene.updates).toBe(1);
    expect(world.renderCount).toBe(1);
  });
});
