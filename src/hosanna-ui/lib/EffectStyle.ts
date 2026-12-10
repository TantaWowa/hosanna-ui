import { ISGNEffect, ISGNNode, ISGNPoster, SGGradientStyle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IAppConfig } from '../views/lib/AppConfig';
import { normalizeCornerRadius, scaleCornerRadii } from './shapes/ShapePatchResolver';
import { ShapeSpec } from './shapes/ShapeTypes';

export type EffectStyle = Partial<Pick<ISGNEffect,
  'borderRadius' | 'borderWidth' | 'borderPadding' | 'borderColor' |
  'gradientColors' | 'gradientStops' | 'gradientAngle' | 'gradientCentre' |
  'gradientRadius' | 'gradientStyle' | 'gradientFillContent' | 'gradientFillBorder'>> & {
  shapeStyleKey?: string;
};

export function applyEffectStyle(node: ISGNNode, appConfig: IAppConfig | undefined, styleKey: string | undefined): void {
  if (!node.hasField?.('effect')) return;
  const target = node as ISGNPoster;
  const style = styleKey ? appConfig?.get<EffectStyle>(`theme.effects.${styleKey}`) : undefined;
  if (!style) {
    if (target.effect) target.effect = undefined;
    return;
  }
  if (node.hasField('shaderCompatible')) {
    if (target.shaderCompatible !== true) {
      const uri = target.uri;
      target.uri = '';
      target.shaderCompatible = true;
      if (uri) target.uri = uri;
    }
  }
  const effect = target.effect ?? CreateObject<ISGNEffect>('roSGNode', 'Effect');
  if (!effect || !effect.supported) {
    target.effect = undefined;
    return;
  }
  const width = target.width ?? 0;
  const height = target.height ?? 0;
  const shape = style.shapeStyleKey ? appConfig?.get<ShapeSpec>(`theme.shapes.${style.shapeStyleKey}`) : undefined;
  effect.setFields({
    borderRadius: shape
      ? scaleCornerRadii(normalizeCornerRadius(shape.cornerRadius, width, height), width, height)
      : style.borderRadius ?? [],
    borderWidth: style.borderWidth ?? 0,
    borderPadding: style.borderPadding ?? 0,
    borderColor: style.borderColor ?? '#FFFFFFFF',
    gradientColors: style.gradientColors ?? [],
    gradientStops: style.gradientStops ?? [],
    gradientAngle: style.gradientAngle ?? 0,
    gradientCentre: style.gradientCentre ?? [0.5, 0.5],
    gradientRadius: style.gradientRadius ?? [0.5, 0.5],
    gradientStyle: style.gradientStyle ?? SGGradientStyle.None,
    gradientFillContent: style.gradientFillContent ?? true,
    gradientFillBorder: style.gradientFillBorder ?? false,
  });
  if (target.effect !== effect) target.effect = effect;
}
