import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppConfig, ViewFragmentCallbackType } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { CollectionViewLeftFadeEffectRigView } from './collection-view/CollectionViewLeftFadeEffectRig';
import { DebugTreeRigView } from './debug/DebugTreeRig';
import { CollectionViewFloatingFocusRigView } from './collection-view/CollectionViewFloatingFocusRig';
import { CollectionViewRowBugRigView } from './collection-view/CollectionViewRowBugRig';
import { NestedFocusRigView } from './focus/NestedFocusRig';
import { HosannaStyledLabelsRigViewView } from './views/HosannaStyledLabelsRigView';
import { AdvanceedAnimationRigView } from './animation/AdvanceedAnimationRig';
import { BoundsMeasurementsView } from './measurements/BoundsMeasurements';
import { LoadingSpinnerView } from '../controls/LoadingSpinner';
import { FragmentLayoutCacheRigView } from './views/FragmentLayoutCacheRig';
import { FragmentShapeFocusRigView } from './views/FragmentShapeFocusRig';
import { FragmentViewRigView } from './views/FragmentViewRig';
import appConfigJson from '../../../assets/meta/app.config.json';

const register = vi.fn();
const registerRow = vi.fn();

function registered(name: string) {
  const entry = register.mock.calls.find(([, key]) => key === name);
  if (!entry) throw new Error(`No handler for ${name}`);
  return entry[2];
}

beforeEach(() => {
  register.mockClear();
  registerRow.mockClear();
  vi.stubGlobal('CreateObject', vi.fn(() => ({ hasField: () => false })));
  const appConfig = new AppConfig();
  appConfig.setConfig(appConfigJson);
  prepareUITestEnv({
    __hs_container: {
      hosannaDevice: { expression: Expression.TV, resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' } },
      appConfig,
      rowCallbacksProvider: { registerRowCallback: registerRow },
      viewFragmentProvider: { registerViewFragmentCallback: register },
      measurementUtils: { getTextSize: () => ({ width: 60 }) },
      viewManager: { forceInvalidateViewState: vi.fn(), invalidateViewLayout: vi.fn(), reportError: vi.fn() },
      instancePool: { get: vi.fn((_key, ctor) => new ctor()), release: vi.fn(), getClassDefaults: vi.fn(() => ({})) },
      viewBuilder: { release: vi.fn() },
      notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
    },
  });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('rig view ownership', () => {
  it.each([
    ['nested focus', NestedFocusRigView],
    ['styled labels', HosannaStyledLabelsRigViewView],
    ['animation', AdvanceedAnimationRigView],
    ['bounds', BoundsMeasurementsView],
  ] as const)('keeps every child addressable in %s', (_name, View) => {
    const view = new View();
    const structs = view['getViews']();
    view['applyIdsToViewStructs'](structs, 'root');
    const { idList, mappedNextStructs } = view.getFlattenedStructsById(structs);
    expect(idList.length).toBeGreaterThan(2);
    expect(Object.keys(mappedNextStructs)).toHaveLength(idList.length);
  });

  it('routes the scroll buttons to their own container', () => {
    const view = new NestedFocusRigView();
    const structs = view['getViews']();
    view['applyIdsToViewStructs'](structs, 'root');
    const { mappedNextStructs } = view.getFlattenedStructsById(structs);
    const lookup = vi.spyOn(view, 'getSubView').mockReturnValue(undefined);
    for (const id of ['sc-1', 'sc-2']) {
      expect(mappedNextStructs[id].__viewClassName).toBe('ScrollContainerView');
      for (const action of ['scroll-up', 'scroll-down', 'reset-scroll']) {
        Reflect.get(mappedNextStructs[`${id}-${action}-button`].state, 'onClick')();
        expect(lookup).toHaveBeenLastCalledWith(id);
      }
    }
  });

  it('keeps the debug view as the receiver when the control invokes a detached click handler', () => {
    const view = new DebugTreeRigView();
    const handlers = { onPrintHSTree: vi.fn(), onPrintSGTree: vi.fn(), onPrintCVTree: vi.fn() };
    Object.assign(view, handlers);
    const structs = view['getViews']();
    view.applyIdsToViewStructs(structs, 'root');
    const { mappedNextStructs } = view.getFlattenedStructsById(structs);
    for (const entry of Object.values(mappedNextStructs)) {
      if (entry.__viewClassName !== 'ButtonView') continue;
      const click = Reflect.get(entry.state, 'onClick');
      click();
    }
    for (const handler of Object.values(handlers)) expect(handler.mock.contexts).toEqual([view]);
    view.release();
  });

  it('positions the fade using the effective offset and returns its rectangle to the releasing layout', () => {
    const view = new CollectionViewLeftFadeEffectRigView();
    const rectangle = { update(values: object) { Object.assign(this, values); } };
    vi.stubGlobal('CreateObject', () => rectangle);
    const appendChild = vi.fn();
    const layout = {
      onRowCellsPositioned: vi.fn(),
      onReleaseFinish: vi.fn(),
    };
    const mount = registerRow.mock.calls.find(([, name]) => name === 'addLeftFadeEffect')?.[2];
    mount({ id: 'row', layout, xOffset: 120, cellPadding: 20, headerHeight: 10, cellSize: [160, 90], overlaysContainer: { appendChild } }, { id: 'content' });
    expect(appendChild).toHaveBeenCalledWith(rectangle);
    layout.onRowCellsPositioned(0, 10);
    expect(rectangle).toMatchObject({ opacity: 0, translation: [0, 10] });
    layout.onRowCellsPositioned(150, 50);
    expect(rectangle).toMatchObject({ opacity: 0.4, translation: [0, 50] });
    layout.onRowCellsPositioned(400, 12);
    expect(rectangle).toMatchObject({ opacity: 0.8, translation: [0, 12] });
    rectangle.update({ width: 0 });
    layout.onRowCellsPositioned(0, 12);
    expect(rectangle).toMatchObject({ opacity: 0 });
    const release = vi.fn();
    layout.onReleaseFinish({ nodePool: { release } });
    expect(release).toHaveBeenCalledExactlyOnceWith(rectangle);
    view.release();
  });

  it('declares the framework spinner without scheduling work on the parent', () => {
    const view = new LoadingSpinnerView();
    for (const active of [true, false, true]) {
      view.active = active;
      const [spinner] = view['getViews']();
      expect(spinner.__viewClassName).toBe('SpinnerView');
      expect(spinner.state).toMatchObject({ active, width: 70, height: 70, imageUri: 'pkg:/assets/images/loading-spinner@res.png' });
    }
    expect(vi.getTimerCount()).toBe(0);
    view.release();
  });

  it('changes spacing once, two seconds from mount, even across declaration rebuilds', () => {
    const view = new CollectionViewFloatingFocusRigView();
    const spacing = () => Reflect.get(view['getViews']()[1].state, 'rowSpacing');
    expect(spacing()).toBe(320);
    expect(vi.getTimerCount()).toBe(0);
    view.viewPhase = ViewPhase.Mounted;
    vi.advanceTimersByTime(1500);
    expect(spacing()).toBe(320);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(500);
    expect(spacing()).toBe(20);
    expect(spacing()).toBe(20);
    expect(vi.getTimerCount()).toBe(0);
    view.release();
  });

  it('keeps a supplied heading until the spacing transition finishes', () => {
    const view = new CollectionViewFloatingFocusRigView();
    view.headerTitle = 'Custom spacing notice';
    const heading = () => Reflect.get(view['getViews']()[0].state, 'text');
    expect(heading()).toBe('Custom spacing notice');
    view.viewPhase = ViewPhase.Mounted;
    vi.advanceTimersByTime(2000);
    expect(heading()).toBe('');
    expect(view.headerTitle).toBe('');
    view.release();
  });

  it('cancels the spacing change on early release', () => {
    const view = new CollectionViewFloatingFocusRigView();
    view['getViews']();
    view.viewPhase = ViewPhase.Mounted;
    view['getViews']();
    view.release();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('runs ten toggles and stops on the original row set', () => {
    const view = new CollectionViewRowBugRigView();
    const reset = vi.spyOn(view['dataSource'], 'clear');
    view['rapidToggleStickyRow']();
    expect(reset).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2700);
    expect(reset).toHaveBeenCalledTimes(10);
    expect(view['dataSource'].getRowById('sticky-continue-watching')).toBeDefined();
    expect(vi.getTimerCount()).toBe(0);
    view.release();
  });

  it('cancels pending row work before release, including a restarted toggle', () => {
    const view = new CollectionViewRowBugRigView();
    const reset = vi.spyOn(view['dataSource'], 'clear');
    view['rapidToggleStickyRow']();
    view['rapidToggleStickyRow']();
    expect(vi.getTimerCount()).toBe(1);
    view.release();
    vi.advanceTimersByTime(2700);
    expect(reset).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replaces a pending toggle with one immediate toggle and no stale handle', () => {
    const view = new CollectionViewRowBugRigView();
    view['rapidToggleStickyRow']();
    view['rapidToggleStickyRow'](1);
    expect(vi.getTimerCount()).toBe(0);
    expect(view['toggleTimer']).toBeUndefined();
    view.release();
  });

  it('removes the final item and ends the repeated operation', () => {
    const view = new CollectionViewRowBugRigView();
    view['startAppendRemoveProcessForStickyRow']();
    vi.advanceTimersByTime(54_000);
    expect(view['dataSource'].getRowById('sticky-continue-watching')?.items).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    view.release();
  });

  it.each([0, 24000, 30000])('cancels the append, delay and removal stages at %i ms', elapsed => {
    const view = new CollectionViewRowBugRigView();
    view['startAppendRemoveProcessForStickyRow']();
    vi.advanceTimersByTime(elapsed);
    expect(vi.getTimerCount()).toBe(1);
    view.release();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels the empty-row check on release', () => {
    const view = new CollectionViewRowBugRigView();
    view['removeAllItemsFromStickyRow']();
    view.release();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('pooled fragment handlers', () => {
  beforeEach(() => {
    const provider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
    FragmentLayoutCacheRigView.registerCallbacks(provider);
    FragmentShapeFocusRigView.registerCallbacks(provider);
    FragmentViewRigView.registerCallbacks(provider);
  });

  it('delivers cached badge updates to the current cell owner and cancels the report on release', () => {
    const first = new FragmentLayoutCacheRigView();
    first['getViews']();
    const mounted = registered('layoutCacheBadgeMount');
    const measure = registered('layoutCacheBadgeWidth');
    first.release();
    const second = new FragmentLayoutCacheRigView();
    second['getViews']();
    const host = { row: { parent: { viewOwner: second } } };
    const fragment = { id: 'badge' };
    mounted(host, fragment, { slot: 'left' });
    mounted(host, fragment, { slot: 'right' });
    expect(second['fragments'].left).toBe(fragment);
    expect(first['fragments'].left).toBeUndefined();
    expect(measure({ duration: '0:30' })).toBe(76);
    expect(vi.getTimerCount()).toBe(1);
    second.release();
    expect(vi.getTimerCount()).toBe(0);
    expect(second['fragments'].left).toBeUndefined();
  });

  it('uses the current fragment view owner on remount', () => {
    const first = new FragmentShapeFocusRigView();
    first['getViews']();
    const mount = registered('fragmentShapeFocusMount');
    first.release();
    const second = new FragmentShapeFocusRigView();
    second['getViews']();
    const fragment = { id: 'preview' };
    mount({ viewOwner: second }, fragment);
    expect(second['fragment']).toBe(fragment);
    expect(first['fragment']).toBeUndefined();
    second.release();
    expect(vi.getTimerCount()).toBe(0);
    expect(second['fragment']).toBeUndefined();
  });

  it('routes a cached callback to the new counter owner', () => {
    const first = new FragmentViewRigView();
    const mount = registered('fragmentViewRigMount');
    first.release();
    const second = new FragmentViewRigView();
    mount({ viewOwner: second }, { id: 'reused' });
    expect(second['mountCount']).toBe(1);
    expect(register.mock.calls.filter(([type, name]) => type === ViewFragmentCallbackType.OnMount && name === 'fragmentViewRigMount')).toHaveLength(1);
    second.release();
  });
});
