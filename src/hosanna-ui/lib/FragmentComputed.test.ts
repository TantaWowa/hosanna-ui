/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  applyFragmentComputed,
  evaluateFragmentComputed,
  fragmentDataMapReferencesFocus,
} from './FragmentComputed';
import { ComputedFunctionName, ConstraintFunctionName, ConstraintProperty, IViewFragment } from '../views/lib/AppConfig';
import { ViewStatus } from '../hosanna-api';

function createFragment(computed: IViewFragment['dataMap']['computed'], viewMap: IViewFragment['dataMap']['view'] = {}): IViewFragment {
  const title = {
    id: 'title',
    update: vi.fn(),
  };
  const root = {
    id: 'root',
    update: vi.fn(),
  };
  return {
    id: 'fragment',
    styleKey: 'cells.test',
    view: root as unknown as IViewFragment['view'],
    viewStatus: ViewStatus.Normal,
    dataMap: { view: viewMap, data: {}, fn: {}, computed },
    dataMapViewsById: { title: title as unknown as IViewFragment['view'] },
    viewsById: { title: title as unknown as IViewFragment['view'], root: root as unknown as IViewFragment['view'] },
    $supportsDataMap: true,
  };
}

describe('FragmentComputed', () => {
  it('applies computed translation axes as one vector and preserves the other axis', () => {
    const fragment = createFragment([
      { name: 'footerY', fn: ComputedFunctionName.Subtract, args: ['cell.height', 40] },
    ], { title: { 'translation.1': 'computed.footerY' } });
    fragment.viewsById.title.translation = [12, 5];
    applyFragmentComputed(fragment, {}, { cellWidth: 343, cellHeight: 241, viewStatus: ViewStatus.Normal });
    expect(fragment.viewsById.title.update).toHaveBeenCalledWith({ translation: [12, 201] }, true);
  });

  it('evaluates every function on the happy path', () => {
    const values = evaluateFragmentComputed([
      { name: 'sum', fn: ComputedFunctionName.Add, args: [2, 3, 4] },
      { name: 'diff', fn: ComputedFunctionName.Subtract, args: ['computed.sum', 5] },
      { name: 'product', fn: ComputedFunctionName.Multiply, args: ['computed.diff', 2] },
      { name: 'quotient', fn: ComputedFunctionName.Divide, args: ['computed.product', 4] },
      { name: 'minValue', fn: ComputedFunctionName.Min, args: [9, 'computed.quotient', 7] },
      { name: 'maxValue', fn: ComputedFunctionName.Max, args: [1, 'computed.minValue', 6] },
      { name: 'clamped', fn: ComputedFunctionName.Clamp, args: ['computed.maxValue', 0, 5] },
      { name: 'isFive', fn: ComputedFunctionName.Compare, args: ['computed.clamped', 'eq', 5] },
      { name: 'selected', fn: ComputedFunctionName.Select, args: ['computed.isFive', 'yes', 'no'] },
    ]);

    expect(values).toEqual({
      sum: 9,
      diff: 4,
      product: 8,
      quotient: 2,
      minValue: 2,
      maxValue: 6,
      clamped: 5,
      isFive: true,
      selected: 'yes',
    });
  });

  it('resolves data, cell, and focus refs', () => {
    const values = evaluateFragmentComputed([
      { name: 'base', fn: ComputedFunctionName.Add, args: ['data.metrics.offset', 4] },
      { name: 'width', fn: ComputedFunctionName.Add, args: ['cell.width', 'computed.base'] },
      { name: 'focusedWidth', fn: ComputedFunctionName.Select, args: ['focus', 'computed.width', 0] },
    ], { metrics: { offset: 6 } }, createFragment([]), { cellWidth: 100, cellHeight: 50, viewStatus: ViewStatus.Focused });

    expect(values).toEqual({ base: 10, width: 110, focusedWidth: 110 });
  });

  it('resolves screen and safeArea refs from the shared deviceLayout object', () => {
    const resolve = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'deviceLayout') {
        return {
          designWidth: 393,
          designHeight: 852,
          safeAreaTop: 24,
          safeAreaRight: 0,
          safeAreaBottom: 34,
          safeAreaLeft: 12,
          safeAreaInsets: { top: 24, right: 0, bottom: 34, left: 12 },
        };
      }
      if (key === 'hosannaDevice') {
        throw new Error('FragmentComputed should use deviceLayout first');
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    const values = evaluateFragmentComputed([
      { name: 'screenWidth', fn: ComputedFunctionName.Add, args: ['screen.width', 0] },
      { name: 'screenHeight', fn: ComputedFunctionName.Add, args: ['screen.height', 0] },
      { name: 'safeInsetSum', fn: ComputedFunctionName.Add, args: ['safeArea.insets.top', 'safeArea.insets.bottom', 'safeArea.insets.left'] },
    ]);

    expect(values).toEqual({
      screenWidth: 393,
      screenHeight: 852,
      safeInsetSum: 70,
    });
    resolve.mockRestore();
  });

  it('applies exact computed view map values to fragment nodes', () => {
    const fragment = createFragment([
      { name: 'lineCount', fn: ComputedFunctionName.Select, args: [true, 2, 1] },
    ], {
      title: { maxLines: 'computed.lineCount', text: 'data.title' },
    });

    const values = applyFragmentComputed(fragment, {});

    expect(values).toEqual({ lineCount: 2 });
    expect(fragment.dataMapViewsById?.title.update).toHaveBeenCalledWith({ maxLines: 2 }, true);
  });

  it('applies shapeStyleKey computed updates as ordinary node updates', () => {
    const fragment = createFragment([
      { name: 'styleKey', fn: ComputedFunctionName.Select, args: [true, 'shapeFocused', 'shapeBase'] },
    ], {
      title: { shapeStyleKey: 'computed.styleKey' },
    });
    const node = fragment.dataMapViewsById!.title;

    applyFragmentComputed(fragment, {});

    expect(node.update).toHaveBeenCalledWith({ shapeStyleKey: 'shapeFocused' }, true);
  });

  it('hard-fails duplicate names, forward refs, bad arity/type, missing data, divide by zero, and geometry refs', () => {
    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: [1, 1] },
      { name: 'x', fn: ComputedFunctionName.Add, args: [1, 1] },
    ])).toThrow(/Duplicate/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: ['computed.y', 1] },
    ])).toThrow(/declared after/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Clamp, args: [1, 2] },
    ])).toThrow(/expects 3 args/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: ['title', 1] },
    ])).toThrow(/numeric/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: ['data.missing', 1] },
    ], {})).toThrow(/could not be resolved/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Divide, args: [1, 0] },
    ])).toThrow(/divide by zero/);

    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: ['poster.right', 1] },
    ])).toThrow(/view geometry/);
  });
});

describe('fragmentDataMapReferencesFocus', () => {
  const emptyMapFields = { view: {}, data: {}, fn: {} };

  it('returns false when computed and constraints do not reference focus', () => {
    expect(
      fragmentDataMapReferencesFocus({
        ...emptyMapFields,
        computed: [{ name: 'w', fn: ComputedFunctionName.Add, args: ['cell.width', 4] }],
        constraints: [
          {
            viewId: 'title',
            property: ConstraintProperty.X,
            fn: ConstraintFunctionName.Pin,
            args: ['poster', 'left', 'right', 8],
          },
        ],
      }),
    ).toBe(false);
  });

  it('returns true when a computed variable uses the focus ref', () => {
    expect(
      fragmentDataMapReferencesFocus({
        ...emptyMapFields,
        computed: [{ name: 'x', fn: ComputedFunctionName.Select, args: ['focus', 1, 0] }],
      }),
    ).toBe(true);
  });

  it('returns true when a transitive computed chain depends on focus', () => {
    expect(
      fragmentDataMapReferencesFocus({
        ...emptyMapFields,
        computed: [
          { name: 'a', fn: ComputedFunctionName.Select, args: ['focus', 1, 0] },
          { name: 'b', fn: ComputedFunctionName.Add, args: ['computed.a', 2] },
        ],
      }),
    ).toBe(true);
  });

  it('returns true when a constraint numeric arg uses a focus-dependent computed ref', () => {
    expect(
      fragmentDataMapReferencesFocus({
        ...emptyMapFields,
        computed: [{ name: 'm', fn: ComputedFunctionName.Select, args: ['focus', 12, 0] }],
        constraints: [
          {
            viewId: 'title',
            property: ConstraintProperty.X,
            fn: ConstraintFunctionName.Pin,
            args: ['poster', 'left', 'right', 'computed.m'],
          },
        ],
      }),
    ).toBe(true);
  });

  it('rechecks in-place changes without deriving focus from a missing computed variable', () => {
    const map = {
      ...emptyMapFields,
      computed: [{ name: 'm', fn: ComputedFunctionName.Select, args: ['data.enabled', 12, 0] }],
      constraints: [
        { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 'computed.m'] },
      ],
    };
    expect(fragmentDataMapReferencesFocus(map)).toBe(false);
    map.computed[0].args[0] = 'focus';
    expect(fragmentDataMapReferencesFocus(map)).toBe(true);
    map.computed.length = 0;
    expect(fragmentDataMapReferencesFocus(map)).toBe(false);
  });

  it('throws a deterministic error for cyclic computed dependencies', () => {
    expect(() => fragmentDataMapReferencesFocus({
      ...emptyMapFields,
      computed: [
        { name: 'a', fn: ComputedFunctionName.Add, args: ['computed.b', 1] },
        { name: 'b', fn: ComputedFunctionName.Add, args: ['computed.a', 1] },
      ],
    })).toThrow(/Cyclic computed variable dependency/);
  });
});

describe('keyboard computed references', () => {
  function setContainer(container: Record<string, unknown> | undefined): void {
    const g = globalThis as Record<string, unknown>;
    const existingGetGlobalAA = g.GetGlobalAA as (() => Record<string, unknown>) | undefined;
    if (!existingGetGlobalAA) {
      const aa: Record<string, unknown> = {};
      g.GetGlobalAA = () => aa;
    }
    const aa = (g.GetGlobalAA as () => Record<string, unknown>)();
    aa.__hs_container = container;
  }

  it('resolves keyboard refs to 0 when no service is registered', () => {
    setContainer({});
    const values = evaluateFragmentComputed([
      { name: 'h', fn: ComputedFunctionName.Add, args: ['keyboard.height', 0] },
      { name: 'b', fn: ComputedFunctionName.Add, args: ['keyboard.insets.bottom', 0] },
      { name: 'v', fn: ComputedFunctionName.Add, args: ['keyboard.visible', 0] },
    ]);
    expect(values.h).toBe(0);
    expect(values.b).toBe(0);
    expect(values.v).toBe(0);
  });

  it('resolves keyboard refs from the registered service state', () => {
    setContainer({
      keyboardInsetsService: {
        state: { visible: true, height: 260, insets: { bottom: 260 } },
      },
    });
    const values = evaluateFragmentComputed([
      { name: 'h', fn: ComputedFunctionName.Add, args: ['keyboard.height', 0] },
      { name: 'b', fn: ComputedFunctionName.Add, args: ['keyboard.insets.bottom', 0] },
      { name: 'v', fn: ComputedFunctionName.Multiply, args: ['keyboard.visible', 5] },
    ]);
    expect(values.h).toBe(260);
    expect(values.b).toBe(260);
    expect(values.v).toBe(5);
    setContainer({});
  });

  it('rejects unknown keyboard refs', () => {
    setContainer({});
    expect(() => evaluateFragmentComputed([
      { name: 'x', fn: ComputedFunctionName.Add, args: ['keyboard.insets.top', 1] },
    ])).toThrow(/Unknown computed reference/);
  });
});
