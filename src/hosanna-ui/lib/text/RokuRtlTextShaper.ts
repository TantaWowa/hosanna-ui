import { ReadingDirection } from '../locale';

/**
 * Joining entry for an Arabic-script letter: `[final, initial, medial]`.
 * Isolated forms intentionally stay at the base Unicode codepoint (`U+0621..U+064A`)
 * because fonts such as Tajawal map isolated glyphs at the base codepoint rather
 * than Presentation Forms-B (`0xFE80`, `0xFE8D`, etc.).
 * `0` indicates that the letter does not join to the following character (right-joining).
 */
interface ArabicJoiningEntry {
  finalCode: number;
  initialCode: number;
  medialCode: number;
}

const ARABIC_JOINING_MAP: Record<number, ArabicJoiningEntry> = {};

function registerArabicJoining(code: number, finalCode: number, initialCode: number, medialCode: number): void {
  ARABIC_JOINING_MAP[code] = { finalCode, initialCode, medialCode };
}

// Right-joining Arabic letters (join previous only)
registerArabicJoining(0x0622, 0xfe82, 0, 0); // Alef with Madda
registerArabicJoining(0x0623, 0xfe84, 0, 0); // Alef with Hamza Above
registerArabicJoining(0x0624, 0xfe86, 0, 0); // Waw with Hamza
registerArabicJoining(0x0625, 0xfe88, 0, 0); // Alef with Hamza Below
registerArabicJoining(0x0627, 0xfe8e, 0, 0); // Alef
registerArabicJoining(0x0629, 0xfe94, 0, 0); // Teh Marbuta
registerArabicJoining(0x062f, 0xfeaa, 0, 0); // Dal
registerArabicJoining(0x0630, 0xfeac, 0, 0); // Thal
registerArabicJoining(0x0631, 0xfeae, 0, 0); // Reh
registerArabicJoining(0x0632, 0xfeb0, 0, 0); // Zain
registerArabicJoining(0x0648, 0xfeee, 0, 0); // Waw
registerArabicJoining(0x0649, 0xfef0, 0, 0); // Alef Maksura

// Dual-joining Arabic letters
registerArabicJoining(0x0626, 0xfe8a, 0xfe8b, 0xfe8c); // Yeh with Hamza
registerArabicJoining(0x0628, 0xfe90, 0xfe91, 0xfe92); // Beh
registerArabicJoining(0x062a, 0xfe96, 0xfe97, 0xfe98); // Teh
registerArabicJoining(0x062b, 0xfe9a, 0xfe9b, 0xfe9c); // Theh
registerArabicJoining(0x062c, 0xfe9e, 0xfe9f, 0xfea0); // Jeem
registerArabicJoining(0x062d, 0xfea2, 0xfea3, 0xfea4); // Hah
registerArabicJoining(0x062e, 0xfea6, 0xfea7, 0xfea8); // Khah
registerArabicJoining(0x0633, 0xfeb2, 0xfeb3, 0xfeb4); // Seen
registerArabicJoining(0x0634, 0xfeb6, 0xfeb7, 0xfeb8); // Sheen
registerArabicJoining(0x0635, 0xfeba, 0xfebb, 0xfebc); // Sad
registerArabicJoining(0x0636, 0xfebe, 0xfebf, 0xfec0); // Dad
registerArabicJoining(0x0637, 0xfec2, 0xfec3, 0xfec4); // Tah
registerArabicJoining(0x0638, 0xfec6, 0xfec7, 0xfec8); // Zah
registerArabicJoining(0x0639, 0xfeca, 0xfecb, 0xfecc); // Ain
registerArabicJoining(0x063a, 0xfece, 0xfecf, 0xfed0); // Ghain
registerArabicJoining(0x0640, 0x0640, 0x0640, 0x0640); // Tatweel / Kashida
registerArabicJoining(0x0641, 0xfed2, 0xfed3, 0xfed4); // Feh
registerArabicJoining(0x0642, 0xfed6, 0xfed7, 0xfed8); // Qaf
registerArabicJoining(0x0643, 0xfeda, 0xfedb, 0xfedc); // Kaf
registerArabicJoining(0x0644, 0xfede, 0xfedf, 0xfee0); // Lam
registerArabicJoining(0x0645, 0xfee2, 0xfee3, 0xfee4); // Meem
registerArabicJoining(0x0646, 0xfee6, 0xfee7, 0xfee8); // Noon
registerArabicJoining(0x0647, 0xfeea, 0xfeeb, 0xfeec); // Heh
registerArabicJoining(0x064a, 0xfef2, 0xfef3, 0xfef4); // Yeh

// Common Farsi/Urdu extensions mapped to glyphs available in Presentation Forms-A/B
registerArabicJoining(0x067e, 0xfb57, 0xfb58, 0xfb59); // Peh
registerArabicJoining(0x06a9, 0xfeda, 0xfedb, 0xfedc); // Keheh -> Kaf forms
registerArabicJoining(0x06cc, 0xfef0, 0xfef3, 0xfef4); // Farsi Yeh

// BiDi character classes (simplified UAX #9)
const BIDI_L = 0; // Strong Left-to-Right (Latin, Greek, Cyrillic, etc.)
const BIDI_R = 1; // Strong Right-to-Left (Hebrew)
const BIDI_AL = 2; // Strong Arabic Letter
const BIDI_EN = 3; // European Number (0-9)
const BIDI_AN = 4; // Arabic-Indic Number (U+0660..U+0669, U+06F0..U+06F9)
const BIDI_ES = 5; // European Number Separator (+, -)
const BIDI_ET = 6; // European Number Terminator (#, $, %, °)
const BIDI_CS = 7; // Common Number Separator (., ,, :, /)
const BIDI_N = 8; // Neutral / Whitespace / Other Punctuation

function isBidiControlCode(code: number): boolean {
  return (
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  );
}

function isArabicTransparentMark(code: number): boolean {
  return (
    (code >= 0x0610 && code <= 0x061a) ||
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x06d6 && code <= 0x06ed)
  );
}

function isCombiningMark(code: number): boolean {
  return (
    isArabicTransparentMark(code) ||
    (code >= 0x0591 && code <= 0x05bd) ||
    code === 0x05bf ||
    code === 0x05c1 ||
    code === 0x05c2 ||
    code === 0x05c4 ||
    code === 0x05c5 ||
    code === 0x05c7 ||
    (code >= 0x0300 && code <= 0x036f)
  );
}

function isRtlScriptCode(code: number): boolean {
  return (
    (code >= 0x0590 && code <= 0x05ff) || // Hebrew
    (code >= 0x0600 && code <= 0x06ff) || // Arabic
    (code >= 0x0700 && code <= 0x07bf) || // Syriac, Arabic Supplement, Thaana
    (code >= 0x08a0 && code <= 0x08ff) || // Arabic Extended-A
    (code >= 0xfb1d && code <= 0xfdff) || // Hebrew/Arabic Presentation Forms-A
    (code >= 0xfe70 && code <= 0xfefc) // Arabic Presentation Forms-B
  );
}

/**
 * Fast-path detector: returns `true` when `text` contains any RTL script codepoint
 * or invisible BiDi control character that requires Roku shaping/reordering/stripping.
 */
export function needsRokuRtlTransform(text: string): boolean {
  if (!text) {
    return false;
  }
  const len = text.length;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0590) {
      if (isRtlScriptCode(code) || isBidiControlCode(code)) {
        return true;
      }
    }
  }
  return false;
}

function stripBidiControlChars(text: string): string {
  const len = text.length;
  let hasControl = false;
  for (let i = 0; i < len; i++) {
    if (isBidiControlCode(text.charCodeAt(i))) {
      hasControl = true;
      break;
    }
  }
  if (!hasControl) {
    return text;
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (!isBidiControlCode(code)) {
      out += text.charAt(i);
    }
  }
  return out;
}

function getLamAlefLigature(alefCode: number, joinedPrev: boolean): number {
  if (alefCode === 0x0622) return joinedPrev ? 0xfef6 : 0xfef5;
  if (alefCode === 0x0623) return joinedPrev ? 0xfef8 : 0xfef7;
  if (alefCode === 0x0625) return joinedPrev ? 0xfefa : 0xfef9;
  if (alefCode === 0x0627) return joinedPrev ? 0xfefc : 0xfefb;
  return 0;
}

function findPrevNonTransparentCode(text: string, index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    const code = text.charCodeAt(i);
    if (!isArabicTransparentMark(code)) {
      return code;
    }
  }
  return 0;
}

function findNextNonTransparentIndex(text: string, index: number): number {
  const len = text.length;
  for (let i = index + 1; i < len; i++) {
    const code = text.charCodeAt(i);
    if (!isArabicTransparentMark(code)) {
      return i;
    }
  }
  return -1;
}

function joinsLeft(code: number): boolean {
  const entry = ARABIC_JOINING_MAP[code];
  return entry !== undefined && entry.initialCode !== 0;
}

function joinsRight(code: number): boolean {
  return ARABIC_JOINING_MAP[code] !== undefined;
}

/**
 * Shapes Arabic/Farsi/Urdu logical characters into connected Arabic Presentation
 * Forms-B (plus Lam-Alef ligatures) while preserving isolated forms at their base
 * Unicode codepoints for broad TTF compatibility (including Tajawal).
 */
export function shapeArabicCursive(text: string): string {
  const len = text.length;
  if (len === 0) {
    return text;
  }
  let hasArabicBase = false;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (ARABIC_JOINING_MAP[code] !== undefined) {
      hasArabicBase = true;
      break;
    }
  }
  if (!hasArabicBase) {
    return text;
  }

  let out = '';
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    const entry = ARABIC_JOINING_MAP[code];
    if (!entry) {
      out += text.charAt(i);
      continue;
    }

    const prevCode = findPrevNonTransparentCode(text, i);
    const prevJoinsLeft = prevCode !== 0 && joinsLeft(prevCode);

    // Check Lam + Alef ligature (preserving any intervening transparent marks after the ligature)
    if (code === 0x0644) {
      const nextIdx = findNextNonTransparentIndex(text, i);
      if (nextIdx !== -1) {
        const nextCode = text.charCodeAt(nextIdx);
        const ligature = getLamAlefLigature(nextCode, prevJoinsLeft);
        if (ligature !== 0) {
          out += String.fromCharCode(ligature);
          for (let markIdx = i + 1; markIdx < nextIdx; markIdx++) {
            out += text.charAt(markIdx);
          }
          i = nextIdx;
          continue;
        }
      }
    }

    const nextIdx = findNextNonTransparentIndex(text, i);
    const nextCode = nextIdx !== -1 ? text.charCodeAt(nextIdx) : 0;
    const nextJoinsRight = nextCode !== 0 && joinsRight(nextCode);

    let shapedCode = code;
    if (prevJoinsLeft && nextJoinsRight && entry.medialCode !== 0) {
      shapedCode = entry.medialCode;
    } else if (prevJoinsLeft) {
      shapedCode = entry.finalCode;
    } else if (nextJoinsRight && entry.initialCode !== 0) {
      shapedCode = entry.initialCode;
    }
    out += String.fromCharCode(shapedCode);
  }
  return out;
}

function classifyBidiCode(code: number): number {
  // European digits 0-9
  if (code >= 0x0030 && code <= 0x0039) {
    return BIDI_EN;
  }
  // Arabic-Indic and Extended Arabic-Indic digits
  if ((code >= 0x0660 && code <= 0x0669) || (code >= 0x06f0 && code <= 0x06f9)) {
    return BIDI_AN;
  }
  // Strong Latin / Greek / Cyrillic
  if (
    (code >= 0x0041 && code <= 0x005a) ||
    (code >= 0x0061 && code <= 0x007a) ||
    (code >= 0x00c0 && code <= 0x024f) ||
    (code >= 0x0370 && code <= 0x052f)
  ) {
    return BIDI_L;
  }
  // Hebrew
  if ((code >= 0x0590 && code <= 0x05ff) || (code >= 0xfb1d && code <= 0xfb4f)) {
    return BIDI_R;
  }
  // Arabic & Presentation Forms
  if (
    (code >= 0x0600 && code <= 0x06ff) ||
    (code >= 0x0750 && code <= 0x077f) ||
    (code >= 0x08a0 && code <= 0x08ff) ||
    (code >= 0xfb50 && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfefc)
  ) {
    if (code === 0x060c || code === 0x061b || code === 0x061f) {
      return BIDI_N;
    }
    return BIDI_AL;
  }
  // Other RTL scripts (Syriac, Thaana)
  if ((code >= 0x0700 && code <= 0x074f) || (code >= 0x0780 && code <= 0x07bf)) {
    return BIDI_R;
  }
  // Weak separators / terminators
  if (code === 0x002b || code === 0x002d) {
    return BIDI_ES; // +, -
  }
  if (code === 0x0023 || code === 0x0024 || code === 0x0025 || code === 0x00b0) {
    return BIDI_ET; // #, $, %, °
  }
  if (code === 0x002c || code === 0x002e || code === 0x003a || code === 0x002f) {
    return BIDI_CS; // , . : /
  }
  return BIDI_N;
}

function mirrorRtlBracketChar(ch: string): string {
  if (ch === '(') return ')';
  if (ch === ')') return '(';
  if (ch === '[') return ']';
  if (ch === ']') return '[';
  if (ch === '{') return '}';
  if (ch === '}') return '{';
  if (ch === '<') return '>';
  if (ch === '>') return '<';
  if (ch === '\u00ab') return '\u00bb';
  if (ch === '\u00bb') return '\u00ab';
  return ch;
}

function detectParagraphBaseRtl(types: number[], readingDirection?: ReadingDirection): boolean {
  if (readingDirection === ReadingDirection.RightToLeft) {
    return true;
  }
  if (readingDirection === ReadingDirection.LeftToRight) {
    return false;
  }
  for (let i = 0; i < types.length; i++) {
    const t = types[i];
    if (t === BIDI_R || t === BIDI_AL) {
      return true;
    }
    if (t === BIDI_L) {
      return false;
    }
  }
  return false;
}

function reverseRtlSegment(segment: string): string {
  // Split into base (including UTF-16 surrogate pairs) + trailing combining marks clusters
  // so surrogate pairs and marks stay intact when the visual run is reversed.
  const clusters: string[] = [];
  const len = segment.length;
  let i = 0;
  while (i < len) {
    const code = segment.charCodeAt(i);
    let cluster = '';
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const low = segment.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        cluster = segment.charAt(i) + segment.charAt(i + 1);
        i += 2;
      } else {
        cluster = segment.charAt(i);
        i++;
      }
    } else {
      cluster = mirrorRtlBracketChar(segment.charAt(i));
      i++;
    }
    while (i < len && isCombiningMark(segment.charCodeAt(i))) {
      cluster += segment.charAt(i);
      i++;
    }
    clusters.push(cluster);
  }
  let reversed = '';
  for (let c = clusters.length - 1; c >= 0; c--) {
    reversed += clusters[c];
  }
  return reversed;
}

function reorderLineVisualBidi(line: string, readingDirection?: ReadingDirection): string {
  const len = line.length;
  if (len === 0) {
    return line;
  }

  const rawTypes: number[] = [];
  for (let i = 0; i < len; i++) {
    const code = line.charCodeAt(i);
    if (isCombiningMark(code) && i > 0) {
      rawTypes.push(rawTypes[i - 1]);
    } else {
      rawTypes.push(classifyBidiCode(code));
    }
  }

  const baseRtl = detectParagraphBaseRtl(rawTypes, readingDirection);
  const baseLevel = baseRtl ? 1 : 0;
  const types = rawTypes.slice();

  // W2/W4/W5/W6/W7 simplified weak-type resolution:
  // Keep numeric tokens (e.g., 12:30, 9:16, +1, 2026) and Latin brand suffixes (e.g., Demo+) intact.
  let lastStrong = baseRtl ? BIDI_R : BIDI_L;
  for (let i = 0; i < len; i++) {
    const t = types[i];
    if (t === BIDI_L || t === BIDI_R || t === BIDI_AL) {
      lastStrong = t;
    } else if (t === BIDI_ES) {
      const prevType = i > 0 ? types[i - 1] : BIDI_N;
      const nextType = i + 1 < len ? types[i + 1] : BIDI_N;
      if (prevType === BIDI_EN && nextType === BIDI_EN) {
        types[i] = BIDI_EN;
      } else if (prevType === BIDI_L && line.charCodeAt(i) === 0x002b) {
        // Keep a trailing '+' attached to the preceding LTR name.
        types[i] = BIDI_L;
      } else {
        types[i] = BIDI_N;
      }
    } else if (t === BIDI_CS) {
      const prevType = i > 0 ? types[i - 1] : BIDI_N;
      const nextType = i + 1 < len ? types[i + 1] : BIDI_N;
      if (prevType === BIDI_EN && nextType === BIDI_EN) {
        types[i] = BIDI_EN;
      } else if (prevType === BIDI_AN && nextType === BIDI_AN) {
        types[i] = BIDI_AN;
      } else {
        types[i] = BIDI_N;
      }
    } else if (t === BIDI_ET) {
      const prevType = i > 0 ? types[i - 1] : BIDI_N;
      const nextType = i + 1 < len ? types[i + 1] : BIDI_N;
      if (prevType === BIDI_EN || nextType === BIDI_EN) {
        types[i] = BIDI_EN;
      } else {
        types[i] = BIDI_N;
      }
    }
    if (types[i] === BIDI_AL) {
      types[i] = BIDI_R;
    } else if (types[i] === BIDI_EN && lastStrong === BIDI_L) {
      types[i] = BIDI_L;
    }
  }

  // N1/N2 neutral resolution: neutrals between same-direction strong/number runs take that direction;
  // otherwise they take the paragraph base direction.
  const baseDir = baseRtl ? BIDI_R : BIDI_L;
  let idx = 0;
  while (idx < len) {
    if (types[idx] !== BIDI_N) {
      idx++;
      continue;
    }
    const runStart = idx;
    while (idx < len && types[idx] === BIDI_N) {
      idx++;
    }
    const runEnd = idx;
    const prevType = runStart > 0 ? types[runStart - 1] : baseDir;
    const nextType = runEnd < len ? types[runEnd] : baseDir;
    const prevDir = prevType === BIDI_L ? BIDI_L : BIDI_R;
    const nextDir = nextType === BIDI_L ? BIDI_L : BIDI_R;
    const resolved = prevDir === nextDir ? prevDir : baseDir;
    for (let k = runStart; k < runEnd; k++) {
      types[k] = resolved;
    }
  }

  // I1/I2 embedding level resolution
  const levels: number[] = [];
  for (let i = 0; i < len; i++) {
    const t = types[i];
    if (baseLevel === 0) {
      if (t === BIDI_R) {
        levels.push(1);
      } else if (t === BIDI_EN || t === BIDI_AN) {
        levels.push(2);
      } else {
        levels.push(0);
      }
    } else {
      if (t === BIDI_L || t === BIDI_EN || t === BIDI_AN) {
        levels.push(2);
      } else {
        levels.push(1);
      }
    }
  }

  // Group into contiguous same-level runs
  const runTexts: string[] = [];
  const runLevels: number[] = [];
  let rStart = 0;
  for (let i = 1; i <= len; i++) {
    if (i === len || levels[i] !== levels[rStart]) {
      const seg = line.substring(rStart, i);
      const lvl = levels[rStart];
      runTexts.push(lvl % 2 === 1 ? reverseRtlSegment(seg) : seg);
      runLevels.push(lvl);
      rStart = i;
    }
  }

  // L2 visual run reordering: reverse contiguous subsequences of runs at level >= 2, then >= 1
  for (let targetLevel = 2; targetLevel >= 1; targetLevel--) {
    let i = 0;
    while (i < runLevels.length) {
      if (runLevels[i] < targetLevel) {
        i++;
        continue;
      }
      const start = i;
      while (i < runLevels.length && runLevels[i] >= targetLevel) {
        i++;
      }
      let left = start;
      let right = i - 1;
      while (left < right) {
        const tmpText = runTexts[left];
        runTexts[left] = runTexts[right];
        runTexts[right] = tmpText;
        const tmpLvl = runLevels[left];
        runLevels[left] = runLevels[right];
        runLevels[right] = tmpLvl;
        left++;
        right--;
      }
    }
  }

  return runTexts.join('');
}

/**
 * Transforms logical UTF-8 text into Roku SceneGraph visual text:
 * strips invisible BiDi control chars, shapes Arabic cursive glyphs into
 * Presentation Forms-B (+ Lam-Alef ligatures), and reorders each line visually
 * according to UAX #9 using `readingDirection` as paragraph base direction.
 *
 * Pure Latin/ASCII strings without BiDi controls return unchanged in O(n) with
 * zero allocations.
 */
export function shapeRokuRtlText(text: string, readingDirection?: ReadingDirection): string {
  if (!needsRokuRtlTransform(text)) {
    return text;
  }
  const cleaned = stripBidiControlChars(text);
  if (!cleaned) {
    return '';
  }
  const lines = cleaned.split('\n');
  if (lines.length === 1) {
    const shaped = shapeArabicCursive(lines[0]);
    return reorderLineVisualBidi(shaped, readingDirection);
  }
  const outLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const shaped = shapeArabicCursive(lines[i]);
    outLines.push(reorderLineVisualBidi(shaped, readingDirection));
  }
  return outLines.join('\n');
}

/**
 * Wraps logical text into `\n`-delimited lines using `measureLineWidth` BEFORE
 * applying per-line visual RTL reversal so multi-line Roku labels keep line 1
 * at the top and line N at the bottom instead of reversing line order.
 */
export function shapeRokuWrappedRtlText(
  text: string,
  maxWidth: number,
  measureLineWidth: (visualLine: string) => number,
  readingDirection?: ReadingDirection,
): string {
  if (!needsRokuRtlTransform(text)) {
    return text;
  }
  const cleaned = stripBidiControlChars(text);
  if (!cleaned) {
    return '';
  }
  if (maxWidth <= 0) {
    return shapeRokuRtlText(cleaned, readingDirection);
  }

  const paragraphs = cleaned.split('\n');
  const visualLines: string[] = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    const singleVisual = reorderLineVisualBidi(shapeArabicCursive(para), readingDirection);
    if (!para || measureLineWidth(singleVisual) <= maxWidth) {
      visualLines.push(singleVisual);
      continue;
    }

    const words = para.split(' ');
    let currentLogical = '';
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      const candidate = currentLogical === '' ? word : `${currentLogical} ${word}`;
      const candidateVisual = reorderLineVisualBidi(shapeArabicCursive(candidate), readingDirection);
      if (currentLogical !== '' && measureLineWidth(candidateVisual) > maxWidth) {
        visualLines.push(reorderLineVisualBidi(shapeArabicCursive(currentLogical), readingDirection));
        currentLogical = word;
      } else {
        currentLogical = candidate;
      }
    }
    if (currentLogical !== '') {
      visualLines.push(reorderLineVisualBidi(shapeArabicCursive(currentLogical), readingDirection));
    }
  }
  return visualLines.join('\n');
}

function unescapeMarkupEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeMarkupEntities(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface MarkupSegment {
  openTag: string;
  closeTag: string;
  text: string;
}

function detectSegmentDirection(text: string): number {
  let hasLtr = false;
  for (let i = 0; i < text.length; i++) {
    const cls = classifyBidiCode(text.charCodeAt(i));
    if (cls === BIDI_R || cls === BIDI_AL) {
      return BIDI_R;
    }
    if (cls === BIDI_L || cls === BIDI_EN || cls === BIDI_AN) {
      hasLtr = true;
    }
  }
  return hasLtr ? BIDI_L : BIDI_N;
}

function detectSegmentsBaseRtl(segments: MarkupSegment[], readingDirection?: ReadingDirection): boolean {
  if (readingDirection === ReadingDirection.RightToLeft) {
    return true;
  }
  if (readingDirection === ReadingDirection.LeftToRight) {
    return false;
  }
  for (let s = 0; s < segments.length; s++) {
    const text = segments[s].text;
    for (let i = 0; i < text.length; i++) {
      const cls = classifyBidiCode(text.charCodeAt(i));
      if (cls === BIDI_R || cls === BIDI_AL) {
        return true;
      }
      if (cls === BIDI_L) {
        return false;
      }
    }
  }
  return false;
}

function findMarkupToken(markup: string, token: string, start: number): number {
  const offset = markup.substring(start).indexOf(token);
  return offset < 0 ? -1 : start + offset;
}

function parseMarkupSegments(markup: string): MarkupSegment[] {
  // Parse simple Roku MultiStyleLabel markup `<style>text</style>` and plain spans.
  const segments: MarkupSegment[] = [];
  const len = markup.length;
  let i = 0;
  while (i < len) {
    const lt = findMarkupToken(markup, '<', i);
    if (lt < 0) {
      segments.push({ openTag: '', closeTag: '', text: unescapeMarkupEntities(markup.substring(i)) });
      break;
    }
    if (lt > i) {
      segments.push({ openTag: '', closeTag: '', text: unescapeMarkupEntities(markup.substring(i, lt)) });
    }
    const gt = findMarkupToken(markup, '>', lt + 1);
    if (gt < 0) {
      segments.push({ openTag: '', closeTag: '', text: unescapeMarkupEntities(markup.substring(lt)) });
      break;
    }
    const openTag = markup.substring(lt, gt + 1);
    const tagName = markup.substring(lt + 1, gt);
    const closeTag = `</${tagName}>`;
    const closeIdx = findMarkupToken(markup, closeTag, gt + 1);
    if (tagName.length > 0 && tagName.charAt(0) !== '/' && closeIdx >= 0) {
      segments.push({
        openTag,
        closeTag,
        text: unescapeMarkupEntities(markup.substring(gt + 1, closeIdx)),
      });
      i = closeIdx + closeTag.length;
    } else {
      segments.push({ openTag: '', closeTag: '', text: unescapeMarkupEntities(openTag) });
      i = gt + 1;
    }
  }

  return segments;
}

function shapeMultiStyleLine(segments: MarkupSegment[], readingDirection?: ReadingDirection): string {
  const baseRtl = detectSegmentsBaseRtl(segments, readingDirection);
  const baseDir = baseRtl ? BIDI_R : BIDI_L;
  const segDirs: number[] = [];
  const shapedSegments: string[] = [];
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    const shaped = shapeRokuRtlText(seg.text, readingDirection);
    shapedSegments.push(`${seg.openTag}${escapeMarkupEntities(shaped)}${seg.closeTag}`);
    segDirs.push(detectSegmentDirection(seg.text));
  }

  // Resolve neutral segments (e.g., spaces between two LTR tags) so consecutive LTR spans stay LTR
  for (let s = 0; s < segDirs.length; s++) {
    if (segDirs[s] !== BIDI_N) continue;
    const prevDir = s > 0 ? segDirs[s - 1] : baseDir;
    let nextDir = baseDir;
    for (let k = s + 1; k < segDirs.length; k++) {
      if (segDirs[k] !== BIDI_N) {
        nextDir = segDirs[k];
        break;
      }
    }
    segDirs[s] = prevDir === nextDir ? prevDir : baseDir;
  }

  if (baseRtl && shapedSegments.length > 1) {
    // Reorder at paragraph level (level 1), preserving internal LTR order for consecutive LTR spans (level 2)
    const levels: number[] = [];
    for (let s = 0; s < segDirs.length; s++) {
      levels.push(segDirs[s] === BIDI_L ? 2 : 1);
    }
    // Reverse contiguous level >= 2 runs first? No: in logical order, level 2 runs are already LTR;
    // reversing level >= 1 reverses the whole array AND reverses level 2 runs, so reversing level >= 2
    // afterwards restores LTR spans to left-to-right order!
    shapedSegments.reverse();
    levels.reverse();
    let idx = 0;
    while (idx < levels.length) {
      if (levels[idx] < 2) {
        idx++;
        continue;
      }
      const start = idx;
      while (idx < levels.length && levels[idx] >= 2) {
        idx++;
      }
      let left = start;
      let right = idx - 1;
      while (left < right) {
        const tmp = shapedSegments[left];
        shapedSegments[left] = shapedSegments[right];
        shapedSegments[right] = tmp;
        left++;
        right--;
      }
    }
  }
  return shapedSegments.join('');
}

/**
 * Shapes Roku `MultiStyleLabel` markup without corrupting `<style>...</style>` tags
 * or XML entities (`&lt;`, `&gt;`, `&amp;`).
 */
export function shapeRokuMultiStyleText(markup: string, readingDirection?: ReadingDirection): string {
  if (!needsRokuRtlTransform(markup)) {
    return markup;
  }
  const segments = parseMarkupSegments(markup);
  const lines: string[] = [];
  let line: MarkupSegment[] = [];
  for (const segment of segments) {
    const parts = segment.text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) {
        lines.push(shapeMultiStyleLine(line, readingDirection));
        line = [];
      }
      if (parts[i] || parts.length === 1) {
        line.push({ openTag: segment.openTag, closeTag: segment.closeTag, text: parts[i] });
      }
    }
  }
  lines.push(shapeMultiStyleLine(line, readingDirection));
  return lines.join('\n');
}
