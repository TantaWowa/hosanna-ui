/// <reference lib="es2022.intl" />
import type { FontMetrics } from './fontMetrics';

// Regular labels fit whole graphemes. The mono node deliberately has a
// different, byte-oriented contract (OS 16.1.4 monospace-grapheme probe).
let segmenter: Intl.Segmenter | undefined;
function clusters(text: string) {
  if (/^[\x20-\x7e]*$/.test(text)) return text.split('');
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), part => part.segment);
}

function fittingCount(count: number, fits: (n: number) => boolean) {
  let low = 0;
  let high = count;
  while (low < high) {
    const n = Math.ceil((low + high) / 2);
    if (fits(n)) low = n;
    else high = n - 1;
  }
  return low;
}

export interface LabelOptions {
  width: number;
  height: number;
  text: string;
  wrap: boolean;
  lineSpacing: number;
  numLines: number;
  maxLines: number;
  displayPartialLines: boolean;
  ellipsisText: string;
  ellipsizeOnBoundary: boolean;
  leadingEllipsis: boolean;
  truncateOnDelimiter: string;
  wordBreakChars: string;
}

function atBreak(c: string, extra: string) {
  return c === ' ' || c === '-' || extra.includes(c);
}

export function cut(text: string, options: LabelOptions, font: FontMetrics, width = options.width) {
  const { ellipsizeOnBoundary: boundary, leadingEllipsis: lead, truncateOnDelimiter: delimiter } = options;
  if (delimiter && text.includes(delimiter)) return text.slice(0, text.indexOf(delimiter));
  const dots = options.ellipsisText || '...';
  const units = clusters(text);
  function candidate(n: number) {
    const part = lead
      ? units
          .slice(units.length - n)
          .join('')
          .trimStart()
      : units.slice(0, n).join('').trimEnd();
    const space = boundary && part ? ' ' : '';
    return lead ? dots + space + part : part + space + dots;
  }
  let n = fittingCount(units.length, n => font.width(candidate(n)) <= width);
  if (boundary) {
    while (n && n < units.length && !atBreak(units[lead ? units.length - n - 1 : n], options.wordBreakChars)) n--;
  }
  return candidate(n);
}

// Scan each paragraph once. Keep hard breaks distinct from soft breaks so
// empty paragraphs survive. A word wider than the box still makes progress.
export function wrapParagraph(
  text: string,
  width: number,
  font: Pick<FontMetrics, 'width'>,
  extra = '',
  hardBreak = false,
  styledLines = 0,
  ellipsisRow = -1
) {
  if (!width || font.width(text) <= width) return [text];
  const rows: string[] = [];
  const units = clusters(text);
  let start = 0;
  while (start < units.length) {
    // Measure complete prefixes so both positive and negative kerning
    // are applied before deciding where to break. Limit the search to a
    // single line, including for long unbroken words.
    const fits = (n: number) => font.width(units.slice(start, start + n).join('')) <= width;
    const left = units.length - start;
    let limit = Math.min(16, left);
    while (limit < left && fits(limit)) limit = Math.min(left, limit * 2);
    let end = start + Math.max(1, fittingCount(limit, fits));
    const overflow = end < units.length;
    if (units[end] === ' ') {
      // Styled text keeps a final space when another line can be shown.
      // Carry the preceding grapheme with it instead of leaving it alone.
      const carry = hardBreak && end === units.length - 1 && rows.length + 1 < styledLines && end > start + 1;
      end += carry ? -1 : 1;
    } else if (overflow && rows.length !== ellipsisRow) {
      // Back up to a word boundary except when a trailing ellipsis
      // can use the first few graphemes of that word on this row.
      let boundary = end;
      while (boundary > start && !atBreak(units[boundary - 1], extra)) boundary--;
      if (boundary > start) end = boundary;
    }
    rows.push(units.slice(start, end).join('').trimEnd());
    start = end;
    while (units[start] === ' ') start++;
    if (hardBreak && start === units.length && units[end - 1] === ' ' && overflow) rows.push('');
  }
  return rows;
}

export function labelLayout(options: LabelOptions, font: FontMetrics) {
  const { width, height, lineSpacing, wrap, displayPartialLines, numLines, maxLines } = options;
  const text = options.text.replace(/\r/g, ' ');
  const paragraphs = text.trimEnd().split('\n');
  const pitch = Math.max(1, font.height + lineSpacing);
  const fit =
    !wrap || !height
      ? Infinity
      : displayPartialLines
        ? Math.ceil(height / pitch)
        : Math.max(0, Math.floor((height + lineSpacing) / pitch));
  const count = Math.max(0, Math.min(fit, numLines || maxLines || Infinity));
  const lines: string[] = [];
  if (wrap && width > 0) {
    const extend =
      !displayPartialLines && !options.ellipsizeOnBoundary && !options.leadingEllipsis && !options.truncateOnDelimiter;
    for (const [index, paragraph] of paragraphs.entries()) {
      const last = extend ? count - lines.length - 1 : -1;
      const rows = wrapParagraph(
        paragraph,
        width,
        font,
        options.wordBreakChars,
        index + 1 < paragraphs.length,
        0,
        last
      );
      for (const row of rows) lines.push(row);
    }
  } else {
    lines.push(paragraphs[0].trimEnd());
  }
  const limited = count < lines.length && lines.length > 1 && !displayPartialLines;
  let ellipsized = limited;
  const visible = lines.slice(0, count).map((text, index) => {
    if (width && ((limited && index === count - 1) || font.width(text) > width)) {
      ellipsized = true;
      return cut(text, options, font);
    }
    return text;
  });
  const reserved = numLines || Math.max(1, visible.length);
  return {
    width: width || text.split('\n').reduce((sum, line) => sum + font.width(line), 0),
    height: height || (reserved - 1) * pitch + font.height,
    pitch,
    lines: (wrap && !width) || (displayPartialLines && (!width || !height)) ? [] : visible,
    ellipsized,
    wrapped: wrap && text ? visible.length : 0,
  };
}

const encoder = new TextEncoder();
export function monoLayout(text: string, width: number, cell: number, boundary: boolean, extra: string) {
  const bytes = encoder.encode(text);
  const count = width > 0 ? Math.floor(width / cell) : bytes.length;
  const ellipsized = count < bytes.length;
  let end = bytes.length;
  let suffix = '';
  if (ellipsized) {
    suffix = boundary ? ' ...' : '...';
    end = Math.max(0, count - suffix.length);
    if (boundary) {
      const breaks = encoder.encode(' -' + extra);
      while (end && !breaks.includes(bytes[end - 1])) end--;
      if (bytes[end - 1] === 32) end--;
    } else {
      // Drop a partial trailing UTF-8 sequence. Complete multibyte
      // sequences still consume cells, with no visible glyph.
      while (end && (bytes[end] & 0xc0) === 0x80) end--;
    }
  }
  const cells = Array.from(bytes.subarray(0, end), byte =>
    byte >= 32 && byte < 127 ? String.fromCharCode(byte) : ' '
  );
  return { width: width || bytes.length * cell, cells: cells.concat(suffix.split('')), ellipsized };
}
