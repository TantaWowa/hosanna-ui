import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { ISGNColorFieldInterpolator, ISGNNode } from '../../common/sg-api';
import { effectColor } from './posterEffectStyles';
import { fieldTrack } from './sceneGraphMotion';
import { WebSGNode } from './WebSGNode';

function packed(value: number | string) {
  if (typeof value === 'number') return value >>> 0;
  const text = value.replace(/^(#|0x)/i, '');
  return parseInt(text.length === 6 ? text + 'ff' : text, 16);
}

function colorKey(value: number | string) {
  const rgba = packed(value);
  const r = rgba >>> 24;
  const g = (rgba >>> 16) & 255;
  const b = (rgba >>> 8) & 255;
  const brightness = Math.max(r, g, b);
  const range = brightness - Math.min(r, g, b);
  // Ultra 4850X, OS 16.0.4. Black starts at -1 degree, other grays at 0.
  // The distinction is visible when the other key is red or close to red.
  let hue = brightness ? 0 : -1;
  if (range) {
    const sector = brightness === r ? (g - b) / range : brightness === g ? 2 + (b - r) / range : 4 + (r - g) / range;
    hue = 60 * (sector < 0 ? sector + 6 : sector);
  }
  return { rgba, hue, saturation: brightness ? range / brightness : 0, brightness, alpha: rgba & 255 };
}

type ColorKey = ReturnType<typeof colorKey>;

function blend(a: ColorKey, b: ColorKey, progress: number) {
  if (progress === 0) return a.rgba;
  if (progress === 1) return b.rgba;
  const t = Math.fround(progress);
  // Interpolate hue directly, even across red. Keep alpha independent
  // of brightness and truncate all four channels only when packing.
  const h = (a.hue + (b.hue - a.hue) * t) / 60;
  const s = a.saturation + (b.saturation - a.saturation) * t;
  const v = a.brightness + (b.brightness - a.brightness) * t;
  const alpha = (a.alpha + (b.alpha - a.alpha) * t) | 0;
  // A negative hue with nonzero saturation paints black until hue reaches zero.
  if (h < 0 && s > 0) return alpha;
  const chroma = v * s;
  const low = v - chroma;
  const mid = low + chroma * (1 - Math.abs((h % 2) - 1));
  const r = h < 1 || h >= 5 ? v : h < 2 || h >= 4 ? mid : low;
  const g = h < 1 ? mid : h < 3 ? v : h < 4 ? mid : low;
  const blue = h < 2 ? low : h < 3 ? mid : h < 5 ? v : mid;
  return (r << 24) | (g << 16) | (blue << 8) | alpha;
}

export class WebSGColorFieldInterpolator extends WebSGNode implements ISGNColorFieldInterpolator {
  @sgField key: number[] = [];
  @sgField keyValue: (number | string)[] = [];
  @sgField fieldToInterp = '';
  @sgField fraction = 0;

  private draw?: (fraction: number) => void;

  override get _subType(): string {
    return 'ColorFieldInterpolator';
  }

  // Both hosts convert the packed keys once when binding the target.
  static track(keys: number[], values: (number | string)[]) {
    // Both fields hold Roku floats. Rounding only the local progress
    // loses a channel level at e.g. 0.7 in the interval [0.25, 1].
    const sample = fieldTrack(keys.map(Math.fround), values.map(colorKey), blend);
    return (fraction: number) => effectColor(sample(Math.fround(fraction)));
  }

  override setParent(parent: ISGNNode, index?: number) {
    this.draw = undefined;
    super.setParent(parent, index);
  }

  protected override prepareRenderAfterFieldChange(field?: string) {
    if (field !== 'fraction') {
      this.draw = undefined;
      return;
    }
    if (!this.fieldToInterp) return;
    this.draw ??= this.bind();
    this.draw(this.fraction);
  }

  private bind() {
    const [id, field] = this.fieldToInterp.split('.');
    let root = this.getParent();
    let target = root?.findNode(id);
    while (root && !target) {
      root = root.getParent();
      target = root?.findNode(id);
    }
    if (!target?.hasField(field)) throw Error('Unknown animation target ' + this.fieldToInterp);
    const sample = WebSGColorFieldInterpolator.track(this.key, this.keyValue);
    return (fraction: number) => target.setField(field, sample(fraction));
  }
}
