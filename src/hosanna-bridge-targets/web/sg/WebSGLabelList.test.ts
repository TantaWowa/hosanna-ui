import { describe, expect, it, vi } from 'vitest';
import { SGFactoryFunctions } from './WebFactoryFunctions';
import { WebSGCollection } from './WebSGCollection';
import { WebSGLabelList } from './WebSGLabelList';
import { WebSGContentNode } from './WebSGContentNode';
import { WebSGGroup } from './WebSGGroup';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { WebSGPackageFont } from './fontMetrics';

describe('LabelList typography and feedback', () => {
  it('constructs a native LabelList from the JavaScript factory', () => {
    const list = new SGFactoryFunctions.labellist() as WebSGLabelList;
    expect(list).toBeInstanceOf(WebSGLabelList);
    expect(list.subtype()).toBe('LabelList');
    list.render();
    const sibling = new WebSGGroup();
    list.appendChild(sibling);
    const data = new WebSGContentNode();
    for (const title of ['First', 'Second']) {
      const row = new WebSGContentNode();
      row.title = title;
      data.appendChild(row);
    }
    list.content = data;
    const ring = list.div!.querySelector('.hs-list-indicator')!;
    const focused = () => list.div!.querySelector<HTMLElement>('[data-focused=true]');
    expect(ring.hasAttribute('data-footprint')).toBe(true);
    list.setFocus(true);
    expect(ring.hasAttribute('data-footprint')).toBe(false);
    expect(focused()?.textContent).toBe('First');
    list.focusedFont = 'font:MediumSystemFont';
    list.focusedFont.size = list.font.size + 5;
    expect(focused()?.style.fontSize).toBe(list.focusedFont.size + 'px');
    list.jump(1);
    expect(focused()?.textContent).toBe('Second');
    list.setFocus(false);
    expect(focused()).toBeNull();
    expect(ring.hasAttribute('data-footprint')).toBe(true);
    list.content = undefined;
    expect(list.children).toEqual([sibling]);
    expect(list.div!.querySelector('[data-focused]')).toBeNull();
    list.unmount();
  });

  it.each([720, 1080])('positions glyphs with kerning in a %ip scene as focus moves', height => {
    const globals = GetGlobalAA() as Record<string, unknown>;
    const previous = globals.__hs_design_height;
    globals.__hs_design_height = height;
    const list = new WebSGLabelList();
    try {
      list.render();
      const data = new WebSGContentNode();
      for (const title of ['AVATAR 17:45', 'WiWi iMi 2027']) {
        const row = new WebSGContentNode();
        row.title = title;
        data.appendChild(row);
      }
      list.content = data;
      list.setFocus(true);
      const first = list.div!.querySelector<HTMLElement>('[data-focused=true]')!;
      const scale = height === 720 ? 1.5 : 1;
      // Ultra 4850X, OS 16.0.4. The next glyph participates in kerning
      // before each display-pixel advance is truncated.
      const origins = () => first.querySelector('text')?.getAttribute('x')?.split(' ').map(Number);
      expect(origins()).toEqual([0, 21, 41, 62, 81, 105, 128, 137, 155, 175, 183, 204].map(x => x / scale));
      expect(first.textContent).toBe('AVATAR 17:45');
      const run = first.querySelector('text');
      expect(run!.childNodes).toHaveLength(1);
      list.focusedColor = '#ff0000ff';
      expect(first.querySelector('text')).toBe(run);
      list.jump(1);
      expect(origins()).toEqual([0, 20, 39, 59, 77, 100, 122, 131, 148, 167, 175, 195].map(x => x / scale));
      list.jump(0);
      expect(first.textContent).toBe('AVATAR 17:45');
      expect(first.querySelectorAll('text')).toHaveLength(1);
    } finally {
      list.unmount();
      globals.__hs_design_height = previous;
    }
  });

  it.each([720, 1080])('blends crossing titles and clips one wrap without changing the %ip SG tree', height => {
    const globals = GetGlobalAA() as Record<string, unknown>;
    const previous = globals.__hs_design_height;
    globals.__hs_design_height = height;
    vi.useFakeTimers();
    const list = new WebSGLabelList();
    try {
      list.render();
      const data = new WebSGContentNode();
      for (const title of ['A', 'B', 'C', 'D']) {
        const row = new WebSGContentNode();
        row.title = title;
        data.appendChild(row);
      }
      list.content = data;
      list.setFocus(true);
      const divider = list.div!.querySelector<HTMLElement>('.hs-list-divider')!;
      const copy = () => list.div!.querySelector<HTMLElement>('[aria-hidden=true]');
      const titles = list.children as WebSGMeasuredLabel[];
      const [first, second] = titles;
      expect(divider.hidden).toBe(true);
      list.handleKey('down');
      expect(first.color).toBe(list.focusedColor);
      vi.advanceTimersByTime(32);
      expect(first.font).toBe(list.focusedFont);
      expect(second.font).toBe(list.font);
      expect(first.color).toContain('color-mix');
      expect(second.color).toContain('color-mix');
      expect(divider.hidden).toBe(false);
      expect(copy()?.textContent).toBe('A');
      expect(copy()?.style.clipPath).toContain('inset');
      expect(list.children).toHaveLength(4);
      vi.advanceTimersByTime(16);
      expect(second.font).toBe(list.focusedFont);
      expect(first.font).toBe(list.font);
      list.handleKey('up');
      vi.advanceTimersByTime(240);
      expect(list.itemFocused).toBe(0);
      expect(first.color).toBe(list.focusedColor);
      expect(second.color).toBe(list.color);
      expect(copy()).toBeNull();
      expect(divider.hidden).toBe(true);

      // Ultra 4850X, OS 16.0.4. From item 1, a held Down reaches
      // the middle of the 3 -> 0 divider by 720 ms and row 2 by 1.2 s.
      list.jump(1);
      list.handleKey('down', true);
      vi.advanceTimersByTime(720);
      expect(list.currFocusRow).toBeCloseTo(3.54, 1);
      vi.advanceTimersByTime(480);
      expect(list.currFocusRow).toBeCloseTo(2, 1);
      vi.advanceTimersByTime(100);
      list.releaseKey('down');
      vi.advanceTimersByTime(132);
      expect(list.itemFocused).toBe(3);
      expect(list.scrollingStatus).toBe(false);
      expect(copy()).toBeNull();

      list.handleKey('down');
      vi.advanceTimersByTime(48);
      expect(copy()?.textContent).toBe('D');
      list.content = undefined;
      expect(copy()).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      list.unmount();
      vi.useRealTimers();
      globals.__hs_design_height = previous;
    }
  });

  it('leaves shaping to the browser for complex text and packaged fonts', () => {
    const item = new WebSGMeasuredLabel();
    item.listItem = true;
    item.font = 'font:MediumSystemFont';
    item.render();
    for (const title of ['Cafe\u0301', 'שעה 10', 'Family 👨‍👩‍👦', 'office files', 'A\tB']) {
      item.text = title;
      expect(item.div!.textContent).toBe(title);
      expect(item.div!.querySelector('svg')).toBeNull();
    }
    item.text = 'AVATAR 17:45';
    expect(item.div!.querySelector('text')).toBeTruthy();
    const packaged = new WebSGPackageFont();
    packaged.lookup = () => 'packageBody';
    packaged.size = 28;
    packaged.setSource('pkg:/fonts/body.ttf');
    item.font = packaged;
    expect(item.div!.querySelector('svg')).toBeNull();
    expect(item.div!.textContent).toBe('AVATAR 17:45');
    item.unmount();
  });

  it('retains only the previous extent when populated content is cleared', () => {
    const list = new WebSGLabelList();
    list.render();
    const empty = new WebSGContentNode();
    list.content = empty;
    const initial = { x: 2 ** 31, y: 2 ** 31, width: 0, height: 0 };
    expect(list.localBoundingRect()).toEqual(initial);
    const full = new WebSGContentNode();
    full.appendChild(new WebSGContentNode());
    full.appendChild(new WebSGContentNode());
    list.content = full;
    const two = list.localBoundingRect();
    expect(two.height).toBeGreaterThan(2 * list.itemSize[1]);
    list.content = empty;
    expect(list.children).toEqual([]);
    expect(list.handleKey('OK')).toBe(false);
    expect(list.localBoundingRect()).toEqual(two);
    list.localBoundingRect().width = 0;
    expect(list.localBoundingRect()).toEqual(two);

    // An unmeasured replacement must supersede the last queried size.
    const single = new WebSGContentNode();
    single.appendChild(new WebSGContentNode());
    list.content = single;
    list.content = undefined;
    expect(list.localBoundingRect()).toEqual({ ...two, height: two.height - list.itemSize[1] });
    list.unmount();
  });

  it('leaves no footprint when a MarkupList loses focus', () => {
    const list = new WebSGCollection('markuplist');
    list.render();
    list.setRows([{ cells: [{ view: new WebSGGroup(), focus: vi.fn() }] }]);
    list.setFocus(true);
    const ring = list.div!.querySelector<HTMLElement>('.hs-list-indicator')!;
    expect(ring.style.display).toBe('block');
    list.setFocus(false);
    expect(ring.style.display).toBe('none');
    expect(ring.hasAttribute('data-footprint')).toBe(false);
    list.unmount();
  });
});
