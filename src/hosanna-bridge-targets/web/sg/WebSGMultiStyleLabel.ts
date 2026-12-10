import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNMultiStyleLabel } from '../../common/sg-api';
import { WebSGLabel } from './WebSGLabel';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

interface MultiStyleFragment {
  text: string;
  style: string;
}

function unescapeRokuText(text: string): string {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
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
    this.div.textContent = '';
    for (const fragment of fragments) {
      const span = document.createElement('span');
      span.textContent = unescapeRokuText(fragment.text);
      this.applyDrawingStyle(span, fragment.style);
      this.div.appendChild(span);
    }
  }

  private applyDrawingStyle(span: HTMLSpanElement, styleName: string): void {
    const drawingStyle = this.drawingStyles[styleName] ?? this.drawingStyles.default;
    if (!drawingStyle) return;
    if (drawingStyle.color) span.style.color = drawingStyle.color;
    if (drawingStyle.fontSize) span.style.fontSize = `${drawingStyle.fontSize * this.getDpiScale()}px`;
    if (drawingStyle.fontUri) {
      span.style.fontFamily = `"${normalizePkgUri(drawingStyle.fontUri)}"`;
    }
    if (styleName === 'bold' || styleName === 'boldItalic') span.style.fontWeight = '700';
    if (styleName === 'italic' || styleName === 'boldItalic') span.style.fontStyle = 'italic';
    if (styleName === 'code') span.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  }
}

export function parseMultiStyleFragments(markup: string, drawingStyles: Record<string, unknown>): MultiStyleFragment[] {
  const fragments: MultiStyleFragment[] = [];
  const styleNames = new Set(Object.keys(drawingStyles).filter((style) => style !== 'default'));
  const tagRegex = /<\/?([A-Za-z][A-Za-z0-9_-]*)>/g;
  let activeStyle = 'default';
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(markup)) !== null) {
    if (match.index > cursor) {
      fragments.push({ text: markup.slice(cursor, match.index), style: activeStyle });
    }
    const fullTag = match[0];
    const styleName = match[1];
    if (styleNames.has(styleName)) {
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
