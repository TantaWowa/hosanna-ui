/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect, vi } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGGroup } from './WebSGGroup';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

describe('WebSGGroup', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    _resetCachedDpiScale();
  });

  it('keeps the mounted element in sync when the node receives or changes its id', () => {
    const group = new WebSGGroup();
    group.mount();
    group.id = 'first';
    expect(group.div!.id).toBe('first');
    group.id = 'second';
    expect(group.div!.id).toBe('second');
  });

  it('returns local bounds in design pixels when the DOM is DPI-scaled', () => {
    (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
    _resetCachedDpiScale();

    const group = new WebSGGroup();
    group.width = 100;
    group.height = 50;
    group.render();

    Object.defineProperty(group.div!, 'clientWidth', { configurable: true, get: () => 200 });
    Object.defineProperty(group.div!, 'clientHeight', { configurable: true, get: () => 100 });

    expect(group.localBoundingRect()).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });

  it('renders translation through layout position for measurement compatibility', () => {
    (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
    _resetCachedDpiScale();

    const group = new WebSGGroup();
    group.translation = [10, 20];
    group.render();

    expect(group.div!.style.left).toBe('20px');
    expect(group.div!.style.top).toBe('40px');
    expect(group.div!.style.transform).not.toContain('translate3d');
  });

  it('restores exact positions when fractional and final values serialize identically', async () => {
    const group = new WebSGGroup();
    group.render();
    const style = group.div!.style;
    const pixels = [0, 0];
    // Simulate CSSOM's six significant digits without quantizing the stored value.
    for (const [axis, property] of ['left', 'top'].entries()) {
      Object.defineProperty(style, property, {
        configurable: true,
        get: () => Number(pixels[axis].toPrecision(6)) + 'px',
        set: (value: string) => { pixels[axis] = Number.parseFloat(value); },
      });
    }
    group.translation = [47.99998, 167.99998];
    await Promise.resolve();
    expect(pixels).toEqual([47.99998, 167.99998]);
    expect([style.left, style.top]).toEqual(['48px', '168px']);

    group.translation = [48, 168];
    await Promise.resolve();
    expect(pixels).toEqual([48, 168]);

    style.left = '47.99998px';
    group.translation = [48, 168.25];
    await Promise.resolve();
    expect(pixels).toEqual([48, 168.25]);
  });

  it('writes transform as a normalized single-line value for stable style guards', () => {
    const group = new WebSGGroup();
    group.rotation = Math.PI / 2;
    group.scale = [1.2, 0.8];
    group.render();

    expect(group.div!.style.transform).toBe('rotate(-90deg) scale(1.2, 0.8)');
  });

  it('accepts group dimensions through renderer updates', () => {
    const group = new WebSGGroup();
    group.render();

    group.update({ width: 343, height: 64 });

    expect(group.width).toBe(343);
    expect(group.height).toBe(64);
    expect(group.div!.style.width).toBe('343px');
    expect(group.div!.style.height).toBe('64px');
  });

  it('coalesces sequential plain Group field writes into one visual commit', async () => {
    const group = new WebSGGroup();
    group.render();
    const renderSpy = vi.spyOn(group, 'render');

    group.translation = [10, 20];
    group.width = 320;
    group.height = 180;
    group.opacity = 0.5;

    expect(group.translation).toEqual([10, 20]);
    expect(group.width).toBe(320);
    expect(group.height).toBe(180);
    expect(group.opacity).toBe(0.5);
    expect(renderSpy).not.toHaveBeenCalled();
    expect(group.div!.style.width).toBe('0px');

    await Promise.resolve();

    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(group.div!.style.left).toBe('10px');
    expect(group.div!.style.top).toBe('20px');
    expect(group.div!.style.width).toBe('320px');
    expect(group.div!.style.height).toBe('180px');
    expect(group.div!.style.opacity).toBe('0.5');
  });

  it('commits only the dirty Group style domains after mount', async () => {
    const group = new WebSGGroup();
    group.render();
    const styleSpy = vi.spyOn(group as any, 'setStyleValue');

    group.opacity = 0.5;
    await Promise.resolve();

    expect(styleSpy.mock.calls).toEqual([
      ['opacity', '0.5'],
    ]);

    styleSpy.mockClear();
    group.translation = [12, 34];
    await Promise.resolve();

    expect(styleSpy.mock.calls).toEqual([
      ['left', '12px'],
      ['top', '34px'],
      ['position', 'absolute'],
    ]);
  });

  it('does not schedule visual work for Group metadata fields', async () => {
    const group = new WebSGGroup();
    group.render();
    const renderSpy = vi.spyOn(group, 'render');

    group.enableRenderTracking = true;
    group.renderPass = 2;
    await Promise.resolve();

    expect(group.enableRenderTracking).toBe(true);
    expect(group.renderPass).toBe(2);
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('applies only accumulated dirty domains for explicit Group updates', () => {
    const group = new WebSGGroup();
    group.render();
    const styleSpy = vi.spyOn(group as any, 'setStyleValue');

    group.update({
      opacity: 0.75,
      translation: [7, 9],
    });

    expect(styleSpy.mock.calls).toEqual([
      ['left', '7px'],
      ['top', '9px'],
      ['position', 'absolute'],
      ['opacity', '0.75'],
    ]);
  });

  it('keeps field observers synchronous, ordered, and reentrant before the visual commit', async () => {
    const group = new WebSGGroup();
    group.render();
    const renderSpy = vi.spyOn(group, 'render');
    const events: string[] = [];

    group.observeFieldScoped('width', () => {
      events.push(`width:${group.width},height:${group.height},css:${group.div!.style.width}`);
      group.height = 64;
    });
    group.observeFieldScoped('height', () => {
      events.push(`height:${group.height},css:${group.div!.style.height}`);
    });

    group.width = 343;

    expect(events).toEqual([
      'width:343,height:0,css:0px',
      'height:64,css:0px',
    ]);
    expect(group.width).toBe(343);
    expect(group.height).toBe(64);
    expect(renderSpy).not.toHaveBeenCalled();

    await Promise.resolve();

    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(group.div!.style.width).toBe('343px');
    expect(group.div!.style.height).toBe('64px');
  });

  it('flushes pending Group fields synchronously before DOM-backed bounds reads', async () => {
    const group = new WebSGGroup();
    group.render();
    Object.defineProperty(group.div!, 'clientWidth', {
      configurable: true,
      get: () => Number.parseFloat(group.div!.style.width) || 0,
    });
    Object.defineProperty(group.div!, 'clientHeight', {
      configurable: true,
      get: () => Number.parseFloat(group.div!.style.height) || 0,
    });
    const renderSpy = vi.spyOn(group, 'render');

    group.width = 192;
    group.height = 108;

    expect(renderSpy).not.toHaveBeenCalled();
    expect(group.localBoundingRect()).toEqual({ x: 0, y: 0, width: 192, height: 108 });
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(group.div!.style.width).toBe('192px');
    expect(group.div!.style.height).toBe('108px');

    await Promise.resolve();
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });

  it('makes DOM-backed bounds current inside a synchronous field observer', async () => {
    const group = new WebSGGroup();
    group.render();
    Object.defineProperty(group.div!, 'clientWidth', {
      configurable: true,
      get: () => Number.parseFloat(group.div!.style.width) || 0,
    });
    Object.defineProperty(group.div!, 'clientHeight', {
      configurable: true,
      get: () => Number.parseFloat(group.div!.style.height) || 0,
    });
    group.div!.getBoundingClientRect = () => ({
      x: Number.parseFloat(group.div!.style.left),
      y: Number.parseFloat(group.div!.style.top),
      left: Number.parseFloat(group.div!.style.left),
      top: Number.parseFloat(group.div!.style.top),
      right: Number.parseFloat(group.div!.style.width),
      bottom: Number.parseFloat(group.div!.style.height),
      width: Number.parseFloat(group.div!.style.width),
      height: Number.parseFloat(group.div!.style.height),
      toJSON: () => ({}),
    });
    const renderSpy = vi.spyOn(group, 'render');
    let observedBoundingRect;
    let observedBounds;

    group.observeFieldScoped('width', () => {
      observedBoundingRect = group.boundingRect();
      observedBounds = group.localBoundingRect();
    });
    group.width = 240;

    expect(observedBoundingRect).toEqual({ x: 0, y: 0, width: 240, height: 0 });
    expect(observedBounds).toEqual({ x: 0, y: 0, width: 240, height: 0 });
    expect(group.width).toBe(240);
    expect(renderSpy).toHaveBeenCalledTimes(1);

    await Promise.resolve();
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });

  it('fully initializes a Group mounted and measured by a field observer', async () => {
    const group = new WebSGGroup();
    group.height = 64;
    group.translation = [7, 9];
    const renderSpy = vi.spyOn(group, 'render');
    let observedBounds;

    group.observeFieldScoped('width', () => {
      group.mount();
      Object.defineProperty(group.div!, 'clientWidth', {
        configurable: true,
        get: () => Number.parseFloat(group.div!.style.width) || 0,
      });
      Object.defineProperty(group.div!, 'clientHeight', {
        configurable: true,
        get: () => Number.parseFloat(group.div!.style.height) || 0,
      });
      observedBounds = group.localBoundingRect();
    });
    group.width = 240;

    expect(observedBounds).toEqual({
      x: 0,
      y: 0,
      width: 240,
      height: 64,
    });
    expect(group.div!.style.left).toBe('7px');
    expect(group.div!.style.top).toBe('9px');
    expect(group.div!.style.position).toBe('absolute');
    expect(group.div!.style.display).toBe('block');
    expect(renderSpy).toHaveBeenCalledTimes(1);

    await Promise.resolve();
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });

  it('fully reinitializes a Group remounted and measured by a field observer', async () => {
    const group = new WebSGGroup();
    group.width = 120;
    group.height = 48;
    group.translation = [11, 13];
    group.render();
    const renderSpy = vi.spyOn(group, 'render');
    let observedBounds;

    group.observeFieldScoped('width', () => {
      group.unmount();
      group.mount();
      Object.defineProperty(group.div!, 'clientWidth', {
        configurable: true,
        get: () => Number.parseFloat(group.div!.style.width) || 0,
      });
      Object.defineProperty(group.div!, 'clientHeight', {
        configurable: true,
        get: () => Number.parseFloat(group.div!.style.height) || 0,
      });
      observedBounds = group.localBoundingRect();
    });
    group.width = 260;

    expect(observedBounds).toEqual({
      x: 0,
      y: 0,
      width: 260,
      height: 48,
    });
    expect(group.div!.style.left).toBe('11px');
    expect(group.div!.style.top).toBe('13px');
    expect(group.div!.style.display).toBe('block');
    expect(renderSpy).toHaveBeenCalledTimes(1);

    await Promise.resolve();
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });

  it('flushes both nodes before measuring bounds relative to a Group ancestor', () => {
    const ancestor = new WebSGGroup();
    const group = new WebSGGroup();
    ancestor.render();
    group.render();

    ancestor.translation = [20, 30];
    group.translation = [50, 80];
    ancestor.div!.getBoundingClientRect = () => ({
      x: Number.parseFloat(ancestor.div!.style.left),
      y: Number.parseFloat(ancestor.div!.style.top),
      left: Number.parseFloat(ancestor.div!.style.left),
      top: Number.parseFloat(ancestor.div!.style.top),
      right: 120,
      bottom: 130,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    });
    group.div!.getBoundingClientRect = () => ({
      x: Number.parseFloat(group.div!.style.left),
      y: Number.parseFloat(group.div!.style.top),
      left: Number.parseFloat(group.div!.style.left),
      top: Number.parseFloat(group.div!.style.top),
      right: 150,
      bottom: 180,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    });

    expect(group.ancestorBoundingRect(ancestor)).toEqual({
      x: 30,
      y: 50,
      width: 100,
      height: 100,
    });
    expect(ancestor.div!.style.left).toBe('20px');
    expect(ancestor.div!.style.top).toBe('30px');
    expect(group.div!.style.left).toBe('50px');
    expect(group.div!.style.top).toBe('80px');
  });

  it('flushes a pending parent Group before measuring child bounds', () => {
    const parent = new WebSGGroup();
    const child = new WebSGGroup();
    parent.render();
    child.render();
    parent.appendChild(child);
    parent.translation = [35, 45];
    parent.div!.getBoundingClientRect = () => ({
      x: Number.parseFloat(parent.div!.style.left),
      y: Number.parseFloat(parent.div!.style.top),
      left: Number.parseFloat(parent.div!.style.left),
      top: Number.parseFloat(parent.div!.style.top),
      right: 135,
      bottom: 145,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    });
    child.div!.getBoundingClientRect = () => ({
      x: 35,
      y: 45,
      left: 35,
      top: 45,
      right: 35,
      bottom: 45,
      width: 0,
      height: 0,
      toJSON: () => ({}),
    });

    child.boundingRect();

    expect(parent.div!.style.left).toBe('35px');
    expect(parent.div!.style.top).toBe('45px');
  });

  it('keeps Group subtypes on the immediate render path', async () => {
    class OperationalGroup extends WebSGGroup {
      renderCount = 0;

      override render(): void {
        this.renderCount++;
        super.render();
      }
    }

    const group = new OperationalGroup();
    group.render();
    group.renderCount = 0;

    group.width = 240;

    expect(group.renderCount).toBe(1);
    expect(group.div!.style.width).toBe('240px');

    await Promise.resolve();
    expect(group.renderCount).toBe(1);
  });

  it('keeps nested update and setFields transactions to one outer render', async () => {
    const group = new WebSGGroup();
    group.render();
    const renderSpy = vi.spyOn(group, 'render');
    const events: string[] = [];

    group.observeFieldScoped('width', () => {
      events.push('width');
      group.setFields({ height: 64 });
    });
    group.observeFieldScoped('opacity', () => {
      events.push('opacity');
      group.update({ translation: [7, 9] });
    });

    group.update({ width: 343, opacity: 0.75 });

    expect(events).toEqual(['width', 'opacity']);
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(group.div!.style.width).toBe('343px');
    expect(group.div!.style.height).toBe('64px');
    expect(group.div!.style.left).toBe('7px');
    expect(group.div!.style.top).toBe('9px');
    expect(group.div!.style.opacity).toBe('0.75');

    await Promise.resolve();
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending visual commit when a Group is unmounted', async () => {
    const group = new WebSGGroup();
    group.render();
    const renderSpy = vi.spyOn(group, 'render');

    group.width = 320;
    group.unmount();

    await Promise.resolve();

    expect(renderSpy).not.toHaveBeenCalled();
    expect(group.div).toBeUndefined();

    group.render();
    expect(group.div!.style.width).toBe('320px');
  });
});
