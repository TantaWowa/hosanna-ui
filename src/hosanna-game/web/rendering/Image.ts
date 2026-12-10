import { WebRoBitmap } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoBitmap';

export class Image {
  constructor(readonly bitmap: WebRoBitmap) {
  }

  draw(screen: { DrawObject(x: number, y: number, source: WebRoBitmap): boolean }, x: number, y: number): void {
    screen.DrawObject(x, y, this.bitmap);
  }
}
