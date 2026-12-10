/**
 * Static/dynamic constraint split for data maps. Kept separate from AppConfig.ts to avoid
 * AppConfig ↔ FragmentConstraintRuleSplit circular imports in unit tests.
 */
import type { IConstraintRule, IViewFragmentDataMap } from '../views/lib/AppConfig';

function isComputedReferenceArg(value: unknown): boolean {
  return typeof value === 'string' && /^computed\.[A-Za-z_][A-Za-z0-9_.-]*$/.test(value);
}

export function constraintRuleUsesComputedArgs(rule: IConstraintRule): boolean {
  for (let i = 0; i < rule.args.length; i++) {
    if (isComputedReferenceArg(rule.args[i])) {
      return true;
    }
  }
  return false;
}

export function splitConstraintsByComputedUsage(rules: IConstraintRule[]): {
  staticRules: IConstraintRule[];
  dynamicRules: IConstraintRule[];
} {
  const staticRules: IConstraintRule[] = [];
  const dynamicRules: IConstraintRule[] = [];
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (constraintRuleUsesComputedArgs(rule)) {
      dynamicRules.push(rule);
    } else {
      staticRules.push(rule);
    }
  }
  return { staticRules, dynamicRules };
}

export function applyConstraintSplitToDataMap(dataMap: Pick<IViewFragmentDataMap, 'constraints' | 'staticConstraints' | 'dynamicConstraints'>): void {
  const all = dataMap?.constraints;
  if (!all?.length) {
    return;
  }
  if (dataMap.staticConstraints?.length || dataMap.dynamicConstraints?.length) {
    return;
  }
  const split = splitConstraintsByComputedUsage(all);
  dataMap.staticConstraints = split.staticRules;
  dataMap.dynamicConstraints = split.dynamicRules;
}
