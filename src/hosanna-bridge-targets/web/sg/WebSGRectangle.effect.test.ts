import { expect, it } from 'vitest';
import { WebSGEffect } from './WebSGEffect';
import { WebSGRectangle } from './WebSGRectangle';
import { WebSGGroup } from './WebSGGroup';
import { SGGradientStyle } from '../../common/sg-api';

it('rounds only the rectangle, updates effects, and removes the old subscription', () => {
  const rectangle = new WebSGRectangle();
  rectangle.width = 300;
  rectangle.height = 170;
  rectangle.render();
  const child = new WebSGGroup();
  rectangle.appendChild(child);
  const effect = new WebSGEffect();
  effect.borderRadius = [40];
  rectangle.effect = effect;
  rectangle.render();
  const content = rectangle.div!.querySelector<HTMLElement>('[data-rectangle-effect="content"]')!;
  expect(content.style.borderRadius).toBe('40px 40px 40px 40px');
  expect(content.contains(child.div)).toBe(false);
  expect(rectangle.div!.style.overflow).not.toBe('hidden');
  effect.borderRadius = [12, 64, 24, 48];
  expect(content.style.borderRadius).toBe('12px 64px 24px 48px');
  rectangle.effect = undefined;
  rectangle.render();
  effect.borderRadius = [90];
  expect(rectangle.div!.querySelector('[data-rectangle-effect]')).toBeNull();
  expect(rectangle.div!.contains(child.div)).toBe(true);
  rectangle.unmount();
});

it('keeps translucent gradient borders independent and transforms around the SceneGraph origin', () => {
  const rectangle = new WebSGRectangle();
  rectangle.width = 420;
  rectangle.height = 260;
  rectangle.scale = [1.2, 0.8];
  rectangle.scaleRotateCenter = [10, 20];
  rectangle.rotation = Math.PI / 2;
  const effect = new WebSGEffect();
  effect.borderWidth = 12;
  effect.borderColor = '#F5C542CC';
  effect.gradientStyle = SGGradientStyle.Linear;
  effect.gradientColors = ['#FF006620', '#0088FFFF'];
  effect.gradientFillBorder = true;
  rectangle.effect = effect;
  rectangle.render();
  const border = rectangle.div!.querySelector<HTMLElement>('[data-rectangle-effect="border"]')!;
  expect(border.style.backgroundColor).toBe('transparent');
  expect(rectangle.div!.style.transformOrigin).toBe('10px 20px');
  expect(rectangle.div!.style.transform).toBe('rotate(-90deg) scale(1.2, 0.8)');
  effect.gradientFillBorder = false;
  expect(border.style.backgroundColor).toBe('rgba(245, 197, 66, 0.8)');
  rectangle.unmount();
});


it('preserves logical child order when inserting and reordering with an Effect attached', () => {
  const rectangle = new WebSGRectangle();
  rectangle.render();
  const first = new WebSGGroup();
  const second = new WebSGGroup();
  rectangle.appendChild(first);
  rectangle.effect = new WebSGEffect();
  rectangle.insertChild(second, 0);
  const children = rectangle.div!.querySelector(`#childrenDiv-${rectangle._hid}`)!;
  expect(Array.from(children.children)).toEqual([second.div, first.div]);
  expect(rectangle.div!.lastElementChild).toBe(children);
  rectangle.removeChild(first);
  rectangle.insertChild(first, 0);
  expect(Array.from(children.children)).toEqual([first.div, second.div]);
  rectangle.effect = undefined;
  expect(Array.from(rectangle.div!.children)).toEqual([first.div, second.div]);
  rectangle.effect = new WebSGEffect();
  expect(Array.from(rectangle.div!.lastElementChild!.children)).toEqual([first.div, second.div]);
  rectangle.unmount();
});
