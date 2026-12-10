/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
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
