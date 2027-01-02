import { describe, expect, it, vi } from 'vitest';
import { SGFactoryFunctions } from './WebFactoryFunctions';
import { WebSGCollection } from './WebSGCollection';
import { WebSGLabelList } from './WebSGLabelList';
import { WebSGContentNode } from './WebSGContentNode';
import { WebSGGroup } from './WebSGGroup';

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
