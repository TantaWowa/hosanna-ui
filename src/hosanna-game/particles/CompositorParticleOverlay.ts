import type { GameScreen } from '../core/types';
import { GameSceneRenderer, SpriteLayer } from '../scene';
import {
  CompositorParticleSystem,
  createDefaultCompositorParticleRegions,
  type CompositorParticleCamera,
  type NativeRigParticleEmitterKind,
} from './CompositorParticleSystem';

export interface CompositorParticleOverlayOptions {
  screenWidth: number;
  screenHeight: number;
  poolSize?: number;
}

export interface CompositorParticleBurst {
  kind: NativeRigParticleEmitterKind;
  x: number;
  y: number;
  count: number;
}

export class CompositorParticleOverlay {
  private readonly scene: GameSceneRenderer;
  private readonly spriteLayer: SpriteLayer;
  private readonly particleSystem: CompositorParticleSystem;

  constructor(options: CompositorParticleOverlayOptions) {
    this.scene = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: options.screenWidth,
      viewportHeight: options.screenHeight,
      clearColor: 0x00000000,
    });
    this.spriteLayer = this.scene.addLayer(new SpriteLayer({
      id: 'particles',
      width: options.screenWidth,
      height: options.screenHeight,
      clearColor: 0x00000000,
    }));
    const compositor = this.spriteLayer.getCompositor();
    this.particleSystem = new CompositorParticleSystem({
      compositor,
      regions: createDefaultCompositorParticleRegions(compositor),
      poolSize: options.poolSize,
    });
  }

  emitBurst(options: CompositorParticleBurst, camera?: CompositorParticleCamera): void {
    this.particleSystem.emitForEmitter({
      kind: options.kind,
      x: options.x,
      y: options.y,
      rateMs: 1,
      burstSize: options.count,
      accumulatorMs: 0,
    }, camera);
  }

  update(deltaMs: number, camera: CompositorParticleCamera): void {
    this.particleSystem.update(deltaMs, camera);
  }

  render(screen: GameScreen, camera: CompositorParticleCamera): void {
    this.scene.setPosition(camera.x, camera.y);
    this.spriteLayer.update(this.scene.camera);
    this.spriteLayer.render();
    this.spriteLayer.compose(screen);
  }

  clear(): void {
    this.particleSystem.clear();
  }

  getActiveCount(): number {
    return this.particleSystem.getActiveCount();
  }
}
