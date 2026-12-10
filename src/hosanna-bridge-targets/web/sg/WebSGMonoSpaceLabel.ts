import { ISGNMonoSpaceLabel } from '../../common/sg-api';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { WebSGLabel } from './WebSGLabel';

const MONOSPACE_FALLBACK_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace';

/**
 * Web fake SceneGraph node for Roku's MonoSpaceLabel — same layout as {@link WebSGLabel} with a monospace font-family stack after the resolved font (approximates device monospace rendering).
 */
export class WebSGMonoSpaceLabel extends WebSGLabel implements ISGNMonoSpaceLabel {
  override get _subType(): string {
    return 'MonoSpaceLabel';
  }

  private monospaceFontFamilyStack(): string {
    const uri = this._font.uri;
    const normalized = uri ? normalizePkgUri(uri) : '';
    if (normalized) {
      return `'${normalized}', ${MONOSPACE_FALLBACK_STACK}`;
    }
    return MONOSPACE_FALLBACK_STACK;
  }

  protected override applyDomFontAndLineHeight(style: CSSStyleDeclaration, lineHeightPx: number): void {
    super.applyDomFontAndLineHeight(style, lineHeightPx);
    style.fontFamily = this.monospaceFontFamilyStack();
  }

  protected override getFontMeasureString(): string {
    return `${this._font.size}px ${this.monospaceFontFamilyStack()}`;
  }
}
