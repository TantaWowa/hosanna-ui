import type { Rule } from 'eslint';
import type { Identifier } from 'estree';

export function isGlobalReference(context: Rule.RuleContext, node: Identifier): boolean {
  const variable = context.sourceCode.scopeManager.globalScope?.set.get(node.name);
  return variable?.defs.length === 0 && variable.references.some(ref => ref.identifier === node);
}
