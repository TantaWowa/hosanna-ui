import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppConfig } from '../views/lib/AppConfig';
import { WebSGEffect } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGEffect';
import { WebSGPoster } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGPoster';
import { WebSGRectangle } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGRectangle';
import { applyEffectStyle } from './EffectStyle';

const config = new AppConfig();

beforeEach(() => {
  config.setConfig({ theme: { effects: {
    rounded: { borderRadius: [40] },
    focus: { borderRadius: [12, 64, 24, 48], borderWidth: 8, gradientStyle: 'linear', gradientColors: ['#FF0000', '#0000FF'] },
  } } });
  vi.stubGlobal('CreateObject', vi.fn(() => new WebSGEffect()));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('config-owned Effect styles', () => {
  it('uses referenced theme radii including explicit zero and asymmetric corners', () => {
    const poster = new WebSGPoster();
    poster.width = 200;
    poster.height = 100;
    for (const radius of [16, 0, [12, 24, 36, 48]]) {
      config.setConfig({ theme: {
        shapes: { card: { cornerRadius: radius } },
        effects: { card: { shapeStyleKey: 'card' } },
      } });
      applyEffectStyle(poster, config, 'card');
      expect(poster.effect?.borderRadius).toEqual(Array.isArray(radius) ? radius : [radius, radius, radius, radius]);
    }
    poster.unmount();
  });

  it('resolves pill radii against the current size when the node is reused', () => {
    config.setConfig({ theme: { shapes: { avatar: { cornerRadius: 'pill' } }, effects: { avatar: { shapeStyleKey: 'avatar' } } } });
    const poster = new WebSGPoster();
    poster.width = 96;
    poster.height = 96;
    applyEffectStyle(poster, config, 'avatar');
    expect(poster.effect?.borderRadius).toEqual([48, 48, 48, 48]);
    poster.width = 160;
    poster.height = 40;
    applyEffectStyle(poster, config, 'avatar');
    expect(poster.effect?.borderRadius).toEqual([20, 20, 20, 20]);
    poster.unmount();
  });

  it('prepares a previously loaded image before reloading its URI', () => {
    const poster = new WebSGPoster();
    poster.uri = '/first.png';
    const writes: { uri: string; prepared: boolean | undefined }[] = [];
    const setter = Object.getOwnPropertyDescriptor(WebSGPoster.prototype, 'uri')!.set!;
    Object.defineProperty(poster, 'uri', {
      ...Object.getOwnPropertyDescriptor(WebSGPoster.prototype, 'uri'),
      set(uri: string) { writes.push({ uri, prepared: poster.shaderCompatible }); setter.call(poster, uri); },
    });
    applyEffectStyle(poster, config, 'rounded');
    expect(writes).toEqual([{ uri: '', prepared: false }, { uri: '/first.png', prepared: true }]);
    expect(poster.effect?.borderRadius).toEqual([40]);
    poster.unmount();
  });

  it('reuses the node and resets omitted fields when focus returns to normal', () => {
    const poster = new WebSGPoster();
    applyEffectStyle(poster, config, 'focus');
    const effect = poster.effect;
    applyEffectStyle(poster, config, 'rounded');
    expect(poster.effect).toBe(effect);
    expect(effect?.borderWidth).toBe(0);
    expect(effect?.gradientColors).toEqual([]);
    expect(effect?.gradientStyle).toBe('none');
    expect(CreateObject).toHaveBeenCalledTimes(1);
    applyEffectStyle(poster, config, '');
    expect(poster.effect).toBeUndefined();
    poster.unmount();
  });

  it('applies shapes to rectangles without introducing Poster-only fields', () => {
    const rectangle = new WebSGRectangle();
    applyEffectStyle(rectangle, config, 'focus');
    expect(rectangle.effect?.borderRadius).toEqual([12, 64, 24, 48]);
    expect(rectangle.hasField('shaderCompatible')).toBe(false);
    rectangle.unmount();
  });

  it('does not create an Effect on old firmware and leaves unsupported devices unstyled', () => {
    const poster = new WebSGPoster();
    vi.spyOn(poster, 'hasField').mockReturnValue(false);
    applyEffectStyle(poster, config, 'rounded');
    expect(CreateObject).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    const unsupported = new WebSGEffect();
    Object.defineProperty(unsupported, 'supported', { value: false });
    vi.stubGlobal('CreateObject', vi.fn(() => unsupported));
    applyEffectStyle(poster, config, 'rounded');
    expect(poster.effect).toBeUndefined();
    poster.unmount();
  });
});


it.each([WebSGPoster, WebSGRectangle])('refreshes an attached %s once per changed style and skips identical applications', Target => {
  const target = new Target();
  applyEffectStyle(target, config, 'rounded');
  if (target instanceof WebSGPoster) target.uri = '/poster.png';
  target.render();
  const render = vi.spyOn(target, 'render');
  applyEffectStyle(target, config, 'focus');
  expect(render).toHaveBeenCalledTimes(1);
  expect(target.effect?.borderWidth).toBe(8);
  render.mockClear();
  applyEffectStyle(target, config, 'focus');
  expect(render).not.toHaveBeenCalled();
  applyEffectStyle(target, config, 'rounded');
  expect(render).toHaveBeenCalledTimes(1);
  target.unmount();
});
