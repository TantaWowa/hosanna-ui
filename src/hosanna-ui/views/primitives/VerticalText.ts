// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { VerticalTextViewStruct, VerticalText } from '@hs-generated/hosanna-ui/views/primitives/VerticalText-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { VerticalTextState } from '@hs-generated/hosanna-ui/views/primitives/VerticalText-generated-struct';
export { VerticalTextViewStruct, VerticalText };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewState, ViewStruct } from '../lib/view-api';
import { Label } from './Label';
import { ISGNFont, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IAudioGuideItem } from '../../hosanna-api';

/** Direction in which new vertical columns are placed. */
export enum VerticalTextColumnFlow {
  RightToLeft = 'rightToLeft',
  LeftToRight = 'leftToRight',
}

export interface VerticalTextGlyphLayout {
  glyph: string;
  glyphIndex: number;
  column: number;
  row: number;
  x: number;
  y: number;
}

export interface VerticalTextLayout {
  glyphs: VerticalTextGlyphLayout[];
  columnCount: number;
  contentWidth: number;
  contentHeight: number;
}

interface CodePointRead {
  value: number;
  length: number;
}

/**
 * A composed, opt-in vertical text control.
 *
 * Each grapheme cluster is rendered by an ordinary Label child. Applications that do not
 * instantiate VerticalText pay no renderer, measurement, or steady-state Label overhead.
 * The control provides vertical flow and column placement; glyph rotation and the complete
 * Unicode UAX #50 orientation table are intentionally left to the selected font/platform.
 */
@view('VerticalText')
export class VerticalTextView<T extends VerticalTextState = VerticalTextState> extends BaseView<T> {
  @state text = '';
  @state font?: ISGNFont | string;
  @state fontKey = '';
  @state fontStyleKey = '';
  @state color = '#ffffff';
  /** Explicit width and height of every grapheme cell. */
  @state cellSize: [number, number] = [48, 48];
  @state glyphSpacing = 0;
  @state columnSpacing = 0;
  /** Zero derives the row limit from height, or uses one unbounded column when height is zero. */
  @state maxGlyphsPerColumn = 0;
  @state columnFlow = VerticalTextColumnFlow.RightToLeft;
  @state horizontalAlignment = SGHorizontalAlignment.Left;
  @state verticalAlignment = SGVerticalAlignment.Top;

  compositeView = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const layout = this.getVerticalLayout();
    const views: ViewStruct<ViewState>[] = [];
    const cellWidth = Math.max(0, this.cellSize[0]);
    const cellHeight = Math.max(0, this.cellSize[1]);

    for (const glyph of layout.glyphs) {
      views.push(Label({
        id: `verticalTextGlyph_${glyph.glyphIndex}`,
        text: glyph.glyph,
        font: this.font,
        fontKey: this.fontKey,
        fontStyleKey: this.fontStyleKey,
        color: this.color,
        width: cellWidth,
        height: cellHeight,
        translation: [glyph.x, glyph.y],
        maxLines: 1,
        wrap: false,
        horizontalAlignment: SGHorizontalAlignment.Center,
        verticalAlignment: SGVerticalAlignment.Center,
      }));
    }
    return views;
  }

  override measure(): void {
    const layout = this.getVerticalLayout();
    this.calculatedWidth = this.width > 0 ? this.width : layout.contentWidth;
    this.calculatedHeight = this.height > 0 ? this.height : layout.contentHeight;
    this.isLayoutDirty = false;
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || this.text);
  }

  private getVerticalLayout(): VerticalTextLayout {
    return layoutVerticalText({
      text: this.text,
      cellSize: this.cellSize,
      glyphSpacing: this.glyphSpacing,
      columnSpacing: this.columnSpacing,
      maxGlyphsPerColumn: this.maxGlyphsPerColumn,
      width: this.width,
      height: this.height,
      columnFlow: this.columnFlow,
      horizontalAlignment: this.horizontalAlignment,
      verticalAlignment: this.verticalAlignment,
    });
  }
}

export function layoutVerticalText(options: {
  text: string;
  cellSize: [number, number];
  glyphSpacing?: number;
  columnSpacing?: number;
  maxGlyphsPerColumn?: number;
  width?: number;
  height?: number;
  columnFlow?: VerticalTextColumnFlow;
  horizontalAlignment?: SGHorizontalAlignment;
  verticalAlignment?: SGVerticalAlignment;
}): VerticalTextLayout {
  const graphemes = segmentVerticalTextGraphemes(options.text || '');
  const cellWidth = Math.max(0, options.cellSize[0]);
  const cellHeight = Math.max(0, options.cellSize[1]);
  const glyphSpacing = Math.max(0, options.glyphSpacing ?? 0);
  const columnSpacing = Math.max(0, options.columnSpacing ?? 0);
  const width = Math.max(0, options.width ?? 0);
  const height = Math.max(0, options.height ?? 0);
  let rowLimit = Math.max(0, Math.floor(options.maxGlyphsPerColumn ?? 0));
  if (rowLimit === 0 && height > 0 && cellHeight > 0) {
    rowLimit = Math.max(1, Math.floor((height + glyphSpacing) / (cellHeight + glyphSpacing)));
  }
  if (rowLimit === 0) {
    rowLimit = Math.max(1, graphemes.length);
  }

  const rawGlyphs: Array<{ glyph: string; glyphIndex: number; column: number; row: number }> = [];
  let column = 0;
  let row = 0;
  let glyphIndex = 0;
  let maximumRows = 0;
  for (const glyph of graphemes) {
    if (glyph === '\n' || glyph === '\r' || glyph === '\r\n') {
      column++;
      row = 0;
      continue;
    }
    if (row >= rowLimit) {
      column++;
      row = 0;
    }
    rawGlyphs.push({ glyph, glyphIndex, column, row });
    glyphIndex++;
    row++;
    maximumRows = Math.max(maximumRows, row);
  }

  const columnCount = rawGlyphs.length > 0 ? column + 1 : 0;
  const contentWidth = columnCount > 0 ? columnCount * cellWidth + (columnCount - 1) * columnSpacing : 0;
  const contentHeight = maximumRows > 0 ? maximumRows * cellHeight + (maximumRows - 1) * glyphSpacing : 0;
  const horizontalOffset = getHorizontalOffset(width, contentWidth, options.horizontalAlignment ?? SGHorizontalAlignment.Left);
  const verticalOffset = getVerticalOffset(height, contentHeight, options.verticalAlignment ?? SGVerticalAlignment.Top);
  const columnFlow = options.columnFlow ?? VerticalTextColumnFlow.RightToLeft;
  const glyphs: VerticalTextGlyphLayout[] = [];

  for (const rawGlyph of rawGlyphs) {
    const physicalColumn = columnFlow === VerticalTextColumnFlow.RightToLeft
      ? columnCount - 1 - rawGlyph.column
      : rawGlyph.column;
    glyphs.push({
      ...rawGlyph,
      x: horizontalOffset + physicalColumn * (cellWidth + columnSpacing),
      y: verticalOffset + rawGlyph.row * (cellHeight + glyphSpacing),
    });
  }

  return { glyphs, columnCount, contentWidth, contentHeight };
}

/**
 * Segments text without Intl.Segmenter so the same clusters are produced in TypeScript and
 * generated BrightScript. It covers surrogate pairs, combining/variation marks, emoji modifiers,
 * ZWJ emoji sequences, keycaps, paired regional indicators, and Hangul composition boundaries.
 */
export function segmentVerticalTextGraphemes(text: string): string[] {
  const graphemes: string[] = [];
  let current = '';
  let previousCodePoint = -1;
  let regionalIndicatorCount = 0;
  let index = 0;

  while (index < text.length) {
    const codePoint = readCodePoint(text, index);
    const part = text.slice(index, index + codePoint.length);
    index += codePoint.length;

    const joinsCurrent = current !== '' && (
      (previousCodePoint === 0x000d && codePoint.value === 0x000a)
      || isGraphemeExtend(codePoint.value)
      || codePoint.value === 0x200d
      || previousCodePoint === 0x200d
      || isHangulContinuation(previousCodePoint, codePoint.value)
      || (isRegionalIndicator(codePoint.value) && regionalIndicatorCount % 2 === 1)
    );

    if (!joinsCurrent && current !== '') {
      graphemes.push(current);
      current = '';
      regionalIndicatorCount = 0;
    }
    current += part;
    if (isRegionalIndicator(codePoint.value)) {
      regionalIndicatorCount++;
    } else if (!isGraphemeExtend(codePoint.value) && codePoint.value !== 0x200d) {
      regionalIndicatorCount = 0;
    }
    previousCodePoint = codePoint.value;
  }

  if (current !== '') {
    graphemes.push(current);
  }
  return graphemes;
}

function readCodePoint(text: string, index: number): CodePointRead {
  const first = text.charCodeAt(index);
  if (first >= 0xd800 && first <= 0xdbff && index + 1 < text.length) {
    const second = text.charCodeAt(index + 1);
    if (second >= 0xdc00 && second <= 0xdfff) {
      return {
        value: 0x10000 + (first - 0xd800) * 0x400 + second - 0xdc00,
        length: 2,
      };
    }
  }
  return { value: first, length: 1 };
}

function isRegionalIndicator(value: number): boolean {
  return value >= 0x1f1e6 && value <= 0x1f1ff;
}

function isGraphemeExtend(value: number): boolean {
  if (value >= 0x0300 && value <= 0x036f) return true;
  if (value >= 0x0610 && value <= 0x061a) return true;
  if (value >= 0x064b && value <= 0x065f) return true;
  if (value === 0x0670) return true;
  if (value >= 0x06d6 && value <= 0x06ed) return true;
  if (value >= 0x1ab0 && value <= 0x1aff) return true;
  if (value >= 0x1dc0 && value <= 0x1dff) return true;
  if (value >= 0x20d0 && value <= 0x20ff) return true;
  if (value >= 0x3099 && value <= 0x309a) return true;
  if (value >= 0xfe00 && value <= 0xfe0f) return true;
  if (value >= 0xfe20 && value <= 0xfe2f) return true;
  if (value >= 0x1f3fb && value <= 0x1f3ff) return true;
  if (value >= 0xe0020 && value <= 0xe007f) return true;
  if (value >= 0xe0100 && value <= 0xe01ef) return true;
  return false;
}

function isHangulContinuation(previous: number, nextValue: number): boolean {
  const previousType = getHangulType(previous);
  const nextType = getHangulType(nextValue);
  return (previousType === 'L' && (nextType === 'L' || nextType === 'V' || nextType === 'LV' || nextType === 'LVT'))
    || ((previousType === 'LV' || previousType === 'V') && (nextType === 'V' || nextType === 'T'))
    || ((previousType === 'LVT' || previousType === 'T') && nextType === 'T');
}

function getHangulType(value: number): string {
  if ((value >= 0x1100 && value <= 0x115f) || (value >= 0xa960 && value <= 0xa97c)) return 'L';
  if ((value >= 0x1160 && value <= 0x11a7) || (value >= 0xd7b0 && value <= 0xd7c6)) return 'V';
  if ((value >= 0x11a8 && value <= 0x11ff) || (value >= 0xd7cb && value <= 0xd7fb)) return 'T';
  if (value >= 0xac00 && value <= 0xd7a3) return (value - 0xac00) % 28 === 0 ? 'LV' : 'LVT';
  return '';
}

function getHorizontalOffset(width: number, contentWidth: number, alignment: SGHorizontalAlignment): number {
  if (width <= contentWidth) return 0;
  if (alignment === SGHorizontalAlignment.Center) return (width - contentWidth) / 2;
  if (alignment === SGHorizontalAlignment.Right) return width - contentWidth;
  return 0;
}

function getVerticalOffset(height: number, contentHeight: number, alignment: SGVerticalAlignment): number {
  if (height <= contentHeight) return 0;
  if (alignment === SGVerticalAlignment.Center) return (height - contentHeight) / 2;
  if (alignment === SGVerticalAlignment.Bottom) return height - contentHeight;
  return 0;
}
