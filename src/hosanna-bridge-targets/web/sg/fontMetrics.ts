import { getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';
import { SystemDefaultBoldFontUri, SystemDefaultRegularFontUri } from '../lib/WebFontService';
import { WebSGFont } from './WebSGFont';
import { systemWidth } from './systemAdvances';

export const hdScene = () => getWebDesignHeightFromGlobalAa() === 720;
export const defaultSize = () => (hdScene() ? 22 : 34);
const systemSizes = new Map([
  ['Badge', 21],
  ['Tiny', 24],
  ['Smallest', 27],
  ['Smaller', 30],
  ['Small', 33],
  ['Medium', 36],
  ['Large', 45],
  ['ExtraLarge', 54],
  ['Largest', 90],
]);
const presets = new Map<string, { name: string; size: number; bold: boolean }>();
for (const [name, size] of systemSizes) {
  for (const bold of [false, true]) {
    if (bold && (name === 'Largest' || name === 'Badge')) continue;
    const key = name + (bold ? 'Bold' : '') + 'SystemFont';
    presets.set(key.toLowerCase(), { name: key, size, bold: bold || name === 'Badge' });
  }
}

export function namedFont(uri: string, exact = false) {
  if (exact ? !/^font:/i.test(uri) : !uri.startsWith('font:')) return;
  const name = uri.slice(5);
  const face = presets.get(name.toLowerCase());
  if (face && (!exact || face.name === name))
    return { size: hdScene() ? (face.size * 2) / 3 : face.size, bold: face.bold };
}

export type PackageFont = (uri: string) => string | undefined;
type Face = { size: number; bold?: boolean; family?: string };

// Font.uri accepts a case-insensitive name with a literal prefix. The
// SimpleLabel and MultiStyleLabel fontUri fields reverse those two rules.
export function faceForUri(uri: string, size: number, lookup: PackageFont, exact: boolean): Face | undefined {
  if (!uri) return { size };
  if (/^font:/i.test(uri)) {
    if (!exact && !uri.startsWith('font:')) return;
    const name = uri.slice(5);
    if (exact ? name === 'SystemFontFile' : name.toLowerCase() === 'systemfontfile') return { size };
    if (exact ? name === 'BoldSystemFontFile' : name.toLowerCase() === 'boldsystemfontfile')
      return { size, bold: true };
    return namedFont(uri, exact);
  }
  const family = lookup(uri);
  if (family) return { size, family };
}

// Keep application URLs out of CSS and the browser font loader. The preview
// resolves TTF/OTF bytes once, before launching the channel.
export class WebSGPackageFont extends WebSGFont {
  source = '';
  lookup: PackageFont = () => undefined;

  setSource(uri: string) {
    this.source = uri;
    this.uri = faceForUri(uri, this.size, this.lookup, false)?.bold
      ? SystemDefaultBoldFontUri
      : SystemDefaultRegularFontUri;
  }
}

export function labelFace(font: WebSGFont): Face | undefined {
  if (font instanceof WebSGPackageFont && font.source) return faceForUri(font.source, font.size, font.lookup, false);
  if (!font.uri || (font.size === 1 && font instanceof WebSGPackageFont)) return;
  return { size: font.size, bold: font.uri === SystemDefaultBoldFontUri };
}

let canvas: CanvasRenderingContext2D | undefined;
export function metrics(face: Face, fractional = false, listItem = false) {
  const { size, family, bold: heavy = false } = face;
  const scale = hdScene() ? 1.5 : 1;
  // Roku truncates the em size before computing individual advances.
  // For example a 29-unit font in an HD scene uses 43 display pixels.
  const advancePixels = Math.floor(size * scale);
  const pixels = Math.round(size * scale);
  // Native list rows use a lighter regular face than standalone Labels.
  const regular = listItem ? (hdScene() ? 200 : 225) : 250;
  const css = family ? size + 'px ' + family : (heavy ? 475 : regular) + ' ' + size + 'px system-ui';
  canvas ??= document.createElement('canvas').getContext('2d')!;
  const context = canvas;
  context.font = css;
  const sample = context.measureText('M');
  const design = (value: number) => (fractional ? value / scale : Math.ceil(value / scale));
  // Roku rounds the ascender and descender separately, in display pixels.
  let height = design(pixels + (pixels % 5 === 0 ? 1 : 2));
  if (family) {
    context.font = '1000px ' + family;
    const em = context.measureText('M');
    height = design(
      Math.ceil((em.fontBoundingBoxAscent * pixels) / 1000) + Math.ceil((em.fontBoundingBoxDescent * pixels) / 1000) + 1
    );
  }
  const offset = family
    ? 0
    : Math.round(size * 0.8) - Math.round((height + sample.fontBoundingBoxAscent - sample.fontBoundingBoxDescent) / 2);
  const measure = (text: string) => {
    if (context.font !== css) context.font = css;
    return context.measureText(text).width;
  };
  const fallback = (glyph: string) => (glyph === '\t' ? Math.round(pixels * 0.6) : measure(glyph) * scale);
  const advances = new Map<string, number>();
  function packageWidth(text: string) {
    let total = 0;
    let next = '';
    // Preserve the font's own kerning while rounding each advance down.
    for (const glyph of Array.from(text.normalize('NFC')).reverse()) {
      const pair = glyph + next;
      let width = advances.get(pair);
      if (width === undefined) {
        width = Math.floor((measure(pair) - measure(next)) * scale);
        advances.set(pair, width);
      }
      total += width;
      next = glyph;
    }
    return total;
  }
  function width(text: string) {
    if (!text || size <= 1) return 0;
    return design(family ? packageWidth(text) : systemWidth(text, heavy, advancePixels, fallback));
  }
  function listRun(text: string) {
    // Only assign origins where a glyph maps to one measured character.
    // Keep browser shaping for ligatures, grapheme clusters and other faces.
    if (!listItem || family || size <= 1 || /[^\x20-\x7e]|f[fil]/.test(text)) return;
    const origins: number[] = [];
    const total = systemWidth(text, heavy, advancePixels, fallback, x => origins.push(x / scale));
    return { origins, width: design(total) };
  }
  return { css, height, offset, width, measure, size, listRun };
}

export type FontMetrics = ReturnType<typeof metrics>;
