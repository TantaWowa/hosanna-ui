import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNMultiStyleLabel } from '../../common/sg-api';
import { WebSGLabel } from './WebSGLabel';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

interface MultiStyleFragment {
  text: string;
  style: string;
}

function unescapeRokuText(text: string): string {
  return String(text).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

export class WebSGMultiStyleLabel extends WebSGLabel implements ISGNMultiStyleLabel {
  @sgField drawingStyles: Record<string, { fontUri?: string; fontSize?: number; color?: string }> = {};

  override get _subType(): string {
    return 'MultiStyleLabel';
  }

  override render(): void {
    super.render();
    this.renderStyledSpans();
  }

  private renderStyledSpans(): void {
    if (!this.div) return;
    const fragments = parseMultiStyleFragments(this.text, this.drawingStyles);
    // One inline formatting context preserves spaces and wrapping between
    // runs. The label itself is a flex container for vertical alignment.
    const line = document.createElement('div');
    line.style.minWidth = '0';
    line.style.lineHeight = this.div.style.lineHeight;
    // Device line widths are integral. A fractional advance up to the
    // rounding boundary still fits, even at exactly the declared width.
    if (this.wrap && this.width > 0) line.style.marginRight = '-0.5px';
    if (!this.wrap && this.width > 0) {
      line.style.overflow = 'hidden';
      line.style.textOverflow = 'ellipsis';
    }
    for (const fragment of fragments) {
      const span = document.createElement('span');
      span.textContent = unescapeRokuText(fragment.text);
      this.applyDrawingStyle(span, fragment.style);
      line.appendChild(span);
    }
    this.div.replaceChildren(line);
    // A tall glyph can extend beyond the line box even when the label
    // has no height limit and the entire run is visible.
    const limited = this.height > 0 || this.numLines > 0 || this.maxLines > 0;
    this.isTextEllipsized =
      (this.width > 0 && line.scrollWidth > line.clientWidth) || (limited && line.scrollHeight > this.div.clientHeight);
  }

  private applyDrawingStyle(span: HTMLSpanElement, styleName: string): void {
    const drawingStyle = this.drawingStyles[styleName] ?? this.drawingStyles.default;
    if (!drawingStyle) return;
    if (drawingStyle.color) span.style.color = drawingStyle.color;
    if (drawingStyle.fontSize) span.style.fontSize = `${drawingStyle.fontSize * this.getDpiScale()}px`;
    if (drawingStyle.fontUri && !drawingStyle.fontUri.startsWith('font:')) {
      span.style.fontFamily = `"${normalizePkgUri(drawingStyle.fontUri)}"`;
      // The default condensed system font's extra tracking would otherwise
      // change line breaks in packaged fonts that have their own metrics.
      // Edge keeps fractional advances. Device advances round down to
      // whole design pixels, losing about half a pixel per character.
      span.style.letterSpacing = -0.5 * this.getDpiScale() + 'px';
      span.style.lineHeight = 'normal';
    }
    if (styleName === 'bold' || styleName === 'boldItalic') span.style.fontWeight = '700';
    if (styleName === 'italic' || styleName === 'boldItalic') span.style.fontStyle = 'italic';
    if (styleName === 'code') span.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  }
}

export function parseMultiStyleFragments(markup: string, drawingStyles: Record<string, unknown>): MultiStyleFragment[] {
  const fragments: MultiStyleFragment[] = [];
  const styleNames = new Map(Object.keys(drawingStyles).map(style => [style.toLowerCase(), style]));
  const tagRegex = /<\/?([A-Za-z][A-Za-z0-9_-]*)>/g;
  let activeStyle = 'default';
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(markup)) !== null) {
    if (match.index > cursor) {
      fragments.push({ text: markup.slice(cursor, match.index), style: activeStyle });
    }
    const fullTag = match[0];
    const styleName = styleNames.get(match[1].toLowerCase());
    if (styleName) {
      activeStyle = fullTag.startsWith('</') ? 'default' : styleName;
    } else {
      fragments.push({ text: fullTag, style: activeStyle });
    }
    cursor = match.index + fullTag.length;
  }

  if (cursor < markup.length) {
    fragments.push({ text: markup.slice(cursor), style: activeStyle });
  }

  return fragments;
}
