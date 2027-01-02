import { describe, expect, it, vi } from 'vitest';
import { WebSGEffect } from './WebSGEffect';
import { WebSGGroup } from './WebSGGroup';

describe('WebSGEffect', () => {
  it('exposes native Effect defaults and inherited Group fields without a visual backing', () => {
    const effect = new WebSGEffect();

    expect(effect).toBeInstanceOf(WebSGGroup);
    expect(effect.subtype()).toBe('Effect');
    // The renderer reuses Group, but Roku OS 16.0.4 reports Node as the parent.
    expect(effect.parentSubtype('effect')).toBe('Node');
    expect(effect.supported).toBe(true);
    expect(effect.borderRadius).toEqual([]);
    expect(effect.borderWidth).toBe(0);
    expect(effect.borderPadding).toBe(0);
    expect(effect.borderColor).toBe(0xffffffff);
    expect(effect.gradientColors).toEqual([]);
    expect(effect.gradientStops).toEqual([]);
    expect(effect.gradientAngle).toBe(0);
    expect(effect.gradientCentre).toEqual([0.5, 0.5]);
    expect(effect.gradientRadius).toEqual([0.5, 0.5]);
    expect(effect.gradientStyle).toBe('none');
    expect(effect.gradientFillContent).toBe(true);
    expect(effect.gradientFillBorder).toBe(false);
    expect(effect.translation).toEqual([0, 0]);
    expect(effect.opacity).toBe(1);

    effect.mount();
    effect.render();
    expect(effect.div).toBeUndefined();
  });

  it('notifies independent consumers when shared fields change without a mounted node', () => {
    const effect = new WebSGEffect();
    const firstConsumer = vi.fn();
    const secondConsumer = vi.fn();
    const removeFirst = effect.addOnChangeCallback(firstConsumer);
    const removeSecond = effect.addOnChangeCallback(secondConsumer);

    effect.borderRadius = [24];
    expect(firstConsumer).toHaveBeenCalledTimes(1);
    expect(secondConsumer).toHaveBeenCalledTimes(1);

    removeFirst();
    removeFirst();
    effect.gradientAngle = 90;
    expect(firstConsumer).toHaveBeenCalledTimes(1);
    expect(secondConsumer).toHaveBeenCalledTimes(2);

    removeSecond();
    effect.borderWidth = 4;
    expect(secondConsumer).toHaveBeenCalledTimes(2);
  });

  it('preserves SceneGraph field observers and copy-on-read arrays', () => {
    const effect = new WebSGEffect();
    const observer = vi.fn();
    effect.observeField('borderRadius', observer);

    expect(effect.setField('borderRadius', [8, 16, 24, 32])).toBe(true);
    expect(observer).toHaveBeenCalledTimes(1);
    expect(effect.hasField('borderRadius')).toBe(true);

    const radii = effect.borderRadius;
    radii[0] = 100;
    expect(effect.borderRadius).toEqual([8, 16, 24, 32]);
    expect(observer).toHaveBeenCalledTimes(1);
  });
});
