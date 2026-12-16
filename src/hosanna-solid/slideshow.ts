import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { createMemo, createSignal, untrack, withContext } from '@hs-src/hosanna-solid/solid';
import { createUniqueId, hsView } from '@hs-src/hosanna-solid/bindings';
import { hsInvoke, type Child, type Component, type Props } from '@hs-src/hosanna-solid/properties';
import { onPress, useFocusable } from '@hs-src/hosanna-solid/navigation';

export const DefaultChevrons = 'chevrons';
export const DefaultDotIndicator = 'dots';

interface Slides extends Props {
  slideCount: number;
  slideWidth: number;
  slideHeight: number;
  margin?: number;
  windowSize?: number;
}

interface PooledSlides extends Slides {
  items: unknown[];
  templates: Record<string, Component>;
  poolSize: Record<string, number>;
}

interface StripState {
  config: Slides;
  get: () => number;
  go: (index: number) => void;
  pitch: number;
}

function renderSlide(state: StripState, index: number) {
  const options = state.config;
  const current = state.get;
  const move = state.go;
  const slideFocusId = {};
  return hsInvoke(options.renderSlide, [{
    index, width: options.slideWidth, height: options.slideHeight, slideFocusId,
    focused: () => current() === index, goTo: () => move(index),
  }]);
}

function eagerItem(state: StripState, index: number, lazy: boolean) {
  const current = state.get;
  const content = () => renderSlide(state, index);
  return hsView('Group', { translation: [state.pitch * index, 0] }, undefined, () => {
    if (!lazy) return content();
    return hsView('Show', {}, {
      when: () => Math.abs(current() - index) <= (state.config.windowSize ?? 1),
    }, () => withContext('slideWindow', true, content));
  });
}

function poolItem(state: StripState, slot: number, size: number, template: Component) {
  const current = state.get;
  const config = state.config as PooledSlides;
  // A fixed set of slots rotates around the active index. Keep the previous slide visible during motion.
  const position = createMemo(() => {
    const first = Math.max(0, Math.min(config.slideCount - size, current() - 1));
    return first + ((slot - (first % size) + size) % size);
  });
  return hsView('Group', {}, { translation: () => [position() * state.pitch, 0] }, () =>
    hsView(template, {
      width: config.slideWidth, height: config.slideHeight, focused: () => position() === current(),
    }, { index: position, item: () => config.items[position()] }));
}

function createStrip(state: StripState, mode: string) {
  const config = state.config;
  const current = state.get;
  const go = state.go;
  const nodes: Child[] = [];
  if (mode !== 'eager') {
    useFocusable({ focusId: config.focusId, onKey: {
      left: onPress(() => go(current() - 1)),
      right: onPress(() => go(current() + 1)),
    } });
  }
  if (mode === 'pooled') {
    const pool = config as PooledSlides;
    const key = hsInvoke<string>(pool.getTemplateId, [pool.items[0], 0]);
    const count = Math.min(pool.poolSize[key], pool.slideCount);
    const template = pool.templates[key];
    for (let i = 0; i < count; i++) nodes.push(poolItem(state, i, count, template));
  } else {
    for (let i = 0; i < config.slideCount; i++) nodes.push(eagerItem(state, i, mode === 'virtual'));
  }
  const strip = hsView('Group', { id: createUniqueId() }, undefined, () => nodes) as ISGNNode;
  const tween = hsView('Tween', { targetNode: strip, axis: 'x', duration: 0.25, easeFunction: 'outCubic' },
    { targetValue: () => -current() * state.pitch });
  return [strip, tween];
}

function dot(state: StripState, index: number) {
  const current = state.get;
  const x = (state.config.slideWidth - state.config.slideCount * 24) / 2 + index * 24;
  return hsView('Rectangle', { translation: [x, state.config.slideHeight + 36], width: 13, height: 8 },
    { color: () => current() === index ? '0xFFFFFFFF' : '0x555555FF' });
}

function carousel(state: StripState, mode: string) {
  const config = state.config;
  const current = state.get;
  const count = config.slideCount;
  return hsView('Group', { translation: config.translation }, undefined, () => {
    const controls = [];
    if (mode === 'eager') {
      controls.push(hsView('FocusBoundary', { focusId: config.focusId, navigation: 'horizontal' },
        undefined, () => createStrip(state, mode)));
    } else controls.push(createStrip(state, mode));
    if (config.dots) {
      for (let i = 0; i < count; i++) controls.push(dot(state, i));
    }
    if (config.chevrons) {
      const y = config.slideHeight / 2 - 32;
      controls.push(hsView('Label', { translation: [-64, y], text: '‹', font: 'font:ExtraLargeSystemFont' },
        { visible: () => current() > 0 }));
      controls.push(hsView('Label', { translation: [config.slideWidth + 32, y], text: '›', font: 'font:ExtraLargeSystemFont' },
        { visible: () => current() < count - 1 }));
    }
    return controls;
  });
}

function slideshow(config: Slides, mode: string) {
  const [get, write] = createSignal(0);
  const go = (index: number) => write(Math.max(0, Math.min(config.slideCount - 1, index)));
  const state = { config, get, go, pitch: config.slideWidth + (config.margin ?? 0) };
  const element = () => untrack(() => carousel(state, mode));
  return { element, goTo: go, index: get };
}

export function createSlideshow(config: Slides) {
  return slideshow(config, 'eager');
}

export function createPooledSlideshow(config: PooledSlides) {
  return slideshow(config, 'pooled');
}

export function createVirtualSlideshow(config: Slides) {
  return slideshow(config, 'virtual');
}
