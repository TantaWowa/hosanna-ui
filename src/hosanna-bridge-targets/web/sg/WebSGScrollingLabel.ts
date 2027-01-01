import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGLabel } from './WebSGLabel';

export class WebSGScrollingLabel extends WebSGLabel {
  @sgField maxWidth = 500;
  @sgField scrollSpeed = 100;
  @sgField repeatCount = -1;
  private motion?: Animation;

  override get _subType(): string {
    return 'ScrollingLabel';
  }

  override render(): void {
    this.motion?.cancel();
    super.render();
    if (!this.div) return;
    const scale = this.getDpiScale();
    const style = this.div.style;
    style.width = this.maxWidth > 0 ? this.maxWidth * scale + 'px' : 'auto';
    style.overflow = 'hidden';
    const line = document.createElement('span');
    line.style.cssText = 'flex:none;white-space:pre;overflow:hidden;max-width:100%;text-overflow:ellipsis';
    line.textContent = this.text;
    this.div.replaceChildren(line);
    const distance = line.scrollWidth - line.clientWidth;
    this.isTextEllipsized = distance > 0;
    if (distance <= 0 || this.repeatCount === 0 || this.scrollSpeed <= 0 || !this.visible) return;

    // Hold the ellipsis at rest, reveal the whole run during motion, then
    // hold the tail. The compositor owns playback, with no per-frame layout.
    style.justifyContent = 'flex-start';
    const wait = 2500;
    const duration = wait * 2 + (distance * 1000) / (scale * this.scrollSpeed);
    const start = { transform: 'translateX(0)', overflow: 'hidden' };
    const end = { transform: 'translateX(' + -distance + 'px)', overflow: 'visible' };
    this.motion = line.animate(
      [
        start,
        { ...start, offset: wait / duration },
        { ...start, overflow: 'visible', offset: wait / duration },
        { ...end, offset: 1 - wait / duration },
        end,
      ],
      { duration, iterations: this.repeatCount < 0 ? Infinity : this.repeatCount }
    );
  }

  override unmount(): void {
    this.motion?.cancel();
    this.motion = undefined;
    super.unmount();
  }
}
