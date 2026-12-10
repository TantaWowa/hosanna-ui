import { describe, expect, it } from 'vitest';
import { ConstraintFunctionName, ConstraintProperty } from '../views/lib/AppConfig';
import { compileStaticAndDynamicPlans } from './FragmentConstraintRuleSplit';

describe('FragmentConstraintRuleSplit', () => {
  describe('compileStaticAndDynamicPlans', () => {
    it('returns undefined plans when rule arrays are empty', () => {
      expect(compileStaticAndDynamicPlans([], [])).toEqual({
        staticPlan: undefined,
        dynamicPlan: undefined,
      });
    });

    it('compiles only static plan when dynamic rules are empty', () => {
      const staticRules = [
        {
          viewId: 'a',
          property: ConstraintProperty.X,
          fn: ConstraintFunctionName.Pin,
          args: ['cell', 'left', 'left', 0],
        },
      ];
      const result = compileStaticAndDynamicPlans(staticRules, []);
      expect(result.staticPlan).toBeDefined();
      expect(result.dynamicPlan).toBeUndefined();
    });
  });
});
