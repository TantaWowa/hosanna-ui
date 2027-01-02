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

  function row() {
    const root = new WebSGGroup();
    root.render();
    const left = new WebSGRectangle();
    const right = new WebSGRectangle();
    for (const r of [left, right]) {
      r.render();
      root.appendChild(r);
    }
    left.update({ width: 7, height: 12, translation: [0, 0] });
    right.update({ width: 6, height: 12, translation: [7, 0] });
    return { root, left, right };
  }

  it('shares a display edge without changing logical geometry or filling a real gap', () => {
    const { root, left, right } = row();
    const read = vi.spyOn(left.div!, 'getBoundingClientRect');
    const change = vi.fn();
    left.observeField('width', change);
    expect(box(left)).toEqual([1, 1, 7, 12]);
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(17 / 3), 12]);
    root.translation = [1, 0];
    expect(box(left)).toEqual([expect.closeTo(2 / 3), 1, expect.closeTo(20 / 3), 12]);
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(6), 12]);
    root.translation = [0, 0];
    expect(box(left)).toEqual([1, 1, 7, 12]);
    expect(left.localBoundingRect()).toEqual({ x: 0, y: 0, width: 7, height: 12 });
    expect(change).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it('restores both ordinary edges for partial, translucent, hidden or transformed neighbors', async () => {
    const { root, left, right } = row();
    const split = () => {
      expect(box(left)?.[2]).toBeCloseTo(20 / 3);
      expect(box(right)?.[0]).toBeCloseTo(2 / 3);
    };
    const solid = () => expect(box(left)?.[2]).toBe(7);
    for (const [field, value] of Object.entries({
      visible: false, opacity: 0.4, color: '#ffffff80', height: 11,
      clippingRect: [2, 0, 4, 12], scale: [1.5, 1], rotation: 1, translation: [8, 0],
    })) {
      const before = right[field];
      right.update({ [field]: value });
      expect(box(left)?.[2], field).toBeCloseTo(20 / 3);
      right.update({ [field]: before });
      solid();
    }
    right.color = '#000000ff';
    split();
    right.color = '#FFFFFFff';
    solid();
    root.opacity = 0.5;
    await Promise.resolve();
    split();
    root.opacity = 1;
    await Promise.resolve();
    solid();
    root.scale = [2, 2];
    expect(box(left)?.[2]).toBe(7);
    root.scale = [1, 1];
    solid();
    right.effect = new WebSGEffect();
    expect(box(left)?.[2]).toBeCloseTo(20 / 3);
    right.effect = undefined;
    solid();
    right.unmount();
    expect(box(left)?.[2]).toBeCloseTo(20 / 3);
    right.render();
    solid();
  });

  it('updates just immediate neighbors across insertion, removal, reordering and reparenting', () => {
    const { root, left, right } = row();
    const blocker = new WebSGGroup();
    blocker.render();
    root.insertChild(blocker, 1);
    expect(box(left)?.[2]).toBeCloseTo(20 / 3);
    root.removeChildIndex(1);
    expect(box(left)?.[2]).toBe(7);
    root.insertChild(right, 0);
    expect(box(left)?.[2]).toBe(7);
    blocker.appendChild(left);
    expect(box(right)?.[0]).toBeCloseTo(2 / 3);
    expect(box(left)?.[2]).toBeCloseTo(20 / 3);
    root.appendChild(left);
    expect(box(left)?.[2]).toBe(7);
    expect(root.getChildren(-1, 0)).toEqual([right, left]);
  });

  it('keeps intervening child artwork separate and restores a two-sided join on removal', () => {
    const { root, left, right } = row();
    const end = new WebSGRectangle();
    end.render();
    end.update({ translation: [13, 0], width: 7, height: 12 });
    root.appendChild(end);
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(6), 12]);
    const border = new WebSGRectangle();
    border.render();
    border.update({ translation: [-1, 0], width: 8, height: 12, color: '#00448866' });
    right.appendChild(border);
    expect(box(left)?.[2]).toBeCloseTo(20 / 3);
    expect(box(end)?.[0]).toBeCloseTo(2 / 3);
    right.removeChild(border);
    expect(box(left)?.[2]).toBe(7);
    expect(box(end)?.[0]).toBeCloseTo(1);
    root.rotation = 0.75;
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(6), 12]);
    root.rotation = 0;
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(6), 12]);
    root.scale = [1.25, 1.25];
    expect(box(right)?.[0]).toBeCloseTo(1 - 0.125 / 1.875);
    root.scale = [1, 1];
    expect(box(right)).toEqual([expect.closeTo(1), 1, expect.closeTo(6), 12]);
  });

  it('does not use app field names for paint order', () => {
    const { root, left, right } = row();
    left.addField('after', 'string', false);
    right.addField('before', 'string', false);
    left.after = 'first';
    right.before = 'last';
    root.translation = [2, 2];
    root.insertChild(right, 0);
    expect(left.after).toBe('first');
    expect(right.before).toBe('last');
    expect(box(left)?.[2]).toBe(7);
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
