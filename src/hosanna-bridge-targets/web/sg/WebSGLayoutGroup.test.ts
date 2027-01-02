/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { SGVerticalAlignment } from '../../common/sg-api';
import { WebSGRectangle } from './WebSGRectangle';
import { WebSGLayoutGroup } from './WebSGLayoutGroup';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

describe('WebSGLayoutGroup', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    _resetCachedDpiScale();
  });

  it('anchors the full visible run across insertion, alignment and removal', () => {
    const group = new WebSGLayoutGroup();
    group.render();
    group.vertAlignment = SGVerticalAlignment.Center;
    group.itemSpacings = [20];
    const first = new WebSGRectangle();
    const second = new WebSGRectangle();
    first.update({ width: 80, height: 100 });
    second.update({ width: 80, height: 80 });
    group.appendChildren([first, second]);
    expect([first.translation[1], second.translation[1]]).toEqual([-100, 20]);
    group.vertAlignment = SGVerticalAlignment.Bottom;
    expect([first.translation[1], second.translation[1]]).toEqual([-200, -80]);
    group.removeChild(first);
    expect(second.translation[1]).toBe(-80);
    group.vertAlignment = SGVerticalAlignment.Top;
    group.insertChild(first, 0);
    expect([first.translation[1], second.translation[1]]).toEqual([0, 120]);
  });

  it('scales overridden render positioning, dimensions, and gap with DPI', () => {
    (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
    _resetCachedDpiScale();

    const group = new WebSGLayoutGroup();
    group.translation = [10, 20];
    group.width = 100;
    group.height = 50;
    group.itemSpacings = [12];
    group.render();

    expect(group.div!.style.left).toBe('20px');
    expect(group.div!.style.top).toBe('40px');
    expect(group.div!.style.width).toBe('200px');
    expect(group.div!.style.height).toBe('100px');
    expect(group.div!.style.gap).toBe('24px');
  });
});
