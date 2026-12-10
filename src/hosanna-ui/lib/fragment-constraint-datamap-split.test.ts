/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import {
  ConstraintFunctionName,
  ConstraintProperty,
  IConstraintRule,
  IViewFragmentDataMap,
} from '../views/lib/AppConfig';
import {
  applyConstraintSplitToDataMap,
  constraintRuleUsesComputedArgs,
  splitConstraintsByComputedUsage,
} from './fragment-constraint-datamap-split';

function makePinRule(viewId: string, lastArg: number | string): IConstraintRule {
  return {
    viewId,
    property: ConstraintProperty.X,
    fn: ConstraintFunctionName.Pin,
    args: ['cell', 'left', 'left', lastArg],
  };
}

describe('fragment-constraint-datamap-split', () => {
  describe('constraintRuleUsesComputedArgs', () => {
    it('returns false when no args reference computed.*', () => {
      const rule = makePinRule('a', 0);
      expect(constraintRuleUsesComputedArgs(rule)).toBe(false);
    });

    it('returns true when an arg matches computed.<name>', () => {
      const rule = makePinRule('c', 'computed.margin');
      expect(constraintRuleUsesComputedArgs(rule)).toBe(true);
    });

    it('returns false for computed-like strings that are not valid references', () => {
      expect(constraintRuleUsesComputedArgs(makePinRule('a', 'computed'))).toBe(false);
      expect(constraintRuleUsesComputedArgs(makePinRule('a', 'notcomputed.margin'))).toBe(false);
      expect(constraintRuleUsesComputedArgs(makePinRule('a', 'computed.1bad'))).toBe(false);
    });

    it('accepts computed names with dots, underscores, and hyphens', () => {
      expect(constraintRuleUsesComputedArgs(makePinRule('a', 'computed.foo_bar.baz-qux'))).toBe(true);
    });
  });

  describe('splitConstraintsByComputedUsage', () => {
    it('partitions rules into static and dynamic buckets', () => {
      const rules = [
        makePinRule('a', 1),
        makePinRule('b', 'computed.offset'),
        makePinRule('c', 'right'),
      ];
      const split = splitConstraintsByComputedUsage(rules);
      expect(split.staticRules).toEqual([rules[0], rules[2]]);
      expect(split.dynamicRules).toEqual([rules[1]]);
    });

    it('returns empty arrays when given no rules', () => {
      const split = splitConstraintsByComputedUsage([]);
      expect(split.staticRules).toEqual([]);
      expect(split.dynamicRules).toEqual([]);
    });
  });

  describe('applyConstraintSplitToDataMap', () => {
    it('populates staticConstraints and dynamicConstraints from constraints', () => {
      const dataMap: IViewFragmentDataMap = {
        view: {},
        data: {},
        fn: {},
        constraints: [makePinRule('a', 0), makePinRule('b', 'computed.gap')],
      };
      applyConstraintSplitToDataMap(dataMap);
      expect(dataMap.staticConstraints).toHaveLength(1);
      expect(dataMap.staticConstraints![0].viewId).toBe('a');
      expect(dataMap.dynamicConstraints).toHaveLength(1);
      expect(dataMap.dynamicConstraints![0].viewId).toBe('b');
    });

    it('does nothing when constraints is missing or empty', () => {
      const empty: IViewFragmentDataMap = { view: {}, data: {}, fn: {}, constraints: [] };
      applyConstraintSplitToDataMap(empty);
      expect(empty.staticConstraints).toBeUndefined();
      expect(empty.dynamicConstraints).toBeUndefined();

      const noList: IViewFragmentDataMap = { view: {}, data: {}, fn: {} };
      applyConstraintSplitToDataMap(noList);
      expect(noList.staticConstraints).toBeUndefined();
    });

    it('does not overwrite when static or dynamic arrays already exist', () => {
      const existingStatic = [makePinRule('keep', 0)];
      const existingDynamic = [makePinRule('keep', 'computed.x')];
      const dataMap: IViewFragmentDataMap = {
        view: {},
        data: {},
        fn: {},
        constraints: [makePinRule('new', 'computed.y')],
        staticConstraints: existingStatic,
        dynamicConstraints: existingDynamic,
      };
      applyConstraintSplitToDataMap(dataMap);
      expect(dataMap.staticConstraints).toBe(existingStatic);
      expect(dataMap.dynamicConstraints).toBe(existingDynamic);
    });

    it('does not throw when dataMap is undefined', () => {
      expect(() => applyConstraintSplitToDataMap(undefined as any)).not.toThrow();
    });

    it('does not throw when dataMap.constraints is undefined', () => {
      const dataMap = { view: {}, data: {}, fn: {} } as Pick<
        IViewFragmentDataMap,
        'constraints' | 'staticConstraints' | 'dynamicConstraints'
      >;
      expect(() => applyConstraintSplitToDataMap(dataMap)).not.toThrow();
      expect(dataMap.staticConstraints).toBeUndefined();
    });
  });
});
