import { CompositorParticleSystem, type CompositorParticleCamera, type NativeRigParticleEmitter } from '../particles';
import type { Hs2dParticleStats } from './types';

export interface Hs2dParticleLayerOptions {
  id: string;
  system: CompositorParticleSystem;
  projectionScaleRatio?: number;
}

export class Hs2dParticleLayer {
  private readonly id: string;
  private readonly system: CompositorParticleSystem;
  private readonly projectionScaleRatio: number;

  constructor(options: Hs2dParticleLayerOptions) {
    this.id = options.id;
    this.system = options.system;
    this.projectionScaleRatio = options.projectionScaleRatio ?? 1;
  }

  static updateRocketEmitters(emitters: NativeRigParticleEmitter[], position: { x: number; y: number }): void {
    CompositorParticleSystem.updateRocketEmitters(emitters, position);
  }

/** @hotPath — per-frame particle update; must not allocate (C2). */
  update(deltaMs: number, emitters: NativeRigParticleEmitter[], camera: CompositorParticleCamera): void {
    const particleCamera = this.getParticleCamera(camera);
    this.system.updateEmitters(deltaMs, emitters, particleCamera);
    this.system.update(deltaMs, particleCamera);
  }

  emitForEmitter(emitter: NativeRigParticleEmitter, camera: CompositorParticleCamera): void {
    this.system.emitForEmitter(emitter, this.getParticleCamera(camera));
  }

  clear(): void {
    this.system.clear();
  }

  resetCounters(): void {
    this.system.resetCounters();
  }

  getStats(): Hs2dParticleStats {
    return {
      id: this.id,
      activeParticles: this.system.getActiveCount(),
      emittedParticles: this.system.getEmitCount(),
      movedParticles: this.system.getMoveCount(),
    };
  }

  private getParticleCamera(camera: CompositorParticleCamera): CompositorParticleCamera {
    const cameraScale = camera.scale ?? 1;
    const scale = 1 + (cameraScale - 1) * this.projectionScaleRatio;
    if (scale === cameraScale) {
      return camera;
    }
    return {
      x: camera.x,
      y: camera.y,
      viewportWidth: camera.viewportWidth,
      viewportHeight: camera.viewportHeight,
      scale,
    };
  }
}
