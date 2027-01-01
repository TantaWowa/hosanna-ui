import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGGroup } from './WebSGGroup';

export class WebSGOverhang extends WebSGGroup {
  @sgField title = '';
  @sgField titleColor = '#fefefe';
  @sgField color = '#00000000';
  @sgField showClock = true;
  @sgField clockText = '';
  @sgField clockColor = '#fefefe';
  @sgField showOptions = false;
  @sgField optionsAvailable = false;
  @sgField optionsText = 'for Options';
  @sgField optionsColor = '#fefefe';
  private refresh?: number;

  override get _subType(): string {
    return 'Overhang';
  }

  override render(): void {
    super.render();
    if (!this.div) return;
    window.clearTimeout(this.refresh);
    const d = this.getDpiScale();
    const header = this.div;
    Object.assign(header.style, {
      display: this.visible ? 'flex' : 'none',
      alignItems: 'center',
      boxSizing: 'border-box',
      padding: '0 ' + 68 * d + 'px',
      gap: 16 * d + 'px',
      backgroundColor: this.color,
      width: 1280 * d + 'px',
      height: 115 * d + 'px',
      font: 22 * d + 'px sans-serif',
    });
    header.replaceChildren();
    function text(value: string, color: string, size: number) {
      const label = document.createElement('span');
      label.textContent = value;
      label.style.color = color;
      label.style.fontSize = size * d + 'px';
      label.style.whiteSpace = 'nowrap';
      header.appendChild(label);
      return label;
    }
    text('Roku', this.titleColor, 34).style.fontWeight = 'bold';
    const title = text(this.title ? '·  ' + this.title : '', this.titleColor, 28);
    title.style.flex = '1';
    title.style.overflow = 'hidden';
    title.style.textOverflow = 'ellipsis';
    if (this.showOptions && this.optionsAvailable) text('✳ ' + this.optionsText, this.optionsColor, 22);
    if (this.showClock) {
      const now = new Date();
      const time = (now.getHours() % 12 || 12) + ':' + String(now.getMinutes()).padStart(2, '0');
      text('·  ' + (this.clockText || time), this.clockColor, 22);
      if (!this.clockText && this.visible)
        this.refresh = window.setTimeout(() => this.render(), 60000 - (now.getTime() % 60000));
    }
  }

  override unmount(): void {
    window.clearTimeout(this.refresh);
    super.unmount();
  }
}
