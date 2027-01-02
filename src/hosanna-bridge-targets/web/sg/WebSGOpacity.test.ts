import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { updateOpacity, WebSGGroup } from './WebSGGroup';
import { WebSGRectangle } from './WebSGRectangle';
import { WebSGLabel } from './WebSGLabel';
import { WebSGMeasuredLabel } from './WebSGMeasuredLabel';
import { WebSGPoster } from './WebSGPoster';
import { WebSGEffect } from './WebSGEffect';
import { SGImageLoadStatus } from '../../common/sg-api';

function draw<T extends WebSGGroup>(node: T, opacity = 1, parent?: WebSGGroup): T {
  node.opacity = opacity;
  node.render();
  parent?.appendChild(node);
  return node;
}

function alpha(node: WebSGGroup) {
  return Number(node.div!.style.opacity);
}

describe('SceneGraph draw opacity', () => {
  beforeAll(addWebGlobals);
  beforeEach(() => SetGlobalAA({}));

  it('composites each nested Rectangle over its parent without altering fields or emitting synthetic changes', () => {
    const group = draw(new WebSGGroup(), 0.5);
    const green = draw(new WebSGRectangle(), 0.5, group);
    const blue = draw(new WebSGRectangle(), 0.5, green);
    const changed = vi.fn();
    blue.observeField('opacity', changed);
    expect([alpha(group), alpha(green), alpha(blue)]).toEqual([1, 1, 0.125]);
    expect([group.opacity, green.opacity, blue.opacity]).toEqual([0.5, 0.5, 0.5]);
    group.update({ opacity: 1 });
    expect(alpha(blue)).toBe(0.25);
    green.color = '#10eb1080';
    green.opacity = 1;
    expect(alpha(blue)).toBe(0.5);
    expect(changed).not.toHaveBeenCalled();
  });

  it('recomputes only the moved branch and keeps a non-inheriting child independent', async () => {
    const first = draw(new WebSGGroup(), 0.5);
    const second = draw(new WebSGGroup(), 0.25);
    const branch = draw(new WebSGGroup(), 0.5, first);
    const item = draw(new WebSGRectangle(), 0.25, branch);
    const bounds = item.boundingRect();
    item.setFocus(true);
    expect(alpha(item)).toBe(0.0625);
    expect(branch.reparent(second, false)).toBe(true);
    expect(first.getChildCount()).toBe(0);
    expect(second.getChild(0)).toBe(branch);
    expect(alpha(item)).toBe(0.03125);
    branch.inheritParentOpacity = false;
    await Promise.resolve();
    expect(alpha(item)).toBe(0.125);
    second.opacity = 0;
    await Promise.resolve();
    expect(alpha(item)).toBe(0.125);
    branch.inheritParentOpacity = true;
    await Promise.resolve();
    expect(alpha(item)).toBe(0);
    second.removeChild(branch);
    expect(alpha(item)).toBe(0.125);
    first.insertChild(branch, 0);
    expect(alpha(item)).toBe(0.0625);
    expect(item.boundingRect()).toEqual(bounds);
    expect(item.hasFocus()).toBe(true);
    expect(item.opacity).toBe(0.25);
  });

  it('does not repaint opaque descendants on attach, layout, visibility or color changes', () => {
    const group = draw(new WebSGGroup());
    const poster = draw(new WebSGPoster(), 1, group);
    const background = draw(new WebSGRectangle(), 1, poster);
    const child = draw(new WebSGRectangle());
    const paint = vi.spyOn(child, updateOpacity);
    background.appendChild(child);
    group.update({ translation: [128, 32], visible: false });
    background.color = '#ff3344ff';
    group.update({ visible: true });
    expect(paint).not.toHaveBeenCalled();
    expect(Array.from(poster.div!.children)).toEqual([background.div]);
    expect(Array.from(background.div!.children)).toEqual([child.div]);
    group.update({ opacity: 0.5 });
    expect(paint).toHaveBeenCalledTimes(1);
    expect(alpha(child)).toBe(0.5);
    group.update({ translation: [256, 64] });
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('keeps opacity updates paint-only for normal and measured labels', () => {
    const group = draw(new WebSGGroup(), 0.5);
    for (const node of [new WebSGLabel(), new WebSGMeasuredLabel()]) {
      const label = draw(node, 0.25, group);
      const render = vi.spyOn(label, 'render');
      expect(alpha(label)).toBe(0.125);
      group.update({ opacity: 0.25 });
      expect(alpha(label)).toBe(0.0625);
      label.opacity = 0.5;
      expect(alpha(label)).toBe(0.125);
      expect(render).not.toHaveBeenCalled();
      group.update({ opacity: 0.5 });
    }
  });

  it('applies Rectangle clipping and effects to the correct surfaces, preserving insertion order', () => {
    const parent = draw(new WebSGRectangle(), 0.5);
    parent.clippingRect = [2, 4, 70, 100];
    parent.effect = new WebSGEffect();
    const first = draw(new WebSGRectangle(), 0.25, parent);
    const second = draw(new WebSGRectangle());
    parent.insertChild(second, 0);
    expect(parent.div!.style.clip).toBe('rect(4px, 72px, 104px, 2px)');
    expect(alpha(parent)).toBe(1);
    expect([alpha(first), alpha(second)]).toEqual([0.125, 0.5]);
    const layers = parent.div!.querySelectorAll<HTMLElement>('[data-rectangle-effect]');
    expect(layers).toHaveLength(2);
    for (const layer of layers) {
      expect(layer.style.opacity).toBe('0.5');
    }
    parent.effect = undefined;
    expect(Array.from(parent.div!.children)).toEqual([second.div, first.div]);
    expect(alpha(first)).toBe(0.125);
  });

  it('inherits the Poster node opacity even with a fully opaque placeholder', () => {
    const poster = draw(new WebSGPoster(), 0.25);
    poster.loadingBitmapUri = 'pkg:/loading.png';
    poster.loadingBitmapOpacity = 1;
    poster.loadStatus = SGImageLoadStatus.Loading;
    poster.render();
    const child = draw(new WebSGRectangle(), 0.5, poster);
    expect(alpha(child)).toBe(0.125);
  });

  it('keeps the Poster placeholder opacity distinct from the multiplier applied to its children', () => {
    const group = draw(new WebSGGroup(), 0.5);
    const poster = draw(new WebSGPoster(), 0.25, group);
    poster.loadingBitmapUri = 'pkg:/loading.png';
    poster.loadingBitmapOpacity = 0.75;
    poster.loadStatus = SGImageLoadStatus.Loading;
    poster.render();
    expect(alpha(poster)).toBe(0.375);
    const child = draw(new WebSGRectangle(), 0.5, poster);
    expect(alpha(poster)).toBe(1);
    expect(alpha(child)).toBe(0.0625);
    const content = poster.div!.firstElementChild as HTMLElement;
    expect(content.style.opacity).toBe('0.375');
    expect(content.style.backgroundImage).toContain('loading.png');
    poster.failedBitmapUri = 'pkg:/failed.png';
    poster.failedBitmapOpacity = 0.125;
    poster.loadStatus = SGImageLoadStatus.Failed;
    poster.render();
    expect(content.style.opacity).toBe('0.0625');
    expect(alpha(child)).toBe(0.0625);
  });
});
