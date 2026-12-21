import { describe, expect, it, vi } from 'vitest';
import {
  arraysEqual,
  createInlineConstraintExpression,
  deepEqual,
  parseConstraintArg,
  splitConstraintArgs,
} from './utils';

type DeepEqualValue = Parameters<typeof deepEqual>[0];

function asDeepEqualValue(value: unknown): DeepEqualValue {
  return value as DeepEqualValue;
}

describe('deepEqual', () => {
  it('handles identical and different primitive or null values', () => {
    expect(deepEqual(asDeepEqualValue(7), asDeepEqualValue(7))).toBe(true);
    expect(deepEqual(asDeepEqualValue(7), asDeepEqualValue('7'))).toBe(false);
    expect(deepEqual(asDeepEqualValue(null), asDeepEqualValue(null))).toBe(true);
    expect(deepEqual(asDeepEqualValue(null), asDeepEqualValue({}))).toBe(false);
  });

  it('compares own enumerable keys independently of insertion order', () => {
    expect(deepEqual(
      asDeepEqualValue({ first: 1, second: { value: 2 } }),
      asDeepEqualValue({ second: { value: 2 }, first: 1 })
    )).toBe(true);
    expect(deepEqual(
      asDeepEqualValue({ first: 1, second: undefined }),
      asDeepEqualValue({ first: 1, third: undefined })
    )).toBe(false);
  });

  it('distinguishes a missing key from an own key containing undefined', () => {
    expect(deepEqual(
      asDeepEqualValue({ value: undefined }),
      asDeepEqualValue({})
    )).toBe(false);
  });

  it('handles prototype-sensitive own key names without inherited-key collisions', () => {
    const left = {
      ['__proto__']: { value: 1 },
      constructor: 'constructor',
      toString: 'toString',
      hasOwnProperty: 'hasOwnProperty',
    };
    const right = {
      hasOwnProperty: 'hasOwnProperty',
      toString: 'toString',
      constructor: 'constructor',
      ['__proto__']: { value: 1 },
    };

    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(true);
    right['__proto__'].value = 2;
    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(false);

    const withLeftPrototype = Object.create({ inherited: 'left' }) as Record<string, unknown>;
    const withRightPrototype = Object.create({ inherited: 'right' }) as Record<string, unknown>;
    withLeftPrototype.own = 'same';
    withRightPrototype.own = 'same';
    expect(deepEqual(
      asDeepEqualValue(withLeftPrototype),
      asDeepEqualValue(withRightPrototype)
    )).toBe(true);
  });

  it('compares arrays with the existing arraysEqual semantics on every platform', () => {
    type TaggedArray = Array<string | undefined> & { tag?: { version: number } };

    const left = new Array<string | undefined>(3) as TaggedArray;
    const right = new Array<string | undefined>(3) as TaggedArray;
    left[1] = 'middle';
    right[1] = 'middle';
    left.tag = { version: 1 };
    right.tag = { version: 1 };

    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(true);

    const explicitUndefined = new Array<string | undefined>(3);
    explicitUndefined[0] = undefined;
    explicitUndefined[1] = 'middle';
    expect(deepEqual(
      asDeepEqualValue(left),
      asDeepEqualValue(explicitUndefined)
    )).toBe(true);

    right.tag.version = 2;
    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(true);
    right[1] = 'different';
    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(false);
    expect(deepEqual(
      asDeepEqualValue(new Array(2)),
      asDeepEqualValue(new Array(3))
    )).toBe(false);
    expect(deepEqual(asDeepEqualValue([]), asDeepEqualValue({}))).toBe(false);
  });

  it('preserves arraysEqual handling of sparse indexes and custom array properties', () => {
    type TaggedArray = number[] & { tag?: string };

    const sparse = new Array<number>(1) as TaggedArray;
    const explicitUndefined = [undefined] as unknown as TaggedArray;
    expect(arraysEqual(sparse, explicitUndefined)).toBe(true);

    const left = [1, 2] as TaggedArray;
    const right = [1, 2] as TaggedArray;
    left.tag = 'left';
    right.tag = 'right';
    expect(arraysEqual(left, right)).toBe(true);
    expect(arraysEqual(left, [1, 2, 3])).toBe(false);
  });

  it('reads each compared child value only once', () => {
    let leftReads = 0;
    let rightReads = 0;
    const left: Record<string, unknown> = {};
    const right: Record<string, unknown> = {};
    const leftItems = [{ value: 1 }, { value: 2 }];
    const rightItems = [{ value: 1 }, { value: 2 }];

    Object.defineProperty(left, 'items', {
      enumerable: true,
      get: () => {
        leftReads++;
        return leftItems;
      },
    });
    Object.defineProperty(right, 'items', {
      enumerable: true,
      get: () => {
        rightReads++;
        return rightItems;
      },
    });

    expect(deepEqual(asDeepEqualValue(left), asDeepEqualValue(right))).toBe(true);
    expect(leftReads).toBe(1);
    expect(rightReads).toBe(1);
  });

  it('applies maxDepth to nested objects and warns when the boundary is exceeded', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(deepEqual(
        asDeepEqualValue({ item: { value: 1 } }),
        asDeepEqualValue({ item: { value: 2 } }),
        0,
        0
      )).toBe(true);
      expect(warning).toHaveBeenCalledWith('Deep equal exceeded max depth (0)');

      warning.mockClear();
      expect(deepEqual(
        asDeepEqualValue({ item: { value: 1 } }),
        asDeepEqualValue({ item: { value: 2 } }),
        0,
        2
      )).toBe(false);
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });
});

describe('constraint inline utils', () => {
  it('trims plain argument lists without discarding empty positions', () => {
    expect(splitConstraintArgs('')).toEqual(['']);
    expect(splitConstraintArgs(', a , ,b,')).toEqual(['', 'a', '', 'b', '']);
    expect(splitConstraintArgs('left, cell.right, -4, 0.25')).toEqual(['left', 'cell.right', '-4', '0.25']);
  });

  it('keeps embedded commas in quoted strings and nested options', () => {
    expect(splitConstraintArgs(`'a,b', "x,y", { inset: { x: 3, y: 4 }, min: 1 }`)).toEqual([
      "'a,b'", '"x,y"', '{ inset: { x: 3, y: 4 }, min: 1 }',
    ]);
    expect(splitConstraintArgs("'a,b")).toEqual(["'a,b"]);
  });

  it('parses numeric arguments repeatedly and respects quoted values', () => {
    expect(['0', '-3', '.5', '-.25', "'-3'", '"7"', '1e3', '10px', '1.', '', '4'].map(parseConstraintArg)).toEqual([
      0, -3, 0.5, -0.25, '-3', '7', '1e3', '10px', '1.', '', 4,
    ]);
  });

  it('keeps final options objects together when splitting inline args', () => {
    expect(splitConstraintArgs('left, cell.right, 0, 40, { priority: 100, min: 120, max: 520 }')).toEqual([
      'left',
      'cell.right',
      '0',
      '40',
      '{ priority: 100, min: 120, max: 520 }',
    ]);
    expect(parseConstraintArg('{ priority: 100, min: 120, max: 520 }')).toEqual({
      priority: 100,
      min: 120,
      max: 520,
    });
  });

  it('rewrites inline expressions with named options', () => {
    expect(createInlineConstraintExpression({
      fn: 'fillX',
      args: ['cell', 'left', 'cell', 'right', 0, 40],
      options: { priority: 100, min: 120, max: 520 },
    })).toBe('{{constraint.fillX(cell.left, cell.right, 0, 40, { priority: 100, min: 120, max: 520 })}}');
  });

  it('rewrites inline match expressions', () => {
    expect(createInlineConstraintExpression({
      fn: 'matchSize',
      args: ['cell'],
    })).toBe('{{constraint.matchSize(cell)}}');
    expect(createInlineConstraintExpression({
      fn: 'matchFrame',
      args: ['titleLabel', -18, -12, -18, -12],
    })).toBe('{{constraint.matchFrame(titleLabel, -18, -12, -18, -12)}}');
  });
});
