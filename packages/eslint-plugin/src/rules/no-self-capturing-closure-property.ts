import { Rule, Scope, SourceCode } from 'eslint';

type ExpressionNode = Rule.Node & {
  expression?: Rule.Node;
};

type IdentifierNode = Rule.Node & {
  type: 'Identifier';
  name: string;
};

type MemberExpressionNode = Rule.Node & {
  type: 'MemberExpression';
  object: Rule.Node;
  property: Rule.Node;
  computed: boolean;
};

type PropertyNode = Rule.Node & {
  type: 'Property';
  key: Rule.Node;
  value: Rule.Node;
  computed: boolean;
};

type ObjectExpressionNode = Rule.Node & {
  type: 'ObjectExpression';
  properties: Rule.Node[];
};

type AssignmentExpressionNode = Rule.Node & {
  type: 'AssignmentExpression';
  operator: string;
  left: Rule.Node;
  right: Rule.Node;
};

type VariableDeclaratorNode = Rule.Node & {
  type: 'VariableDeclarator';
  id: Rule.Node;
  init: Rule.Node | null;
};

type ReferenceWithValueFlag = Scope.Reference & {
  isValueReference?: boolean;
};

const CLOSURE_ASSIGNMENT_OPERATORS = new Set(['=', '??=', '||=', '&&=']);

const WRAPPER_NODE_TYPES = new Set([
  'TSAsExpression',
  'TSTypeAssertion',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
]);

function unwrapExpression(node: Rule.Node | null | undefined): Rule.Node | undefined {
  let current = node ?? undefined;
  while (current && WRAPPER_NODE_TYPES.has(current.type)) {
    const inner = (current as ExpressionNode).expression;
    if (!inner) break;
    current = inner;
  }
  return current;
}

function isClosureNode(node: Rule.Node | undefined): boolean {
  return node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';
}

function lookupVariable(startScope: Scope.Scope | null, name: string): Scope.Variable | undefined {
  let scope = startScope;
  while (scope) {
    const variable = scope.set.get(name);
    if (variable) return variable;
    scope = scope.upper;
  }
  return undefined;
}

function resolveIdentifierVariable(sourceCode: SourceCode, identifier: IdentifierNode): Scope.Variable | undefined {
  const scope = sourceCode.getScope(identifier);
  for (const ref of scope.references) {
    if (ref.identifier === identifier && ref.resolved) {
      return ref.resolved;
    }
  }
  return lookupVariable(scope, identifier.name);
}

function closureCapturesVariable(
  sourceCode: SourceCode,
  closure: Rule.Node,
  targetVariable: Scope.Variable
): boolean {
  const closureScope = sourceCode.getScope(closure);
  for (const ref of closureScope.through) {
    if ((ref as ReferenceWithValueFlag).isValueReference === false) continue;
    if (ref.resolved === targetVariable) {
      return true;
    }
  }
  return false;
}

function formatMemberTarget(
  objectName: string,
  member: MemberExpressionNode,
  sourceCode: SourceCode
): string {
  if (!member.computed && member.property.type === 'Identifier') {
    return `${objectName}.${(member.property as IdentifierNode).name}`;
  }
  return `${objectName}[${sourceCode.getText(member.property)}]`;
}

function formatPropertyTarget(
  prefix: string,
  property: PropertyNode,
  sourceCode: SourceCode
): string {
  if (!property.computed && property.key.type === 'Identifier') {
    return `${prefix}.${(property.key as IdentifierNode).name}`;
  }
  return `${prefix}[${sourceCode.getText(property.key)}]`;
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow assigning a closure onto an object property when the closure captures that same object, creating a BrightScript reference cycle on Roku',
      category: 'Best Practices',
      recommended: true,
    },
    fixable: undefined,
    schema: [],
    messages: {
      selfCapturingClosureProperty:
        'Assigning a closure to "{{target}}" that captures "{{object}}" creates a reference cycle on Roku that prevents reference-counted reclamation. Use a class method, pass "{{object}}" as a parameter, or avoid storing a self-capturing closure on "{{object}}".',
    },
  },
  create: function (context) {
    const sourceCode = context.sourceCode;

    function checkObjectLiteral(
      objectName: string,
      prefix: string,
      targetVariable: Scope.Variable,
      objectExpr: ObjectExpressionNode
    ): void {
      for (const prop of objectExpr.properties) {
        if (prop.type !== 'Property') continue;
        const property = prop as PropertyNode;
        const target = formatPropertyTarget(prefix, property, sourceCode);
        const value = unwrapExpression(property.value);
        if (!value) continue;

        if (isClosureNode(value)) {
          if (closureCapturesVariable(sourceCode, value, targetVariable)) {
            context.report({
              node: property,
              messageId: 'selfCapturingClosureProperty',
              data: { target, object: objectName },
            });
          }
        } else if (value.type === 'ObjectExpression') {
          checkObjectLiteral(objectName, target, targetVariable, value as ObjectExpressionNode);
        }
      }
    }

    return {
      AssignmentExpression: function (rawNode: Rule.Node) {
        const node = rawNode as AssignmentExpressionNode;
        if (!CLOSURE_ASSIGNMENT_OPERATORS.has(node.operator)) return;

        const right = unwrapExpression(node.right);
        if (!right) return;

        if (node.left.type === 'MemberExpression') {
          if (!isClosureNode(right)) return;
          const member = node.left as MemberExpressionNode;
          const targetObject = unwrapExpression(member.object);
          if (!targetObject || targetObject.type !== 'Identifier') return;

          const identifier = targetObject as IdentifierNode;
          const targetVariable = resolveIdentifierVariable(sourceCode, identifier);
          if (!targetVariable) return;

          if (closureCapturesVariable(sourceCode, right, targetVariable)) {
            context.report({
              node,
              messageId: 'selfCapturingClosureProperty',
              data: {
                target: formatMemberTarget(identifier.name, member, sourceCode),
                object: identifier.name,
              },
            });
          }
          return;
        }

        if (node.left.type === 'Identifier' && right.type === 'ObjectExpression') {
          const identifier = node.left as IdentifierNode;
          const targetVariable = resolveIdentifierVariable(sourceCode, identifier);
          if (!targetVariable) return;
          checkObjectLiteral(
            identifier.name,
            identifier.name,
            targetVariable,
            right as ObjectExpressionNode
          );
        }
      },

      VariableDeclarator: function (rawNode: Rule.Node) {
        const node = rawNode as VariableDeclaratorNode;
        if (node.id.type !== 'Identifier') return;
        const init = unwrapExpression(node.init);
        if (!init || init.type !== 'ObjectExpression') return;

        const identifier = node.id as IdentifierNode;
        const declared = sourceCode.getDeclaredVariables(node);
        const targetVariable =
          declared.find((variable) => variable.name === identifier.name) ??
          lookupVariable(sourceCode.getScope(node), identifier.name);
        if (!targetVariable) return;

        checkObjectLiteral(
          identifier.name,
          identifier.name,
          targetVariable,
          init as ObjectExpressionNode
        );
      },
    };
  },
};

export default rule;
