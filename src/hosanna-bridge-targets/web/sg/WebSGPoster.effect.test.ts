import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SGGradientStyle, SGImageLoadStatus } from '../../common/sg-api';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';
import * as imageManipulation from '../utils/imageManipulationUtils';
import { WebSGEffect } from './WebSGEffect';
import { WebSGGroup } from './WebSGGroup';
import { WebSGPoster } from './WebSGPoster';

class ControlledImage {
  static requests: ControlledImage[] = [];
  naturalWidth = 320;
  naturalHeight = 180;
  src = '';
  onload?: () => void;
  onerror?: () => void;

  constructor() {
    ControlledImage.requests.push(this);
  }

  complete(width = 320, height = 180): void {
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.onload?.();
  }
}

describe('WebSGPoster Effect rendering', () => {
  const posters: WebSGPoster[] = [];

  function newPoster(): WebSGPoster {
    const poster = new WebSGPoster();
    poster.width = 200;
    poster.height = 100;
    posters.push(poster);
    return poster;
  }

  function renderPoster(effect = new WebSGEffect(), uri = '/poster.png'): WebSGPoster {
    const poster = newPoster();
    poster.shaderCompatible = true;
    poster.uri = uri;
    poster.effect = effect;
    poster.render();
    return poster;
  }

  function layer(poster: WebSGPoster, name: 'content' | 'border'): HTMLDivElement {
    const element = poster.div?.querySelector<HTMLDivElement>(`[data-poster-effect="${name}"]`);
    expect(element).toBeTruthy();
    return element!;
  }

  function gradientLayer(poster: WebSGPoster): HTMLDivElement {
    return layer(poster, 'content').firstElementChild as HTMLDivElement;
  }

  beforeEach(() => {
    ControlledImage.requests = [];
    vi.stubGlobal('Image', ControlledImage);
    GetGlobalAA().__hs_dpi_scale = 1;
    _resetCachedDpiScale();
  });

  afterEach(() => {
    for (const poster of posters.splice(0)) poster.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    GetGlobalAA().__hs_dpi_scale = 1;
    _resetCachedDpiScale();
    document.body.replaceChildren();
  });

  it('keeps fractional translation independent of the scaled and rotated image origin', () => {
    GetGlobalAA().__hs_dpi_scale = 2;
    _resetCachedDpiScale();
    const poster = newPoster();
    poster.translation = [10.25, 12.75];
    poster.scaleRotateCenter = [80, 48];
    poster.rotation = Math.PI / 2;
    poster.scale = [1.5, 1.25];
    poster.render();
    const style = poster.div!.style;
    expect([style.left, style.top]).toEqual(['20.5px', '25.5px']);
    expect(style.transformOrigin).toBe('160px 96px');
    expect(style.transform).toBe('rotate(-90deg) scale(1.5, 1.25)');
    poster.scale = [1.25, 1.5];
    poster.scaleRotateCenter = [0, 0];
    expect([style.left, style.top]).toEqual(['20.5px', '25.5px']);
    expect(poster.translation).toEqual([10.25, 12.75]);
    expect(style.transformOrigin).toBe('0px 0px');
  });

  it('keeps the default Poster path until shader compatibility is set before its URI', () => {
    const effect = new WebSGEffect();
    effect.borderRadius = [20];
    const poster = newPoster();
    expect(poster.shaderCompatible).toBe(false);
    expect(poster.effect).toBeUndefined();
    poster.effect = effect;
    poster.uri = '/plain.png';
    poster.render();
    ControlledImage.requests[0].complete();

    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(poster.div!.style.backgroundImage).toContain('/plain.png');

    poster.shaderCompatible = true;
    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(ControlledImage.requests).toHaveLength(1);

    poster.uri = '';
    poster.uri = '/plain.png';
    ControlledImage.requests[1].complete();
    expect(layer(poster, 'content').style.clipPath).toBe('inset(0 round 20px 20px 20px 20px)');
    expect(layer(poster, 'content').style.backgroundImage).toContain('/plain.png');
  });

  it('captures shader compatibility in field order before the first mount', () => {
    const effect = new WebSGEffect();
    effect.borderRadius = [16];
    const early = newPoster();
    early.shaderCompatible = true;
    early.uri = '/early.png';
    early.effect = effect;
    early.render();

    const late = newPoster();
    late.uri = '/late.png';
    late.shaderCompatible = true;
    late.effect = effect;
    late.render();

    expect(layer(early, 'content').style.clipPath).toContain('16px');
    expect(late.div!.querySelector('[data-poster-effect]')).toBeNull();
  });

  it('retains shader flag ordering inside batched field assignments', () => {
    const effect = new WebSGEffect();
    const early = newPoster();
    early.mount();
    early.setFields({ shaderCompatible: true, uri: '/early.png', effect });
    const late = newPoster();
    late.mount();
    late.setFields({ uri: '/late.png', shaderCompatible: true, effect });

    expect(layer(early, 'content')).toBeTruthy();
    expect(late.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(ControlledImage.requests).toHaveLength(2);
  });

  it('preserves an inherited bitmap and child through load, Effect changes and removal', () => {
    const poster = newPoster();
    poster.shaderCompatible = true;
    poster.uri = '/late.png';
    poster.opacity = 0.5;
    poster.render();
    const child = new WebSGGroup();
    child.opacity = 0.25;
    child.render();
    poster.appendChild(child);
    ControlledImage.requests[0].complete();
    const bitmap = poster.div!.firstElementChild as HTMLElement;
    expect(bitmap.style.opacity).toBe('0.5');
    expect(bitmap.style.backgroundImage).toContain('late.png');
    expect(child.div!.style.opacity).toBe('0.125');
    poster.effect = new WebSGEffect();
    expect(layer(poster, 'content')).toBe(bitmap);
    expect(layer(poster, 'border').style.opacity).toBe('0.5');
    poster.effect = undefined;
    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(child.div!.style.opacity).toBe('0.125');
    poster.removeChild(child);
    expect(poster.div!.style.opacity).toBe('0.5');
    expect(poster.div!.children).toHaveLength(0);
    expect(poster.div!.style.backgroundImage).toContain('late.png');
    expect(child.div!.style.opacity).toBe('0.25');
    expect(ControlledImage.requests).toHaveLength(1);
  });

  it('updates shared effects independently without reloading images or clipping Poster children', () => {
    const effect = new WebSGEffect();
    effect.borderRadius = [8];
    const first = renderPoster(effect, '/first.png');
    const second = renderPoster(effect, '/second.png');
    ControlledImage.requests.forEach(image => image.complete());
    const child = new WebSGGroup();
    first.appendChild(child);
    const childElement = child.div;

    effect.borderRadius = [28];
    expect(layer(first, 'content').style.clipPath).toContain('28px');
    expect(layer(second, 'content').style.clipPath).toContain('28px');
    expect(childElement!.parentElement).not.toBe(first.div);
    expect(childElement!.parentElement!.parentElement).toBe(first.div);
    expect(layer(first, 'content').contains(childElement!)).toBe(false);
    expect(first.getChild(0)).toBe(child);
    expect(first.div!.style.clipPath).toBe('');
    expect(ControlledImage.requests).toHaveLength(2);

    first.effect = undefined;
    effect.borderRadius = [44];
    expect(first.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(first.div!.style.backgroundImage).toContain('/first.png');
    expect(layer(second, 'content').style.clipPath).toContain('44px');
    expect(childElement!.parentElement).toBe(first.div);
    expect(ControlledImage.requests).toHaveLength(2);
  });

  it('keeps inserted and reordered SceneGraph children above the bitmap across Effect replacement and removal', () => {
    const effect = new WebSGEffect();
    effect.borderRadius = [30];
    const poster = renderPoster(effect);
    ControlledImage.requests[0].complete();
    const first = new WebSGGroup();
    const second = new WebSGGroup();
    const third = new WebSGGroup();

    function expectChildOrder(expected: WebSGGroup[], withEffect: boolean): void {
      expect(poster.getChildCount()).toBe(expected.length);
      expected.forEach((child, index) => expect(poster.getChild(index)).toBe(child));
      const parent = expected[0].div!.parentElement!;
      expect(Array.from(parent.children)).toEqual(expected.map(child => child.div));
      expect(parent.style.clipPath).toBe('');
      expect(parent.style.overflow).not.toBe('hidden');
      if (withEffect) {
        expect(parent).not.toBe(poster.div);
        expect(poster.div!.lastElementChild).toBe(parent);
        for (const child of expected) {
          expect(layer(poster, 'content').contains(child.div!)).toBe(false);
        }
      }
    }

    poster.insertChild(first, 0);
    expectChildOrder([first], true);
    poster.appendChild(third);
    poster.insertChild(second, 1);
    expectChildOrder([first, second, third], true);
    poster.insertChild(third, 0);
    expectChildOrder([third, first, second], true);

    const replacement = new WebSGEffect();
    replacement.borderRadius = [10];
    poster.effect = replacement;
    expectChildOrder([third, first, second], true);
    poster.effect = undefined;
    expectChildOrder([third, first, second], false);

    poster.insertChild(second, 0);
    expectChildOrder([second, third, first], false);
    poster.effect = effect;
    expectChildOrder([second, third, first], true);
    poster.insertChild(first, 0);
    expectChildOrder([first, second, third], true);
    expect(ControlledImage.requests).toHaveLength(1);
  });

  it('replaces an Effect subscription without retaining updates from the previous node', () => {
    const previous = new WebSGEffect();
    previous.borderRadius = [8];
    const replacement = new WebSGEffect();
    replacement.borderRadius = [40];
    const poster = renderPoster(previous);
    ControlledImage.requests[0].complete();

    poster.effect = replacement;
    previous.borderRadius = [90];
    expect(layer(poster, 'content').style.clipPath).toContain('40px');
    replacement.borderRadius = [12];
    expect(layer(poster, 'content').style.clipPath).toContain('12px');
    expect(ControlledImage.requests).toHaveLength(1);
  });

  it('releases only the unmounted Poster subscription and reconnects on remount', () => {
    const effect = new WebSGEffect();
    const first = renderPoster(effect, '/first.png');
    const second = renderPoster(effect, '/second.png');
    ControlledImage.requests.forEach(image => image.complete());
    first.unmount();

    effect.borderRadius = [30];
    expect(first.div).toBeUndefined();
    expect(layer(second, 'content').style.clipPath).toContain('30px');
    expect(ControlledImage.requests).toHaveLength(2);

    first.render();
    ControlledImage.requests[2].complete();
    expect(layer(first, 'content').style.clipPath).toContain('30px');
    effect.borderRadius = [50];
    expect(layer(first, 'content').style.clipPath).toContain('50px');
    expect(layer(second, 'content').style.clipPath).toContain('50px');
    expect(first.div!.querySelectorAll('[data-poster-effect="content"]')).toHaveLength(1);
    expect(ControlledImage.requests).toHaveLength(3);
  });

  it('maps Roku corner order and packed alpha to DPI-scaled content and border styles', () => {
    GetGlobalAA().__hs_dpi_scale = 2;
    _resetCachedDpiScale();
    const effect = new WebSGEffect();
    effect.borderRadius = [10, 20, 30, 40];
    effect.borderWidth = 3;
    effect.borderPadding = 2;
    effect.borderColor = 0xff000080;
    const poster = renderPoster(effect);

    expect(layer(poster, 'content').style.clipPath).toBe('inset(0 round 20px 40px 60px 80px)');
    expect(layer(poster, 'border').style.borderRadius).toBe('30px 50px 70px 90px');
    expect(layer(poster, 'border').style.inset).toBe('-10px');
    expect(layer(poster, 'border').style.padding).toBe('6px');
    expect(layer(poster, 'border').style.backgroundColor).toBe('rgba(255, 0, 0, 0.5)');
    expect(poster.div!.style.width).toBe('400px');
    expect(poster.div!.style.height).toBe('200px');

    effect.borderRadius = [7, 90, 100];
    expect(layer(poster, 'content').style.clipPath).toBe('inset(0 round 14px 14px 14px 14px)');
    effect.borderRadius = [];
    expect(layer(poster, 'content').style.clipPath).toBe('inset(0 round 0px 0px 0px 0px)');
  });

  it('draws a linear gradient independently over content and border and clears disabled fills', () => {
    const effect = new WebSGEffect();
    effect.borderWidth = 4;
    effect.gradientStyle = SGGradientStyle.Linear;
    effect.gradientAngle = 90;
    effect.gradientColors = ['#ff000080', '#0000ffff'];
    effect.gradientStops = [0.2, 0.8];
    const poster = renderPoster(effect);
    const gradient = 'linear-gradient(90deg, #ff000080 20%, #0000ffff 80%)';

    expect(gradientLayer(poster).style.backgroundImage).toBe(gradient);
    expect(layer(poster, 'border').style.backgroundImage).toBe('none');
    effect.gradientFillBorder = true;
    expect(layer(poster, 'border').style.backgroundImage).toBe(gradient);
    expect(layer(poster, 'border').style.backgroundColor).toBe('transparent');
    effect.gradientFillContent = false;
    expect(gradientLayer(poster).style.backgroundImage).toBe('none');
    expect(layer(poster, 'border').style.backgroundImage).toBe(gradient);
    effect.gradientStyle = SGGradientStyle.None;
    expect(layer(poster, 'border').style.backgroundImage).toBe('none');
    expect(layer(poster, 'border').style.backgroundColor).toBe('rgb(255, 255, 255)');
  });

  it('uses normalized radial centre and radius and updates them when natural image dimensions arrive', () => {
    GetGlobalAA().__hs_dpi_scale = 2;
    _resetCachedDpiScale();
    const effect = new WebSGEffect();
    effect.gradientStyle = SGGradientStyle.Radial;
    effect.gradientColors = ['#ff0000', '#0000ff'];
    effect.gradientCentre = [0.25, 0.75];
    const poster = newPoster();
    poster.width = 0;
    poster.height = 0;
    poster.shaderCompatible = true;
    poster.uri = '/natural.png';
    poster.effect = effect;
    poster.render();
    ControlledImage.requests[0].complete(300, 200);

    expect(gradientLayer(poster).style.backgroundImage).toBe('radial-gradient(ellipse 300px 200px at 25% 75%, #ff0000 0%, #0000ff 100%)');
    effect.gradientRadius = [0.5, 0.25];
    expect(gradientLayer(poster).style.backgroundImage).toBe('radial-gradient(ellipse 300px 100px at 25% 75%, #ff0000 0%, #0000ff 100%)');
    poster.width = 400;
    expect(gradientLayer(poster).style.backgroundImage).toBe('radial-gradient(ellipse 400px 100px at 25% 75%, #ff0000 0%, #0000ff 100%)');
    expect(ControlledImage.requests).toHaveLength(1);
  });

  it('ignores incomplete gradient stops and limits gradient colors to eight', () => {
    const effect = new WebSGEffect();
    effect.gradientStyle = SGGradientStyle.Linear;
    effect.gradientColors = ['#ff0000', '#00ff00', '#0000ff'];
    effect.gradientStops = [0.25, 0.75];
    const poster = renderPoster(effect);
    expect(gradientLayer(poster).style.backgroundImage).toBe('linear-gradient(0deg, #ff0000 0%, #00ff00 50%, #0000ff 100%)');

    effect.gradientColors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#ffffff', '#000000', '#123456'];
    effect.gradientStops = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 2];
    expect(gradientLayer(poster).style.backgroundImage).toBe('linear-gradient(0deg, #ff0000 0%, #00ff00 10%, #0000ff 20%, #ffff00 30%, #00ffff 40%, #ff00ff 50%, #ffffff 75%, #000000 100%)');

    effect.gradientColors = ['#ff0000'];
    expect(gradientLayer(poster).style.backgroundImage).toBe('none');
    expect(ControlledImage.requests).toHaveLength(1);
  });

  it('clears image and effect presentation on an empty URI and uses the current capability for the next bitmap', () => {
    const effect = new WebSGEffect();
    effect.borderRadius = [24];
    const poster = renderPoster(effect);
    ControlledImage.requests[0].complete();
    poster.uri = '';

    expect(poster.loadStatus).toBe(SGImageLoadStatus.None);
    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(poster.div!.style.backgroundImage).toBe('');
    effect.borderRadius = [36];
    expect(ControlledImage.requests).toHaveLength(1);

    poster.shaderCompatible = false;
    poster.uri = '/ordinary.png';
    ControlledImage.requests[1].complete();
    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(poster.div!.style.backgroundImage).toContain('/ordinary.png');
    expect(poster.loadStatus).toBe(SGImageLoadStatus.Ready);
  });

  it('keeps nine-patch bitmap clipping separate from children and preserves it after detaching the effect', () => {
    vi.spyOn(imageManipulation, 'parseNinePatch').mockImplementation((_uri, complete) => {
      complete({
        dataUrl: 'data:image/png;base64,AAAA',
        croppedImageWidth: 100,
        croppedImageHeight: 100,
        regions: { left: 10, right: 10, top: 10, bottom: 10 },
        contentPadding: { left: 10, right: 10, top: 10, bottom: 10 },
      });
    });
    const effect = new WebSGEffect();
    effect.borderRadius = [12];
    const poster = newPoster();
    poster.loadSync = true;
    poster.mount();
    const child = new WebSGGroup();
    poster.appendChild(child);
    poster.setFields({ shaderCompatible: true, effect, uri: '/nine.9.png' });

    expect(poster.loadStatus).toBe(SGImageLoadStatus.Ready);
    expect(layer(poster, 'content').style.borderImageSource).toContain('data:image/png;base64,AAAA');
    expect(layer(poster, 'content').style.clipPath).toContain('12px');
    expect(layer(poster, 'content').contains(child.div!)).toBe(false);
    expect(poster.div!.contains(child.div!)).toBe(true);
    expect(poster.getChild(0)).toBe(child);

    poster.effect = undefined;
    expect(poster.div!.style.borderImageSource).toContain('data:image/png;base64,AAAA');
    expect(poster.div!.contains(child.div!)).toBe(true);
    expect(poster.div!.querySelector('[data-poster-effect]')).toBeNull();
    expect(imageManipulation.parseNinePatch).toHaveBeenCalledTimes(1);
  });

  it('clears the nine-patch child transform when a regular bitmap retains the Effect child host', () => {
    vi.spyOn(imageManipulation, 'parseNinePatch').mockImplementation((_uri, complete) => {
      complete({
        dataUrl: 'data:image/png;base64,AAAA',
        croppedImageWidth: 100,
        croppedImageHeight: 100,
        regions: { left: 10, right: 10, top: 10, bottom: 10 },
        contentPadding: { left: 10, right: 10, top: 10, bottom: 10 },
      });
    });
    const poster = newPoster();
    poster.loadSync = true;
    poster.scale = [2, 3];
    poster.scaleRotateCenter = [60, 20];
    poster.rotation = Math.PI / 2;
    poster.mount();
    const child = new WebSGGroup();
    poster.appendChild(child);
    poster.setFields({ shaderCompatible: true, effect: new WebSGEffect() });
    poster.setResolvedUri('pkg:/nine.9.png', 'blob:panel');

    const childHost = child.div!.parentElement!;
    expect(childHost).not.toBe(poster.div);
    expect(childHost.style.transform).toBe('scale(2, 3)');
    expect(childHost.style.transformOrigin).toBe('0 0');
    expect(poster.div!.style.transform).toBe('rotate(-90deg) translate(-60px, -40px)');
    expect(poster.localBoundingRect()).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    poster.setResolvedUri('pkg:/ordinary.png', 'blob:ordinary');
    ControlledImage.requests[0].complete();

    expect(child.div!.parentElement).toBe(childHost);
    expect(childHost.style.transform).toBe('');
    expect(childHost.style.transformOrigin).toBe('');
    expect(poster.div!.style.transform).toContain('scale(2, 3)');
    expect(layer(poster, 'content').contains(child.div!)).toBe(false);
    expect(poster.getChild(0)).toBe(child);
  });

  it('scales nine-patch Effect geometry and diagonal gradients while preserving bitmap caps', () => {
    vi.spyOn(imageManipulation, 'parseNinePatch').mockImplementation((_uri, complete) => {
      complete({
        dataUrl: 'data:image/png;base64,AAAA',
        croppedImageWidth: 100,
        croppedImageHeight: 100,
        regions: { left: 10, right: 10, top: 10, bottom: 10 },
        contentPadding: { left: 10, right: 10, top: 10, bottom: 10 },
      });
    });
    const effect = new WebSGEffect();
    effect.borderRadius = [20];
    effect.borderWidth = 4;
    effect.borderPadding = 3;
    effect.gradientStyle = SGGradientStyle.Linear;
    effect.gradientAngle = 45;
    effect.gradientColors = ['#ff0000', '#0000ff'];
    effect.gradientFillBorder = true;
    const poster = newPoster();
    poster.width = 150;
    poster.height = 55;
    poster.loadSync = true;
    poster.scale = [2, 3];
    poster.shaderCompatible = true;
    poster.uri = '/scaled.9.png';
    poster.effect = effect;
    poster.render();

    const content = layer(poster, 'content');
    const border = layer(poster, 'border');
    expect(poster.div!.style.width).toBe('300px');
    expect(poster.div!.style.height).toBe('165px');
    expect(poster.div!.style.transform).not.toContain('scale(');
    expect(content.style.borderImageWidth).toBe('10px 10px 10px 10px');
    expect(content.style.clipPath).toBe('inset(0 round 40px 40px 40px 40px / 60px 60px 60px 60px)');
    expect(border.style.borderRadius).toBe('54px 54px 54px 54px / 81px 81px 81px 81px');
    expect(border.style.paddingTop).toBe('12px');
    expect(border.style.paddingRight).toBe('8px');
    expect(border.style.inset).toBe('-21px -14px');
    const gradient = gradientLayer(poster).style.backgroundImage;
    expect(Number(gradient.match(/^linear-gradient\(([-\d.]+)deg/)?.[1])).toBeCloseTo(56.30993247402021, 8);
    expect(border.style.backgroundImage).toBe(gradient);

    effect.gradientStyle = SGGradientStyle.Radial;
    expect(gradientLayer(poster).style.backgroundImage).toBe('radial-gradient(ellipse 150px 82.5px at 50% 50%, #ff0000 0%, #0000ff 100%)');
    poster.uri = '/ordinary.png';
    ControlledImage.requests[0].complete();
    effect.gradientStyle = SGGradientStyle.Linear;
    expect(content.style.clipPath).toBe('inset(0 round 20px 20px 20px 20px)');
    expect(border.style.padding).toBe('4px');
    expect(border.style.inset).toBe('-7px');
    expect(gradientLayer(poster).style.backgroundImage).toBe('linear-gradient(45deg, #ff0000 0%, #0000ff 100%)');
    expect(poster.div!.style.transform).toContain('scale(2, 3)');
    expect(imageManipulation.parseNinePatch).toHaveBeenCalledTimes(1);
  });
});
