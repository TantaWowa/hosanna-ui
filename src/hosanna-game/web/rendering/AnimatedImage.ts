import { WebRoRegion } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoRegion';
import { SpriteAnimation } from './SpriteAnimation';

export class AnimatedImage {
  constructor(readonly animation: SpriteAnimation<WebRoRegion>) {
  }

  update(deltaMs: number): void {
    this.animation.update(deltaMs);
  }

  draw(screen: { DrawObject(x: number, y: number, source: WebRoRegion): boolean }, x: number, y: number): void {
    const frame = this.animation.getCurrentFrame();
    if (frame) {
      screen.DrawObject(x, y, frame);
    }
  }
}
