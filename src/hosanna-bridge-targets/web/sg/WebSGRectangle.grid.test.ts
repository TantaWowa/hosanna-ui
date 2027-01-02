import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGEffect } from './WebSGEffect';
import { WebSGGroup } from './WebSGGroup';
import { WebSGRectangle } from './WebSGRectangle';

function surface(overrides = {}) {
  SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720, ...overrides });
  _resetCachedDpiScale();
}

function box(node: WebSGRectangle) {
  const clip = node.div!.style.getPropertyValue('--sg-rect');
  return clip.match(/-?[\d.]+(?=px)/g)?.map(Number);
}

describe('HD solid rectangle paint', () => {
  beforeAll(() => {
    addWebGlobals();
  });
  beforeEach(() => surface());
  afterEach(() => {
    SetGlobalAA({});
    _resetCachedDpiScale();
  });

  it('uses one world origin through ancestor motion and reparenting without layout or field writes', () => {
    const parent = new WebSGGroup();
    parent.render();
    const holder = new WebSGGroup();
    holder.render();
    parent.appendChild(holder);
    const rect = new WebSGRectangle();
    rect.render();
    holder.appendChild(rect);
    rect.update({ translation: [1, 1], width: 7, height: 4 });
    const moved = vi.fn();
    rect.observeField('translation', moved);
    const read = vi.spyOn(rect.div!, 'getBoundingClientRect');
    expect(box(rect)).toEqual([expect.closeTo(2 / 3), expect.closeTo(2 / 3), expect.closeTo(20 / 3), 4]);
    parent.translation = [1, -1];
    expect(box(rect)).toEqual([1, 1, expect.closeTo(20 / 3), 4]);
    holder.translation = [0.5, 0.25];
    expect(box(rect)).toEqual([0.5, 0.75, expect.closeTo(20 / 3), 4]);
    const other = new WebSGGroup();
    other.render();
    other.translation = [-2.5, 0.75];
    holder.reparent(other, false);
    expect(box(rect)).toEqual([expect.closeTo(4 / 3), 1, expect.closeTo(20 / 3), 4]);
    expect(rect.translation).toEqual([1, 1]);
    expect(rect.localBoundingRect()).toEqual({ x: 0, y: 0, width: 7, height: 4 });
    expect(rect.div!.style.left).toBe('1px');
    expect(rect.div!.style.width).toBe('7px');
    expect(read).not.toHaveBeenCalled();
    expect(moved).not.toHaveBeenCalled();
  });

  it('retains SG children, opacity and clip ownership when an Effect replaces the fill', () => {
    const rect = new WebSGRectangle();
    rect.render();
    rect.update({ width: 11, height: 12, opacity: 0.5, clippingRect: [1, 3, 7, 8] });
    const child = new WebSGRectangle();
    child.render();
    rect.appendChild(child);
    expect(rect.getChild(0)).toBe(child);
    expect(child.div!.style.opacity).toBe('0.5');
    expect(rect.div!.style.clipPath).toContain('xywh(');
    rect.effect = new WebSGEffect();
    expect(box(rect)).toBeUndefined();
    expect(rect.div!.style.getPropertyValue('--sg-tail')).toBe('');
    expect(rect.div!.querySelector('[data-rectangle-effect="content"]')).toBeTruthy();
    rect.effect = undefined;
    rect.clippingRect = [0, 0, 0, 0];
    expect(rect.div!.style.clipPath).toBe('');
    expect(box(rect)).toBeDefined();
    expect(Array.from(rect.div!.children)).toEqual([child.div]);
    expect(child.div!.style.opacity).toBe('0.5');
    rect.unmount();
    rect.render();
    expect(box(rect)).toBeDefined();
  });

  it.each([
    { __hs_design_width: 1920, __hs_design_height: 1080 },
    { __hs_design_height: 800 },
    { __hs_device_preset: 'rokuhd' },
    { __hs_dpi_scale: 2 },
  ])('leaves other renderer profiles alone on re-render (%o)', profile => {
    const rect = new WebSGRectangle();
    rect.render();
    rect.update({ width: 37, height: 12, translation: [31, 33] });
    expect(box(rect)).toBeDefined();
    surface(profile);
    rect.render();
    expect(box(rect)).toBeUndefined();
    expect(rect.div!.style.getPropertyValue('--sg-tail')).toBe('');
    expect(rect.div!.hasAttribute('data-sg-solid')).toBe(false);
    expect(rect.div!.style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(rect.div!.style.width).toBe('__hs_dpi_scale' in profile ? '74px' : '37px');
  });
});
