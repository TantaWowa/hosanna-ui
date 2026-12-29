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

/** Owned by a single fragment child. Never share mutable effects between cells. */
export interface FragmentEffectState {
  effect?: ISGNEffect;
  target?: ISGNPoster;
  appliedKey?: string;
  effectGeneration?: number;
  appliedFields?: string;
}

// Compare native values, including arrays and device-normalized colors. An Effect
// can be edited without replacing the node or changing the configured style.
function effectFields(effect: ISGNEffect): string {
  return JSON.stringify([
    effect.borderRadius, effect.borderWidth, effect.borderPadding, effect.borderColor,
    effect.gradientColors, effect.gradientStops, effect.gradientAngle, effect.gradientCentre,
    effect.gradientRadius, effect.gradientStyle, effect.gradientFillContent, effect.gradientFillBorder,
  ]);
}

export function applyEffectStyle(
  node: ISGNNode,
  appConfig: IAppConfig | undefined,
  styleKey: string | undefined,
  state?: FragmentEffectState,
): void {
  if (!node.hasField?.('effect')) return;
  const target = node as ISGNPoster;
  // A branch update can invalidate one effect without changing the layout revision.
  if (state !== undefined) {
    const previous = state.effect;
    if (previous !== undefined && state.appliedKey === styleKey && state.effectGeneration
      && state.effectGeneration === appConfig?.getResolvedStyleGeneration(`theme.effects.${styleKey}`)
      && state.target?.isSameNode(node) && target.effect?.isSameNode(previous)
      && previous.supported && (!node.hasField('shaderCompatible') || target.shaderCompatible === true)
      && state.appliedFields && state.appliedFields === effectFields(previous)) {
      return;
    }
    state.effect = undefined;
  }
  const style = styleKey ? appConfig?.get<EffectStyle>(`theme.effects.${styleKey}`) : undefined;
  if (!style) {
    if (target.effect) target.effect = undefined;
    return;
  }
  // A synchronous observer can resolve a new generation while fields are written.
  const generation = state !== undefined && !style.shapeStyleKey
    ? appConfig?.getResolvedStyleGeneration(`theme.effects.${styleKey}`)
    : undefined;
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
  const applied = effect.setFields({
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
  // Shape references depend on a second config branch and the live node size.
  if (state !== undefined && applied && generation) {
    state.target = target;
    state.effect = effect;
    state.appliedKey = styleKey;
    state.effectGeneration = generation;
    state.appliedFields = effectFields(effect);
  }
}
