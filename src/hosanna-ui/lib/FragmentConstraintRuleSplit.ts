import type { ICompiledConstraintPlan, IConstraintRule } from '../views/lib/AppConfig';
import { compileConstraintPlan } from './FragmentConstraintPlan';
import {
  applyConstraintSplitToDataMap,
  constraintRuleUsesComputedArgs,
  splitConstraintsByComputedUsage,
} from './fragment-constraint-datamap-split';

export { applyConstraintSplitToDataMap, constraintRuleUsesComputedArgs, splitConstraintsByComputedUsage };

export function compileStaticAndDynamicPlans(
  staticRules: IConstraintRule[],
  dynamicRules: IConstraintRule[],
): { staticPlan?: ICompiledConstraintPlan; dynamicPlan?: ICompiledConstraintPlan } {
  return {
    staticPlan: staticRules.length > 0 ? compileConstraintPlan(staticRules) : undefined,
    dynamicPlan: dynamicRules.length > 0 ? compileConstraintPlan(dynamicRules) : undefined,
  };
}
