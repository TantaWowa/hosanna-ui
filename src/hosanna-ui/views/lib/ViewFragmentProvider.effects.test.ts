import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { AppConfig, ConstraintFunctionName, ConstraintProperty } from './AppConfig';
import { ViewFragmentProvider } from './ViewFragmentProvider';
import { ViewStatus } from '../../hosanna-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { applyDataMap } from '../../lib/FragmentUtils';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { WebSGPoster } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGPoster';
import { applyFragmentConstraints, applyFragmentConstraintsWithLayoutCache } from '../../lib/FragmentConstraints';
import { WebSGEffect } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGEffect';

const testDocument = globalThis.document;
let appConfig: AppConfig;
let provider: ViewFragmentProvider;
beforeEach(() => {
  const device = { resolutionInfo: { scale: 1, width: 1920, height: 1080, suffix: 'fhd' } };
  appConfig = new AppConfig();
  prepareUITestEnv({
    __hs_container: {
      appConfig,
      hosannaDevice: device,
      fontManager: { getFontWithKey: vi.fn(), getSimpleLabelFontInfoWithKey: vi.fn() },
    },
  });
  globalThis.document = testDocument;
  vi.stubGlobal('CreateObject', (_type: string, name: string) => {
    if (name.toLowerCase() === 'poster') return new WebSGPoster();
    if (name.toLowerCase() === 'effect') return new WebSGEffect();
    return new WebSGGroup();
  });
  provider = new ViewFragmentProvider();
  appConfig.setConfig({ theme: { effects: {
    rounded: { borderRadius: [40] }, focus: { borderRadius: [12,64,24,48], borderWidth: 8 },
  } }, cells: { effects: { $supportsDataMap: true, views: {
    base: [{ id: 'poster', subType: 'Poster', width: 300, height: 170, effectStyleKey: 'rounded', uri: '${data.uri}' }],
    normal: { poster: { effectStyleKey: 'rounded' } },
    focused: { poster: { effectStyleKey: 'focus' } },
    selected: { poster: { effectStyleKey: '' } },
  } } } });
});
afterEach(() => vi.unstubAllGlobals());

it('prepares each cell before binding artwork and resets focus when a pooled cell is reused', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const node = cell.viewsById.poster as WebSGPoster;
  expect(node.shaderCompatible).toBe(true);
  expect(node.effect?.borderRadius).toEqual([40]);
  applyDataMap(cell, { uri: '/first.png' });
  expect(node.uri).toBe('/first.png');
  const effect = node.effect;
  provider.applyViewStatus(cell, ViewStatus.Focused);
  expect(node.effect?.borderWidth).toBe(8);
  provider.releaseFragment(cell);
  const reused = provider.getViewFragmentByStyleKey('cells.effects');
  expect(reused).toBe(cell);
  provider.applyViewStatus(reused, ViewStatus.Normal);
  applyDataMap(reused, { uri: '/second.png' });
  expect(node.uri).toBe('/second.png');
  expect(node.effect).toBe(effect);
  expect(node.effect?.borderWidth).toBe(0);
  expect(node.effect?.borderRadius).toEqual([40]);
  provider.applyViewStatus(reused, ViewStatus.Selected);
  expect(node.effect).toBeUndefined();
});

it('gives simultaneously visible cells independent mutable Effect nodes', () => {
  const first = provider.getViewFragmentByStyleKey('cells.effects');
  const second = provider.getViewFragmentByStyleKey('cells.effects');
  const firstPoster = first.viewsById.poster as WebSGPoster;
  const secondPoster = second.viewsById.poster as WebSGPoster;
  expect(firstPoster.effect).not.toBe(secondPoster.effect);
  provider.applyViewStatus(first, ViewStatus.Focused);
  expect(firstPoster.effect?.borderWidth).toBe(8);
  expect(secondPoster.effect?.borderWidth).toBe(0);
});


it('clears an absent optional Effect binding when a pooled cell is rebound', () => {
  appConfig.setConfig({ theme: { effects: { rounded: { borderRadius: [40] } } }, cells: { optional: {
    $supportsDataMap: true, views: {
      base: [{ id: 'poster', subType: 'Poster', effectStyleKey: '${data.effectStyleKey}', uri: '${data.uri}' }],
      normal: {},
    },
  } } });
  const cell = provider.getViewFragmentByStyleKey('cells.optional');
  const poster = cell.viewsById.poster as WebSGPoster;
  applyDataMap(cell, { effectStyleKey: 'rounded', uri: '/first.png' });
  expect(poster.effect?.borderRadius).toEqual([40]);
  provider.releaseFragment(cell);
  const reused = provider.getViewFragmentByStyleKey('cells.optional');
  applyDataMap(reused, { uri: '/second.png' });
  expect(poster.effect).toBeUndefined();
  expect(poster.uri).toBe('/second.png');
  expect(reused.refreshEffectStyles).toBeUndefined();
});

function configurePillCell(): void {
  appConfig.setConfig({ theme: {
    shapes: { pill: { cornerRadius: 'pill' } },
    effects: { pill: { shapeStyleKey: 'pill' } },
  }, cells: { pill: { $supportsDataMap: true, views: {
    base: [{ id: 'poster', subType: 'Poster', effectStyleKey: 'pill', width: '${data.width}', height: '${data.height}', uri: '${data.uri}' }],
    normal: {},
    focused: { poster: { effectStyleKey: 'pill', width: 200, height: 80, uri: '/focused.png' } },
    selected: { poster: { height: 20 } },
  } } } });
}

it('resolves shape-linked radii after data and status dimensions, including pooled reuse', () => {
  configurePillCell();
  const cell = provider.getViewFragmentByStyleKey('cells.pill');
  const poster = cell.viewsById.poster as WebSGPoster;
  expect(poster.shaderCompatible).toBe(true);
  applyDataMap(cell, { width: 160, height: 40, uri: '/first.png' });
  expect(poster.effect?.borderRadius).toEqual([20, 20, 20, 20]);
  provider.applyViewStatus(cell, ViewStatus.Focused);
  expect(poster.effect?.borderRadius).toEqual([40, 40, 40, 40]);
  provider.applyViewStatus(cell, ViewStatus.Selected);
  expect(poster.effect?.borderRadius).toEqual([10, 10, 10, 10]);
  provider.releaseFragment(cell);
  const reused = provider.getViewFragmentByStyleKey('cells.pill');
  applyDataMap(reused, { width: 96, height: 96, uri: '/second.png' });
  expect(reused).toBe(cell);
  expect(poster.effect?.borderRadius).toEqual([48, 48, 48, 48]);
});

it('refreshes shape-linked radii after constraints and cached geometry replay', () => {
  configurePillCell();
  const first = provider.getViewFragmentByStyleKey('cells.pill');
  const second = provider.getViewFragmentByStyleKey('cells.pill');
  first.dataMap.constraints = [
    { viewId: 'poster', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
    { viewId: 'poster', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
  ];
  second.dataMap.constraints = first.dataMap.constraints;
  applyFragmentConstraints(first, { cellWidth: 180, cellHeight: 60 });
  expect((first.viewsById.poster as WebSGPoster).effect?.borderRadius).toEqual([30, 30, 30, 30]);
  const context = { cellWidth: 200, cellHeight: 80 };
  expect(applyFragmentConstraintsWithLayoutCache(first, context, 'effect-pill-geometry')).toBe(false);
  expect(applyFragmentConstraintsWithLayoutCache(second, context, 'effect-pill-geometry')).toBe(true);
  expect((second.viewsById.poster as WebSGPoster).effect?.borderRadius).toEqual([40, 40, 40, 40]);
});

it('keeps applyEffectStyle isolated across multi-instance fragments sharing styleJson.id', () => {
  appConfig.setConfig({ theme: { effects: { rounded: { borderRadius: [40] } } }, cells: { sharedId: {
    id: 'shared-cell',
    $supportsDataMap: true, views: {
      base: [{ id: 'poster', subType: 'Poster', effectStyleKey: '${data.effectStyleKey}', uri: '${data.uri}' }],
      normal: {},
    },
  } } });
  const first = provider.getViewFragmentByStyleKey('cells.sharedId');
  const second = provider.getViewFragmentByStyleKey('cells.sharedId');
  expect(first.id).toBe('shared-cell');
  expect(second.id).toBe('shared-cell');
  applyDataMap(first, { effectStyleKey: 'rounded', uri: '/first.png' });
  expect(first.refreshEffectStyles).toBeDefined();
  expect(second.refreshEffectStyles).toBeUndefined();
});

it('skips unchanged fragment effect writes and reapplies after a theme change or explicit refresh', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  applyDataMap(cell, { uri: '/first.png' });
  const effect = poster.effect!;
  const write = vi.spyOn(effect, 'setFields');
  applyDataMap(cell, { uri: '/second.png' });
  expect(poster.uri).toBe('/second.png');
  expect(write).not.toHaveBeenCalled();

  appConfig.set('theme', { effects: { rounded: { borderRadius: [18] } } }, false);
  applyDataMap(cell, { uri: '/third.png' });
  expect(effect.borderRadius).toEqual([18]);
  effect.borderWidth = 6;
  cell.refreshEffectStyles?.();
  expect(effect.borderWidth).toBe(0);
});

it('restores an effect after replacement, removal, or a shader compatibility reset', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  const bind = () => applyDataMap(cell, { uri: '/image.png' });
  bind();
  poster.effect = new WebSGEffect();
  bind();
  expect(poster.effect.borderRadius).toEqual([40]);
  poster.effect = undefined;
  bind();
  expect((cell.viewsById.poster as WebSGPoster).effect?.borderRadius).toEqual([40]);
  poster.shaderCompatible = false;
  bind();
  expect(poster.shaderCompatible).toBe(true);
  expect(poster.uri).toBe('/image.png');
});

it('invalidates the cached effect for branch updates without a global layout reset', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  applyDataMap(cell, { uri: '/first.png' });
  appConfig.updateBranch('theme.effects.rounded', { borderRadius: [9] }, { merge: false });
  applyDataMap(cell, { uri: '/second.png' });
  expect(poster.effect?.borderRadius).toEqual([9]);
});

it('recomputes shape styles when the shape changes at the same dimensions', () => {
  configurePillCell();
  const cell = provider.getViewFragmentByStyleKey('cells.pill');
  const poster = cell.viewsById.poster as WebSGPoster;
  const data = { width: 120, height: 60, uri: '/same.png' };
  applyDataMap(cell, data);
  expect(poster.effect?.borderRadius).toEqual([30, 30, 30, 30]);
  appConfig.updateBranch('theme.shapes.pill', { cornerRadius: 7 });
  applyDataMap(cell, data);
  expect(poster.effect?.borderRadius).toEqual([7, 7, 7, 7]);
});

it('retries a rejected effect write on the next binding with the same style generation', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  applyDataMap(cell, { uri: '/first.png' });
  appConfig.updateBranch('theme.effects.rounded', { borderRadius: [21] });
  vi.spyOn(poster.effect!, 'setFields').mockReturnValueOnce(false);
  applyDataMap(cell, { uri: '/second.png' });
  expect(poster.effect?.borderRadius).toEqual([40]);
  applyDataMap(cell, { uri: '/third.png' });
  expect(poster.effect?.borderRadius).toEqual([21]);
});

it('restores fields edited in place before the same effect is reused by another item', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  applyDataMap(cell, { uri: '/first.png' });
  const effect = poster.effect!;
  effect.borderWidth = 9;
  effect.gradientStops = [0.2, 0.8];
  provider.releaseFragment(cell);
  const reused = provider.getViewFragmentByStyleKey('cells.effects');
  expect(reused).toBe(cell);
  applyDataMap(reused, { uri: '/second.png' });
  expect(poster.effect).toBe(effect);
  expect(effect.borderWidth).toBe(0);
  expect(effect.gradientStops).toEqual([]);
});

it('uses the generation that supplied the style when an observer resolves a new theme during a write', () => {
  const cell = provider.getViewFragmentByStyleKey('cells.effects');
  const poster = cell.viewsById.poster as WebSGPoster;
  const effect = poster.effect!;
  appConfig.updateBranch('theme.effects.rounded', { borderRadius: [14] });
  const stop = (effect as WebSGEffect).addOnChangeCallback(() => {
    appConfig.updateBranch('theme.effects.rounded', { borderRadius: [23] });
    appConfig.get('theme.effects.rounded');
  });
  applyDataMap(cell, { uri: '/first.png' });
  stop();
  expect(effect.borderRadius).toEqual([14]);
  applyDataMap(cell, { uri: '/second.png' });
  expect(effect.borderRadius).toEqual([23]);
});
