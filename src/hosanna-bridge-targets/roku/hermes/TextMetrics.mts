import type { FontMeasure } from '@hs-platform/RokuSdk';
import type { TmNodeRef } from '@hs-platform/RokuTree';

interface Label {
  text: string;
  width: number;
  height: number;
  lineSpacing: number;
  wrap: boolean;
  maxLines: number;
  numLines: number;
}

// TM can't synchronously query a pending Label. Measure against the same native
// Font as the visible label. SceneGraph still renders and ellipsizes the text.
export function measureLabel(api: FontMeasure, ref: TmNodeRef, label: Label) {
  const { width, height, text, wrap, maxLines, numLines, lineSpacing } = label;
  const bounds = { x: 0, y: 0, width, height };
  if ((width && height) || !text) return bounds;
  let line: number;
  try {
    line = api.getOneLineHeight(ref);
  } catch (error) {
    // SG can still auto-size the visible Label while a dynamic font loads.
    if (__HERMES_DIAGNOSTICS__) console.warn('HS_JS_PENDING_FONT ' + (error as Error).stack);
    return bounds;
  }
  if (!(line > 0)) return bounds;
  const advance = (value: string) => api.getOneLineWidth(ref, value, 65535);
  const limit = numLines || maxLines || Infinity;
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    if (lines >= limit) break;
    lines++;
    if (!width) bounds.width = Math.max(bounds.width, advance(paragraph));
    if (!wrap || !width || lines >= limit || advance(paragraph) <= width) continue;
    let current = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? current + ' ' + word : word;
      if (current && advance(candidate) > width) {
        current = word;
        lines++;
      } else current = candidate;
      if (lines >= limit) break;
      if (advance(word) > width) {
        current = '';
        for (const letter of word) {
          if (current && advance(current + letter) > width) {
            lines++;
            current = '';
            if (lines >= limit) break;
          }
          current += letter;
        }
      }
      if (lines >= limit) break;
    }
  }
  if (!height) {
    const count = numLines || lines;
    bounds.height = line * count + Math.max(0, count - 1) * lineSpacing;
  }
  if (__HERMES_DIAGNOSTICS__) {
    console.warn('HS_JS_MEASURE ' + text.length + ' ' + line + ' ' + bounds.width + 'x' + bounds.height);
  }
  return bounds;
}
