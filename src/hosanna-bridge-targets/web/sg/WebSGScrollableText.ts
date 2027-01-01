import { WebSGLabel } from './WebSGLabel';
import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { SystemDefaultBoldFontUri } from '../lib/WebFontService';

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
    const dpi = this.getDpiScale();
    const unit = (dpi * getWebDesignHeightFromGlobalAa()) / 720;
    const content = document.createElement('div');
    content.textContent = this.text;
    body.appendChild(content);
    if (this._font.uri === SystemDefaultBoldFontUri && this._font.size) {
      // HD SmallBoldSystemFont measured 24px high on the Ultra. The
      // bundled condensed substitute needs less tracking for bold runs.
      body.style.letterSpacing = '0.045em';
      // Keep trimmed font overflow inside the text run. Otherwise Edge
      // includes it in the scroll range and accepts negative offsets.
      content.style.setProperty('text-box', 'trim-start cap alphabetic');
      content.style.paddingTop = 2 * unit + 'px';
      content.style.overflow = 'clip';
      body.style.lineHeight = (this._font.size + this.lineSpacing) * dpi + 2 * unit + 'px';
    }
    this.div.replaceChildren(body);
    this.lineHeight = parseFloat(body.style.lineHeight || this.div.style.lineHeight);
    this.isTextEllipsized = false;
    this.thumb = undefined;
    if (body.scrollHeight <= body.clientHeight) return;
    const track = document.createElement('div');
    track.style.cssText = 'flex:none;display:flex;justify-content:center;align-items:flex-start';
    track.style.height = 'calc(100% - ' + 16 * unit + 'px)';
    track.style.width = 36 * unit + 'px';
    track.style.marginTop = 8 * unit + 'px';
    track.style.background = 'linear-gradient(#0004,#0004) center / 25% 100% no-repeat';
    const thumb = (this.thumb = document.createElement('div'));
    thumb.style.cssText = 'background:currentColor;border-radius:3px;width:75%;opacity:0.85';
    track.appendChild(thumb);
    this.div.appendChild(track);
    thumb.style.height = (100 * body.clientHeight) / body.scrollHeight + '%';
    this.scrollTo(offset);
  }

  private scrollTo(offset: number): boolean {
    if (!this.body || !this.thumb) return false;
    const previous = this.body.scrollTop;
    this.body.scrollTop = Math.max(0, Math.min(offset, this.body.scrollHeight - this.body.clientHeight));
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
