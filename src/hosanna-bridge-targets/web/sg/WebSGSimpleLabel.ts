import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNSimpleLabel, SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { defaultSystemFontSize, defaultSystemFontsProps } from './WebSGFont';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { registerFont, SystemDefaultBoldFontUri, SystemDefaultRegularFontUri } from '../lib/WebFontService';
import { colorToCSSRGBA } from '../utils/colorUtils';

/**
 * Web fake SceneGraph node for Roku's SimpleLabel — single-line text, `fontUri`/`fontSize`, and `horizOrigin`/`vertOrigin`
 * (@see https://developer.roku.com/docs/references/scenegraph/renderable-nodes/simplelabel.md).
 */
export class WebSGSimpleLabel extends WebSGGroup implements ISGNSimpleLabel {
  @sgField text = '';
  /** Device default 0xddddddff */
  @sgField color: IColor = '#ddddddff';
  @sgField fontUri = '';
  @sgField fontSize = defaultSystemFontSize;
  @sgField horizOrigin: SGSimpleLabelHorizOrigin = SGSimpleLabelHorizOrigin.Left;
  @sgField vertOrigin: SGSimpleLabelVertOrigin = SGSimpleLabelVertOrigin.Top;
  @sgField width = 0;
  @sgField height = 0;

  private _textLayer: HTMLDivElement | undefined;

  override get _subType(): string {
    return 'SimpleLabel';
  }

  override mount(): void {
    super.mount();
    if (this.div && !this._textLayer) {
      this._textLayer = document.createElement('div');
      this._textLayer.style.position = 'absolute';
      this._textLayer.style.left = '0';
      this._textLayer.style.top = '0';
      this._textLayer.style.right = '0';
      this._textLayer.style.bottom = '0';
      this._textLayer.style.display = 'flex';
      this._textLayer.style.boxSizing = 'border-box';
      this.div.appendChild(this._textLayer);
    }
  }

  override unmount(): void {
    this._textLayer = undefined;
    super.unmount();
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    super.render();
    if (this.width === 0) {
      this._style.width = 'auto';
      this._style.height = 'auto';
      this._style.minWidth = '0';
      this._style.minHeight = '0';
    }
    if (!this._textLayer) {
      return;
    }
    const layer = this._textLayer.style;
    layer.justifyContent = this.horizOriginToJustify(this.horizOrigin);
    layer.alignItems = this.vertOriginToAlign(this.vertOrigin);
    layer.whiteSpace = 'nowrap';
    layer.overflow = this.width > 0 ? 'hidden' : 'visible';
    layer.textOverflow = this.width > 0 ? 'ellipsis' : 'clip';
    layer.color = colorToCSSRGBA(this.color);
    layer.font = this.buildFontCss(this.getDpiScale());
    this._textLayer.textContent = this.text ?? '';
  }

  private horizOriginToJustify(o: string): string {
    switch (o) {
      case SGSimpleLabelHorizOrigin.Center:
        return 'center';
      case SGSimpleLabelHorizOrigin.Right:
        return 'flex-end';
      case SGSimpleLabelHorizOrigin.Left:
      default:
        return 'flex-start';
    }
  }

  private vertOriginToAlign(o: string): string {
    switch (o) {
      case SGSimpleLabelVertOrigin.Center:
        return 'center';
      case SGSimpleLabelVertOrigin.Bottom:
        return 'flex-end';
      case SGSimpleLabelVertOrigin.Baseline:
        return 'baseline';
      case SGSimpleLabelVertOrigin.Top:
      default:
        return 'flex-start';
    }
  }

  private buildFontCss(dpiScale = 1): string {
    const { uri, size } = this.resolveEffectiveFont();
    if (uri) {
      registerFont(uri, uri);
    }
    const normalized = uri ? normalizePkgUri(uri) : SystemDefaultRegularFontUri;
    return `${size * dpiScale}px '${normalized}'`;
  }

  /** Resolves built-in `font:*` entries (fixed size) vs custom `pkg:` / TTF (uses `fontSize`). */
  private resolveEffectiveFont(): { uri: string; size: number } {
    const key = this.fontUri || '';
    const preset = key ? defaultSystemFontsProps[key] : undefined;
    if (preset) {
      return { uri: preset.uri, size: preset.size };
    }
    const size = this.fontSize > 0 ? this.fontSize : defaultSystemFontSize;
    if (!key) {
      return { uri: SystemDefaultRegularFontUri, size };
    }
    if (key === SystemDefaultRegularFontUri || key === SystemDefaultBoldFontUri) {
      return { uri: key, size };
    }
    return { uri: normalizePkgUri(key), size };
  }
}
