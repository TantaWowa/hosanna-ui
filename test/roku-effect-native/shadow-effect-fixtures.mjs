// Native Effect fixture data only: no rasterization, image imports or compiler.
export function createEffectPresets(source) {
  return source.presets.map(preset => ({
    ...preset,
    outerShadows: shadowEffects(preset, 1),
    diagnosticOuterShadows: shadowEffects(preset, 4),
    bevel: bevel(preset),
  }));
}

export function createNativeEffectFixture(source) {
  return {

    presets: createEffectPresets(source).map(({ icon, surface, ...preset }) => ({
      ...preset,
      surface: { ...surface, mask: undefined },
      nativeArrow: icon !== undefined,
    })),
  };
}

function shadowEffects(preset, multiplier) {
  return preset.shadows.filter(shadow => !shadow.inset).map(original => {
    const shadow = { ...original, color: gain(original.color, multiplier) };
    return {
      ...shadow,
      linearEffect: {
        borderRadius: [preset.surface.cornerRadius],
        gradientStyle: 'linear',
        gradientAngle: 180,
        gradientColors: [shadow.color, shadow.color, fade(shadow.color, 0)],
        // Fade below the surface rather than almost entirely underneath it.
        gradientStops: [0, Math.min(0.999, Math.max(0, (preset.surface.height - shadow.y) / (preset.surface.height + shadow.blur))), 1],
      },
      radialEffect: {
        borderRadius: [preset.surface.cornerRadius + shadow.blur],
        gradientStyle: 'radial',
        gradientCentre: [0.5, 0.5],
        gradientRadius: [0.5, 0.5],
        gradientColors: [shadow.color, fade(shadow.color, 0.6), fade(shadow.color, 0)],
        gradientStops: [0, 0.55, 1],
      },
    };
  });
}

export function gain(color, multiplier) {
  return color.slice(0, 7) + Math.min(255, Math.round(parseInt(color.slice(7, 9), 16) * multiplier)).toString(16).padStart(2, '0').toUpperCase();
}

function fade(color, fraction) {
  return color.slice(0, 7) + Math.round(parseInt(color.slice(7, 9), 16) * fraction).toString(16).padStart(2, '0').toUpperCase();
}

function bevel(preset) {
  const inner = preset.shadows.filter(shadow => shadow.inset && shadow.blur === 0);
  const top = inner.find(shadow => shadow.y > 0);
  const side = inner.find(shadow => shadow.x > 0);
  const glow = preset.shadows.find(shadow => shadow.inset && shadow.blur > 0);
  const rings = [];
  for (const [shadow, angle, width] of [[side, 90, Math.abs(side?.x ?? 0)], [top, 180, Math.abs(top?.y ?? 0)]]) {
    if (!shadow || width === 0) continue;
    rings.push({
      width,
      effect: {
        borderRadius: [Math.max(0, preset.surface.cornerRadius - width)],
        borderWidth: width,
        borderPadding: 0,
        gradientStyle: 'linear',
        gradientAngle: angle,
        gradientColors: [shadow.color, fade(shadow.color, 0), fade(shadow.color, 0), shadow.color],
        gradientStops: [0, 0.25, 0.75, 1],
        gradientFillContent: false,
        gradientFillBorder: true,
      },
    });
  }
  return {
    // Two native gradient borders retain separate side and top/bottom widths.
    // Their curved falloff remains an approximation of Figma inset shadows.
    rings,
    glowEffect: glow ? {
      borderRadius: [preset.surface.cornerRadius],
      gradientStyle: 'linear',
      gradientAngle: 180,
      gradientColors: [glow.color, fade(glow.color, 0)],
      gradientStops: [0, Math.min(1, (Math.abs(glow.y) + glow.blur) / preset.surface.height)],
    } : undefined,
  };
}
