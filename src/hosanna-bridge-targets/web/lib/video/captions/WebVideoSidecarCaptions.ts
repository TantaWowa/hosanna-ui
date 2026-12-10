import type { IVideoSubtitleTrackInfo } from '../../../../common/sg-api';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { parseWebVtt, WebVttTimeline } from './WebVtt';

export class WebVideoSidecarCaptions {
  private readonly overlay: HTMLDivElement;
  private readonly cueBox: HTMLDivElement;
  private readonly textNode: HTMLSpanElement;
  private timeline = new WebVttTimeline([]);
  private selectedUri = '';
  private generation = 0;
  private lastText = '';
  private lastStyleKey = '';
  private lastStyle?: Record<string, unknown>;
  private readonly lastActiveCues: Array<{ text: string }> = [];
  private readonly visibilityHandler: () => void;

  constructor(container: HTMLElement, private readonly onTextChanged?: (text: string) => void) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'hosanna-video-sidecar-captions';
    this.overlay.setAttribute('aria-hidden', 'true');
    Object.assign(this.overlay.style, {
      position: 'absolute', left: '5%', right: '5%', bottom: '7%', zIndex: '3',
      display: 'none', pointerEvents: 'none', textAlign: 'center',
    });
    this.cueBox = document.createElement('div');
    this.cueBox.className = 'hosanna-video-sidecar-caption-cue';
    Object.assign(this.cueBox.style, {
      display: 'inline-block', color: '#ffffff', fontFamily: 'sans-serif',
      fontSize: '36px', lineHeight: '1.25', whiteSpace: 'pre-line',
      textShadow: '0 2px 4px #000000', backgroundColor: 'rgba(0, 0, 0, 0.65)',
      padding: '0.2em 0.4em', borderRadius: '0.1em',
    });
    this.textNode = document.createElement('span');
    this.textNode.className = 'hosanna-video-sidecar-caption-text';
    this.cueBox.appendChild(this.textNode);
    this.overlay.appendChild(this.cueBox);
    container.appendChild(this.overlay);
    this.visibilityHandler = () => {
      if (document.hidden) this.clear();
    };
    document.addEventListener?.('visibilitychange', this.visibilityHandler);
  }

  selectTrack(track: IVideoSubtitleTrackInfo | undefined): void {
    const uri = track?.TrackName ?? '';
    if (uri === this.selectedUri) return;
    this.selectedUri = uri;
    this.timeline = new WebVttTimeline([]);
    this.setText('');
    const generation = ++this.generation;
    if (!uri) return;
    if (!/\.(?:vtt|webvtt)(?:$|[?#])/i.test(uri)) {
      console.warn(`[WebVideoSidecarCaptions] Unsupported sidecar caption format: ${uri}`);
      return;
    }
    void this.loadText(uri).then((source) => {
      if (generation !== this.generation || uri !== this.selectedUri) return;
      this.timeline = new WebVttTimeline(parseWebVtt(source));
    }).catch((error) => {
      if (generation !== this.generation) return;
      console.warn(`[WebVideoSidecarCaptions] Unable to load ${uri}`, error);
    });
  }

  update(position: number, visible: boolean, captionStyle: Record<string, unknown> | undefined): void {
    this.applyStyle(captionStyle);
    const cues = visible ? this.timeline.getActiveCues(position) : [];
    let cuesChanged = cues.length !== this.lastActiveCues.length;
    if (!cuesChanged) {
      for (let index = 0; index < cues.length; index++) {
        if (cues[index] !== this.lastActiveCues[index]) {
          cuesChanged = true;
          break;
        }
      }
    }
    if (cuesChanged) {
      this.lastActiveCues.length = cues.length;
      let text = '';
      for (let index = 0; index < cues.length; index++) {
        const cue = cues[index];
        this.lastActiveCues[index] = cue;
        if (index > 0) text += '\n';
        text += cue.text;
      }
      this.setText(text);
    }
    this.overlay.style.display = visible && this.lastText ? 'block' : 'none';
  }

  clear(): void {
    this.generation++;
    this.selectedUri = '';
    this.timeline = new WebVttTimeline([]);
    this.lastActiveCues.length = 0;
    this.setText('');
    this.overlay.style.display = 'none';
  }

  destroy(): void {
    this.clear();
    document.removeEventListener?.('visibilitychange', this.visibilityHandler);
    this.overlay.remove();
  }

  get currentTrack(): string { return this.selectedUri; }
  get currentText(): string { return this.lastText; }

  private async loadText(uri: string): Promise<string> {
    if (/^(pkg|tmp|cachefs|common):\//.test(uri) && typeof globalThis.ReadAsciiFile === 'function') {
      return globalThis.ReadAsciiFile(uri);
    }
    const response = await fetch(normalizePkgUri(uri));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  private setText(text: string): void {
    if (text === this.lastText) return;
    this.lastText = text;
    this.textNode.textContent = text;
    this.onTextChanged?.(text);
  }

  private applyStyle(style: Record<string, unknown> | undefined): void {
    if (!style) return;
    if (style === this.lastStyle) return;
    this.lastStyle = style;
    const styleKey = JSON.stringify(style);
    if (styleKey === this.lastStyleKey) return;
    this.lastStyleKey = styleKey;
    const textColor = style['text/color'] ?? style.TextColor ?? style.textColor;
    const backgroundColor = style['background/color'] ?? style.BackgroundColor ?? style.backgroundColor;
    const windowColor = style['window/color'] ?? style.WindowColor ?? style.windowColor;
    const textOpacity = resolveOpacity(style['text/opacity'] ?? style.TextOpacity ?? style.textOpacity, 1);
    const backgroundOpacity = resolveOpacity(style['background/opacity'] ?? style.BackgroundOpacity ?? style.backgroundOpacity, 0.65);
    const windowOpacity = resolveOpacity(style['window/opacity'] ?? style.WindowOpacity ?? style.windowOpacity, 0);
    const size = resolveFontSize(style['text/size'] ?? style.TextSize ?? style.textSize ?? style.FontSize ?? style.fontSize);
    const font = style['text/font'] ?? style.TextFont ?? style.textFont;
    const effect = style['text/effect'] ?? style.TextEffect ?? style.textEffect;
    const resolvedTextColor = resolveCaptionColor(textColor, '#ffffff');
    const resolvedBackgroundColor = resolveCaptionColor(backgroundColor, '#000000');
    const resolvedWindowColor = resolveCaptionColor(windowColor, '#000000');
    this.textNode.style.color = colorWithOpacity(resolvedTextColor, textOpacity);
    this.cueBox.style.backgroundColor = colorWithOpacity(resolvedBackgroundColor, backgroundOpacity);
    this.overlay.style.backgroundColor = colorWithOpacity(resolvedWindowColor, windowOpacity);
    this.textNode.style.fontFamily = resolveCaptionFont(font);
    this.textNode.style.fontSize = `${size}px`;
    this.textNode.style.textShadow = resolveTextShadow(effect);
  }
}

function resolveCaptionColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value || value.toLowerCase() === 'default') return fallback;
  const named: Record<string, string> = {
    white: '#ffffff', black: '#000000', red: '#ff0000', green: '#00ff00', blue: '#0000ff',
    yellow: '#ffff00', magenta: '#ff00ff', cyan: '#00ffff',
  };
  return named[value.toLowerCase()] ?? value;
}

function resolveOpacity(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return clampOpacity(value > 1 ? value / 100 : value);
  if (typeof value !== 'string') return fallback;
  const normalized = value.toLowerCase().replace(/[ _]/g, '-');
  if (normalized === 'opaque') return 1;
  if (normalized === 'semi-transparent' || normalized === 'translucent') return 0.5;
  if (normalized === 'transparent') return 0;
  if (normalized === 'default') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? clampOpacity(parsed > 1 ? parsed / 100 : parsed) : fallback;
}

function clampOpacity(value: number): number { return Math.min(1, Math.max(0, value)); }

function resolveFontSize(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const sizes: Record<string, number> = { small: 28, standard: 36, large: 44, 'extra-large': 52, default: 36 };
  if (typeof value === 'string') {
    const normalized = value.toLowerCase().replace(/[ _]/g, '-');
    if (sizes[normalized]) return sizes[normalized];
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 36;
}

function resolveCaptionFont(value: unknown): string {
  if (typeof value !== 'string') return 'sans-serif';
  const fonts: Record<string, string> = {
    default: 'sans-serif',
    'monospaced-serif': 'monospace',
    'proportional-serif': 'serif',
    'monospaced-sans-serif': 'monospace',
    'proportional-sans-serif': 'sans-serif',
    casual: 'cursive', cursive: 'cursive', 'small-capitals': 'sans-serif',
  };
  return fonts[value.toLowerCase().replace(/[ _]/g, '-')] ?? value;
}

function resolveTextShadow(value: unknown): string {
  const effect = typeof value === 'string' ? value.toLowerCase().replace(/[ _]/g, '-') : 'default';
  if (effect === 'none') return 'none';
  if (effect === 'raised') return '0 2px 1px #000000';
  if (effect === 'depressed') return '0 -2px 1px #ffffff';
  if (effect === 'uniform') return '-1px -1px #000, 1px -1px #000, -1px 1px #000, 1px 1px #000';
  if (effect === 'left-drop-shadow') return '-2px 2px 2px #000000';
  if (effect === 'right-drop-shadow') return '2px 2px 2px #000000';
  return '0 2px 4px #000000';
}

function colorWithOpacity(color: string, opacity: number): string {
  const shortHex = /^#([\da-f])([\da-f])([\da-f])$/i.exec(color);
  const longHex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (shortHex) {
    return `rgba(${parseInt(shortHex[1] + shortHex[1], 16)}, ${parseInt(shortHex[2] + shortHex[2], 16)}, ${parseInt(shortHex[3] + shortHex[3], 16)}, ${opacity})`;
  }
  if (longHex) {
    return `rgba(${parseInt(longHex[1], 16)}, ${parseInt(longHex[2], 16)}, ${parseInt(longHex[3], 16)}, ${opacity})`;
  }
  return opacity === 1 ? color : color;
}
