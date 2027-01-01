import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGGroup } from './WebSGGroup';
import { WebSGPoster } from './WebSGPoster';

export class WebSGBusySpinner extends WebSGGroup {
  @sgField clockwise = true;
  @sgField spinInterval = 1;
  @sgField control = 'start';
  private poster?: WebSGPoster;
  private frame?: number;

  override get _subType(): string {
    return 'BusySpinner';
  }

  setPoster(poster: WebSGPoster) {
    this.poster = poster;
    poster.observeField('loadStatus', () => this.render());
    this.render();
  }

  override render() {
    super.render();
    const poster = this.poster;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    if (
      !poster ||
      poster.loadStatus !== 'ready' ||
      !this.visible ||
      this.control !== 'start' ||
      this.spinInterval <= 0
    )
      return;
    poster.scaleRotateCenter = [poster.bitmapWidth / 2, poster.bitmapHeight / 2];
    const velocity = ((this.clockwise ? -2 : 2) * Math.PI) / (1000 * this.spinInterval);
    const start = performance.now();
    const rotate = (now: number) => {
      poster.rotation = velocity * (now - start);
      this.frame = requestAnimationFrame(rotate);
    };
    this.frame = requestAnimationFrame(rotate);
  }

  override unmount() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.poster = undefined;
    super.unmount();
  }
}
