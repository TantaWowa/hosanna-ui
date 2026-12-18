import { Rule } from 'eslint';

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow imports from generated files',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [],
    messages: {
      noGeneratedImports: 'Do not import from generated files. These are auto-generated files that should not be imported directly.',
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (typeof source !== 'string') return;
        // Solid screens and async commands expose public, typed entry points.
        const internal = source.startsWith('@hs-generated') &&
          !source.startsWith('@hs-generated-async') && !source.startsWith('@hs-generated/solid/');
        if (internal || source.includes('-generated-struct')) {
          context.report({ node: node.source, messageId: 'noGeneratedImports' });
        }
      },
    };
  },
};

export default rule;
