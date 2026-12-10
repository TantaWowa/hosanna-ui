import { Rule } from 'eslint';

const WEAK_COLLECTION_NAMES = new Set(['WeakMap', 'WeakSet']);

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'HS-1128: Warn on WeakMap and WeakSet usage on Roku where BrightScript has no weak references and keys remain strongly retained.',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [],
    messages: {
      weakCollectionConvertedToStrong:
        'HS-1128: {{name}} is converted to a strong collection on Roku because BrightScript has no weak references. Entries retain keys until explicitly deleted or cleared; use Map/Set with explicit cleanup in release()/onUnmount() instead.',
    },
  },
  create(context) {
    return {
      Identifier(node) {
        if (!WEAK_COLLECTION_NAMES.has(node.name)) return;

        const parent = node.parent;
        if (!parent) return;
        if (parent.type === 'ImportDeclaration' || parent.type === 'ImportSpecifier') return;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const parentAny = parent as any;
        const parentType = parentAny.type as string;
        if (
          (parentType === 'NewExpression' && parentAny.callee === node) ||
          (parentType === 'CallExpression' && parentAny.callee === node) ||
          (parentType === 'MemberExpression' && parentAny.object === node) ||
          (parentType === 'TSTypeReference' && parentAny.typeName === node)
        ) {
          context.report({
            node,
            messageId: 'weakCollectionConvertedToStrong',
            data: { name: node.name },
          });
        }
      },
    };
  },
};

export default rule;
