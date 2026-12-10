import { WebRoBitmap } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoBitmap';
import { WebRoRegion } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoRegion';

export class GameSprite {
  x: number;
  y: number;
  scale = 1;
  rotation = 0;
  alpha = 1;
  tint = 0xffffffff;

  constructor(options: { x: number; y: number; image: WebRoBitmap | WebRoRegion }) {
    this.x = options.x;
    this.y = options.y;
    this.image = options.image;
  }

  image: WebRoBitmap | WebRoRegion;

  draw(screen: {
    DrawObject(x: number, y: number, source: WebRoBitmap | WebRoRegion): boolean;
    DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: WebRoBitmap | WebRoRegion): boolean;
    DrawRotatedObject(x: number, y: number, angle: number, source: WebRoBitmap | WebRoRegion): boolean;
  }): void {
    if (this.rotation !== 0) {
      screen.DrawRotatedObject(this.x, this.y, this.rotation, this.image);
    } else if (this.scale !== 1) {
      screen.DrawScaledObject(this.x, this.y, this.scale, this.scale, this.image);
    } else {
      screen.DrawObject(this.x, this.y, this.image);
    }
  }
}

export { GameSprite as Sprite };
