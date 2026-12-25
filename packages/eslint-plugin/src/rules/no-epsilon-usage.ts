import { Rule } from 'eslint';
import { isGlobalReference } from '../utils/is-global-reference';

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'HS-1065: Warn when Float calculations may round away Number.EPSILON.',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [],
    messages: {
      epsilonPrecision: 'Number.EPSILON is emitted as the exact BrightScript Double 2^-52. Float calculations can round away this increment.',
    },
  },
  create: function (context) {
    return {
      MemberExpression: function (node) {
        if (
          node.object.type === 'Identifier' &&
          node.object.name === 'Number' &&
          node.property.type === 'Identifier' &&
          node.property.name === 'EPSILON' &&
          isGlobalReference(context, node.object)
        ) {
          context.report({ node, messageId: 'epsilonPrecision' });
        }
      },
    };
  },
};

export default rule;
