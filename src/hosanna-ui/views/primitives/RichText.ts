// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { RichTextViewStruct, RichText } from '@hs-generated/hosanna-ui/views/primitives/RichText-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { RichTextState } from '@hs-generated/hosanna-ui/views/primitives/RichText-generated-struct';
export { RichTextViewStruct, RichText };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewState, ViewStruct } from '../lib/view-api';
import { VGroup } from '../groups/VGroup';
import { MultiStyleLabel } from './MultiStyleLabel';

export type RichTextRunStyle = 'body' | 'bold' | 'italic' | 'boldItalic' | 'code';
export type RichTextBlockKind = 'paragraph' | 'heading' | 'subheading' | 'bullet' | 'numbered' | 'code';

export interface RichTextRun {
  text: string;
  style?: RichTextRunStyle;
}

export interface RichTextBlock {
  kind: RichTextBlockKind;
  runs: RichTextRun[];
  index?: number;
}

export interface RichTextDrawingStyle {
  fontUri?: string;
  fontSize?: number;
  color?: string;
}

export type RichTextDrawingStyles = Record<'default' | RichTextRunStyle, RichTextDrawingStyle>;

export interface RokuMultiStyleLabelPayload {
  text: string;
  drawingStyles: RichTextDrawingStyles;
}

const DEFAULT_BODY_FONT = 'pkg:/assets/fonts/DMSans-Regular.ttf, 15';
const DEFAULT_BOLD_FONT = 'pkg:/assets/fonts/DMSans-Bold.ttf, 15';
const DEFAULT_ITALIC_FONT = 'pkg:/assets/fonts/DMSans-Italic.ttf, 15';
const DEFAULT_CODE_FONT = 'pkg:/assets/fonts/DMSans-Regular.ttf, 13';
const DEFAULT_HEADING_FONT = 'pkg:/assets/fonts/Fraunces-SemiBold.ttf, 19';
const DEFAULT_SUBHEADING_FONT = 'pkg:/assets/fonts/Fraunces-SemiBold.ttf, 16';

@view('RichText')
export class RichTextView<T extends RichTextState = RichTextState> extends BaseView<T> {
  @state blocks: RichTextBlock[] = [];
  @state baseFontKey = DEFAULT_BODY_FONT;
  @state boldFontKey = DEFAULT_BOLD_FONT;
  @state italicFontKey = DEFAULT_ITALIC_FONT;
  @state boldItalicFontKey = DEFAULT_BOLD_FONT;
  @state codeFontKey = DEFAULT_CODE_FONT;
  @state headingFontKey = DEFAULT_HEADING_FONT;
  @state subheadingFontKey = DEFAULT_SUBHEADING_FONT;
  @state color = '#333333';
  @state headingColor = '#111111';
  @state codeColor = '#333333';
  @state blockSpacing = 10;
  @state lineSpacing = 12;

  protected override getViews(): ViewStruct<ViewState>[] {
    const views = this.blocks.map((block, index) => {
      const fontKey = this.getBlockFontKey(block.kind);
      const payload = toRokuMultiStyleLabelPayload(block, this.getDrawingStyles(block.kind));
      return MultiStyleLabel({
        id: `richTextBlock_${index}`,
        text: payload.text,
        plainText: richTextBlockToPlainText(block),
        drawingStyles: payload.drawingStyles,
        width: this.width,
        color: this.getBlockColor(block.kind),
        fontKey,
        wrap: true,
        lineSpacing: this.lineSpacing,
      });
    });

    return [
      VGroup(views)
        .id('richTextBlocks')
        .width(this.width)
        .itemSpacing(this.blockSpacing),
    ];
  }

  override measure(): void {
    const width = this.width;
    let height = 0;
    for (let i = 0; i < this.blocks.length; i++) {
      const block = this.blocks[i];
      const fontSize = this.getBlockFontSize(block.kind);
      const lineHeight = fontSize + this.lineSpacing;
      height += estimateWrappedTextHeight(richTextBlockToPlainText(block), width, fontSize, lineHeight);
      if (i < this.blocks.length - 1) height += this.blockSpacing;
    }
    this.calculatedWidth = width;
    this.calculatedHeight = this.height && this.height > 0 ? this.height : height;
    this.isLayoutDirty = false;
  }

  private getBlockFontKey(kind: RichTextBlockKind): string {
    if (kind === 'heading') return this.headingFontKey;
    if (kind === 'subheading') return this.subheadingFontKey;
    if (kind === 'code') return this.codeFontKey;
    return this.baseFontKey;
  }

  private getBlockFontSize(kind: RichTextBlockKind): number {
    return parseFontKey(this.getBlockFontKey(kind)).fontSize ?? (kind === 'heading' ? 19 : kind === 'subheading' ? 16 : kind === 'code' ? 13 : 15);
  }

  private getBlockColor(kind: RichTextBlockKind): string {
    return kind === 'heading' || kind === 'subheading' ? this.headingColor : kind === 'code' ? this.codeColor : this.color;
  }

  private getDrawingStyles(kind: RichTextBlockKind): RichTextDrawingStyles {
    const color = this.getBlockColor(kind);
    return createRichTextDrawingStyles({
      baseFontKey: this.getBlockFontKey(kind),
      boldFontKey: this.boldFontKey,
      italicFontKey: this.italicFontKey,
      boldItalicFontKey: this.boldItalicFontKey,
      codeFontKey: this.codeFontKey,
      color,
      codeColor: this.codeColor,
    });
  }
}

export function richTextBlockToPlainText(block: RichTextBlock): string {
  return getDisplayRuns(block).map((textRun) => textRun.text).join('');
}

export function toRokuMultiStyleLabelPayload(block: RichTextBlock, drawingStyles: RichTextDrawingStyles): RokuMultiStyleLabelPayload {
  return {
    text: getDisplayRuns(block).map((textRun) => runToRokuMarkup(textRun)).join(''),
    drawingStyles,
  };
}

export function createRichTextDrawingStyles(options: {
  baseFontKey?: string;
  boldFontKey?: string;
  italicFontKey?: string;
  boldItalicFontKey?: string;
  codeFontKey?: string;
  color?: string;
  codeColor?: string;
}): RichTextDrawingStyles {
  const base = styleFromFontKey(options.baseFontKey || DEFAULT_BODY_FONT, options.color || '#333333ff');
  return {
    default: base,
    body: base,
    bold: styleFromFontKey(options.boldFontKey || options.baseFontKey || DEFAULT_BOLD_FONT, options.color || '#333333ff'),
    italic: styleFromFontKey(options.italicFontKey || options.baseFontKey || DEFAULT_ITALIC_FONT, options.color || '#333333ff'),
    boldItalic: styleFromFontKey(options.boldItalicFontKey || options.boldFontKey || options.baseFontKey || DEFAULT_BOLD_FONT, options.color || '#333333ff'),
    code: styleFromFontKey(options.codeFontKey || DEFAULT_CODE_FONT, options.codeColor || options.color || '#333333ff'),
  };
}

export function stripRokuMultiStyleMarkup(markup: string): string {
  return unescapeRokuText(String(markup || '').replace(/<\/?[A-Za-z][A-Za-z0-9_-]*>/g, ''));
}

export function escapeRokuText(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function unescapeRokuText(text: string): string {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseRichTextFontSize(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index++) {
    const charCode = value.charCodeAt(index);
    if (charCode < 48 || charCode > 57) {
      return 0;
    }
    result = result * 10 + charCode - 48;
  }
  return result;
}

export function parseFontKey(fontKey: string | undefined): RichTextDrawingStyle {
  const [fontUriPart, sizePart] = String(fontKey || '').split(',');
  const fontUri = fontUriPart.trim() || undefined;
  const fontSize = sizePart ? parseRichTextFontSize(sizePart.trim()) : undefined;
  return {
    ...(fontUri ? { fontUri } : {}),
    ...(Number.isFinite(fontSize) ? { fontSize } : {}),
  };
}

export function estimateWrappedTextHeight(text: string, width: number, fontSize: number, lineHeight: number): number {
  if (!text) return lineHeight;
  const charsPerLine = Math.max(8, Math.floor(Math.max(1, width) / (fontSize * 0.58)));
  let lines = 0;
  for (const hardLine of text.split('\n')) {
    lines += Math.max(1, Math.ceil(hardLine.length / charsPerLine));
  }
  return lines * lineHeight;
}

function styleFromFontKey(fontKey: string, color: string): RichTextDrawingStyle {
  const style = parseFontKey(fontKey);
  return { ...style, color };
}

function getDisplayRuns(block: RichTextBlock): RichTextRun[] {
  const prefix = block.kind === 'bullet' ? '\u2022  ' : block.kind === 'numbered' ? `${block.index ?? 1}.  ` : '';
  if (!prefix) return normalizeRuns(block.runs);
  return normalizeRuns([{ text: prefix, style: 'body' }, ...block.runs]);
}

function normalizeRuns(runs: RichTextRun[]): RichTextRun[] {
  const out: RichTextRun[] = [];
  for (const textRun of runs) {
    if (!textRun.text) continue;
    const style = textRun.style || 'body';
    const prev = out[out.length - 1];
    if (prev && (prev.style || 'body') === style) {
      prev.text += textRun.text;
    } else {
      out.push({ text: textRun.text, style });
    }
  }
  return out;
}

function runToRokuMarkup(textRun: RichTextRun): string {
  const style = textRun.style || 'body';
  const text = escapeRokuText(textRun.text);
  return style === 'body' ? text : `<${style}>${text}</${style}>`;
}
