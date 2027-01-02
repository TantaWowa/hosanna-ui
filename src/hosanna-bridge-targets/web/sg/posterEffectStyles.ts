import { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNEffect, SGGradientStyle } from '../../common/sg-api';

/** SceneGraph numeric colors pack RGBA, including the low-byte alpha. */
export function effectColor(color: IColor): string {
  if (typeof color === 'number') {
    return `#${(color >>> 0).toString(16).padStart(8, '0')}`;
  }
  return color.replace(/^0x/i, '#');
}

export function effectRadii(effect: ISGNEffect, dpiX: number, outset = 0, dpiY = dpiX): string {
  const values = effect.borderRadius ?? [];
  // Roku 3820EU2 OS 16.0.4/852 renders TL, TR, BR, BL, despite the docs' top-right order.
  const radii = values.length >= 4
    ? [values[0], values[1], values[2], values[3]]
    : [values[0] ?? 0, values[0] ?? 0, values[0] ?? 0, values[0] ?? 0];
  // An unset radius keeps both layers square even with a padded border.
  if (!values.length) outset = 0;
  const horizontal = radii.map(radius => `${Math.max(0, radius + outset) * dpiX}px`).join(' ');
  if (dpiX === dpiY) return horizontal;
  const vertical = radii.map(radius => `${Math.max(0, radius + outset) * dpiY}px`).join(' ');
  return `${horizontal} / ${vertical}`;
}

export function effectGradient(effect: ISGNEffect, width: number, height: number, dpi: number, scaleX = 1, scaleY = 1): string {
  const colors = (effect.gradientColors ?? []).slice(0, 8);
  if (colors.length < 2) return 'none';
  const stops = effect.gradientStops ?? [];
  const useStops = stops.length >= colors.length;
  const entries = colors.map((color, index) => {
    const stop = useStops ? stops[index] : index / (colors.length - 1);
    return `${effectColor(color)} ${stop * 100}%`;
  }).join(', ');
  if (effect.gradientStyle === SGGradientStyle.Linear) {
    let angle = effect.gradientAngle ?? 0;
    if (scaleX !== scaleY && scaleX > 0 && scaleY > 0) {
      const radians = angle * Math.PI / 180;
      // Preserve the transformed gradient on nine-patches whose box is already scaled.
      angle = Math.atan2(Math.sin(radians) / scaleX, Math.cos(radians) / scaleY) * 180 / Math.PI;
    }
    return `linear-gradient(${angle}deg, ${entries})`;
  }
  if (effect.gradientStyle === SGGradientStyle.Radial) {
    const centre = effect.gradientCentre ?? [0.5, 0.5];
    const radius = effect.gradientRadius ?? [0.5, 0.5];
    return `radial-gradient(ellipse ${Math.max(0, radius[0]) * width * dpi}px ${Math.max(0, radius[1]) * height * dpi}px at ${centre[0] * 100}% ${centre[1] * 100}%, ${entries})`;
  }
  return 'none';
}
