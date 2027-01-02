import { WebSGMultiStyleLabel, parseMultiStyleFragments } from '../sg/WebSGMultiStyleLabel';
import { faceForUri, hdScene, metrics, type FontMetrics } from '../sg/fontMetrics';
import { paintBox, paintLine } from '../sg/WebSGMeasuredLabel';
import { cut, wrapParagraph } from '../sg/textLayout';

interface Run {
  text: string;
  font: FontMetrics;
  color: string;
}

function newLine() {
  return { runs: [] as Run[], height: 0, width: 0, clipped: false };
}

// A hard break always starts a new row, even without wrap. Each row
// measures its tallest span. A final newline has a gap but no glyphs.
export class PreviewMultiStyleLabel extends WebSGMultiStyleLabel {
  fontUris = new Map<string, string>();

  override render() {
    const styles = Object.values(this.drawingStyles);
    // The bridge already renders packaged families and the legacy
    // size-and-colour drawing syntax. Keep those rich text flows intact.
    if (styles.some(s => s.fontUri) || (!this.fontUris.size && styles.some(s => s.fontSize && s.color))) {
      super.render();
      return;
    }
    if (!this.div) this.mount();
    this.setPosition();
    this.setScaleRotateCenter();
    this.setRotationAndScale();
    const gap = hdScene() ? 8 : 12;
    const small = metrics({ size: hdScene() ? 22 : 33 });
    const rows: ReturnType<typeof newLine>[] = [];
    let row = newLine();
    let ellipsized = false;
    let used = 0;
    const push = () => {
      used += row.height + gap;
      rows.push(row);
      row = newLine();
    };
    const add = (run: Run, truncate: boolean) => {
      const remaining = this.width - row.width;
      if (truncate || (this.width > 0 && run.font.width(run.text.trimEnd()) > remaining)) {
        run.text = cut(run.text, this, run.font, Math.max(0, remaining));
        ellipsized = true;
        row.clipped = true;
      }
      row.runs.push(run);
      row.width += run.font.width(run.text);
      row.height = Math.max(row.height, run.font.height);
    };

    for (const piece of parseMultiStyleFragments(this.text, Object.fromEntries(this.fontUris))) {
      const uri = this.fontUris.get(piece.style);
      const style = this.drawingStyles[piece.style];
      const color = style?.color || this.color;
      let font = small;
      if (uri !== undefined) {
        const face = faceForUri(uri, style.fontSize || 1, () => undefined, true);
        if (face) font = metrics(face);
        else if (!/^font:/i.test(uri) || /^(?:bold|small)?systemfontfile$/i.test(uri.slice(5))) continue;
      }
      const paragraphs = piece.text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\r/g, ' ')
        .split('\n');
      for (const [index, paragraph] of paragraphs.entries()) {
        if (index > 0) push();
        const hardBreak = index + 1 < paragraphs.length;
        if (row.clipped || (!paragraph && !hardBreak)) continue;
        if (this.wrap && this.width > 0 && row.width && row.width + font.width(paragraph) > this.width) push();
        const fit =
          this.wrap && this.height && !this.displayPartialLines
            ? Math.max(1, Math.floor((this.height - used + gap) / (font.height + gap)))
            : Number.MAX_SAFE_INTEGER;
        const lines = this.wrap
          ? wrapParagraph(paragraph, this.width, font, this.wordBreakChars, hardBreak, fit)
          : [paragraph];
        for (const [i, text] of lines.entries()) {
          if (i) push();
          const clipped = i + 1 >= fit && lines.slice(i + 1).some(next => next.trim());
          add({ text, color, font }, clipped);
          if (clipped) break;
        }
      }
    }
    if (rows.length || row.runs.length) push();

    const visible = rows.slice(0, this.numLines || this.maxLines || rows.length);
    const reserved = visible.length ? Math.max(0, this.numLines - visible.length) : 0;
    const last = visible[visible.length - 1];
    const stack = visible.reduce((total, r) => total + r.height + gap, 0) - (visible.length ? gap : 0);
    const height = this.height || stack + reserved * ((last?.height ?? 0) + gap);
    const width = this.width || visible.reduce((w, r) => Math.max(w, r.width), 0);
    paintBox(this, width, height, small);
    this.div!.style.rowGap = gap + 'px';
    this.isTextEllipsized = ellipsized;
    const children: HTMLDivElement[] = [];
    let top = this.vertAlign === 'center' ? (height - stack) / 2 : this.vertAlign === 'bottom' ? height - stack : 0;
    for (const line of visible) {
      const el = document.createElement('div');
      el.style.cssText = 'display:flex;flex:none;align-items:baseline';
      el.style.height = line.height + 'px';
      if (this.displayPartialLines ? !this.width || !this.height : this.height && top + line.height > height) {
        el.style.visibility = 'hidden';
      }
      for (const run of line.runs) {
        const part = paintLine(run.text, run.font);
        part.style.font = run.font.css;
        part.style.lineHeight = run.font.height + 'px';
        part.style.color = run.color;
        el.appendChild(part);
      }
      children.push(el);
      top += line.height + gap;
    }
    this.div!.replaceChildren(...children);
  }
}
