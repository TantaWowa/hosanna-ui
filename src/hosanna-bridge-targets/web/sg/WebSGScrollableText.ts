import { WebSGLabel } from './WebSGLabel';

export class WebSGScrollableText extends WebSGLabel {
  private body?: HTMLDivElement;
  private thumb?: HTMLDivElement;
  private lineHeight = 0;

  override get _subType(): string {
    return 'ScrollableText';
  }

  override render(): void {
    const offset = this.body?.textContent === this.text ? this.body.scrollTop : 0;
    super.render();
    if (!this.div) return;
    this.div.style.overflow = 'hidden';
    const body = (this.body = document.createElement('div'));
    body.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;width:100%;max-height:100%;overflow:hidden';
    body.textContent = this.text;
    this.div.replaceChildren(body);
    this.lineHeight = parseFloat(this.div.style.lineHeight);
    this.isTextEllipsized = false;
    this.thumb = undefined;
    if (body.scrollHeight <= body.clientHeight) return;
    const track = document.createElement('div');
    track.style.cssText = 'height:100%;flex:none;background:#ffffff36;border-radius:10px';
    track.style.width = 6 * this.getDpiScale() + 'px';
    track.style.marginLeft = 16 * this.getDpiScale() + 'px';
    const thumb = (this.thumb = document.createElement('div'));
    thumb.style.cssText = 'background:currentColor;border-radius:inherit';
    track.appendChild(thumb);
    this.div.appendChild(track);
    thumb.style.height = (100 * body.clientHeight) / body.scrollHeight + '%';
    this.scrollTo(offset);
  }

  private scrollTo(offset: number): boolean {
    if (!this.body || !this.thumb) return false;
    const previous = this.body.scrollTop;
    this.body.scrollTop = offset;
    this.thumb.style.transform = 'translateY(' + (100 * this.body.scrollTop) / this.body.clientHeight + '%)';
    return this.body.scrollTop !== previous;
  }

  handleKey(key: string): boolean {
    if (!this.isFocused || !this.body) return false;
    const page = Math.max(1, Math.floor(this.body.clientHeight / this.lineHeight));
    const lines = { up: -1, down: 1, rewind: -page, fastforward: page }[key];
    return lines !== undefined && this.scrollTo(this.body.scrollTop + lines * this.lineHeight);
  }
}
