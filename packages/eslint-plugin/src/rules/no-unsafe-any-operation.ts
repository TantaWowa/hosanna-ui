import { Rule } from 'eslint';
import type { Function as FunctionNode, Node } from 'estree';
import * as ts from 'typescript';
import { getCachedTypeAtLocation, getTypeAwareParserServices } from '../utils/type-aware-cache';

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'HS-1163: Require a known type at unsafe operations on any.',
      recommended: false,
    },
    schema: [],
    messages: {
      unsafeOperation: "HS-1163: Unsafe operation on a value of type 'any'. Narrow the value or give it a known type before this operation.",
    },
  },
  create(context) {
    const services = getTypeAwareParserServices(context);
    if (!services) return {};

    // Exit listeners encounter the first unsafe access before the rest of a
    // chain. Keep a typed holder's any-valued callback distinct from its receiver.
    const unsafe = new WeakSet<Node>();
    function check(node: Node, ...operands: Node[]) {
      for (const operand of operands) {
        const type = getCachedTypeAtLocation(context.sourceCode, services!, operand as Rule.Node);
        if (!(type.flags & ts.TypeFlags.Any) || (type as ts.Type & { intrinsicName?: string }).intrinsicName === 'error') continue;
        const cascading = unsafe.has(operand);
        unsafe.add(node);
        if (cascading) continue;
        context.report({ node, messageId: 'unsafeOperation' });
        break;
      }
    }

    function propagate(node: Rule.Node) {
      if (unsafe.has((node as unknown as { expression: Node }).expression)) unsafe.add(node);
    }

    function annotation(pattern: Node): Node | undefined {
      // The parser maps the inner type node to TypeScript, not the ':' wrapper.
      return (pattern as Node & { typeAnnotation?: { typeAnnotation: Node } }).typeAnnotation?.typeAnnotation;
    }

    function checkParameters(node: FunctionNode) {
      for (const param of node.params) {
        const pattern = param.type === 'AssignmentPattern' ? param.left : param;
        if (pattern.type === 'ObjectPattern' || pattern.type === 'ArrayPattern') {
          check(pattern, annotation(pattern) ?? pattern);
        }
      }
    }

    return {
      'ChainExpression:exit': propagate,
      'TSNonNullExpression:exit': propagate,
      'TSAsExpression:exit': propagate,
      'TSTypeAssertion:exit': propagate,
      'TSSatisfiesExpression:exit': propagate,
      'FunctionDeclaration:exit': checkParameters,
      'FunctionExpression:exit': checkParameters,
      'ArrowFunctionExpression:exit': checkParameters,
      'Property:exit'(node) { if (node.computed) check(node, node.key); },
      'MethodDefinition:exit'(node) { if (node.computed) check(node, node.key); },
      'PropertyDefinition:exit'(node) { if (node.computed) check(node, node.key); },
      'MemberExpression:exit'(node) {
        if (node.computed) check(node, node.object, node.property);
        else check(node, node.object);
      },
      'CallExpression:exit'(node) { check(node, node.callee); },
      'NewExpression:exit'(node) { check(node, node.callee); },
      'TaggedTemplateExpression:exit'(node) { check(node, node.tag); },
      'SpreadElement:exit'(node) { check(node, node.argument); },
      'ForOfStatement:exit'(node) { check(node, node.right); },
      'ForInStatement:exit'(node) { check(node, node.right); },
      'UpdateExpression:exit'(node) { check(node, node.argument); },
      'UnaryExpression:exit'(node) {
        if (['+', '-', '~'].includes(node.operator)) check(node, node.argument);
      },
      'BinaryExpression:exit'(node) {
        if (node.operator === 'instanceof') check(node, node.right);
        else if (!['===', '!==', '==', '!='].includes(node.operator)) check(node, node.left, node.right);
      },
      'AssignmentExpression:exit'(node) {
        if (node.left.type === 'ObjectPattern' || node.left.type === 'ArrayPattern') check(node, node.right);
        else if (!['=', '&&=', '||=', '??='].includes(node.operator)) check(node, node.left, node.right);
      },
      'VariableDeclarator:exit'(node) {
        if (node.init && (node.id.type === 'ObjectPattern' || node.id.type === 'ArrayPattern')) {
          check(node, annotation(node.id) ?? node.init);
        }
      },
    };
  },
};

export default rule;
