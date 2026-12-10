import { Rule } from 'eslint';

type AnyNode = Rule.Node & Record<string, unknown>;

const WRAPPER_NODE_TYPES = new Set([
  'TSAsExpression',
  'TSTypeAssertion',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
]);

const THIS_BOUNDARY_TYPES = new Set([
  'FunctionExpression',
  'FunctionDeclaration',
  'ClassDeclaration',
  'ClassExpression',
]);

const TEARDOWN_METHOD_NAMES = new Set([
  'release',
  'onUnmount',
  'onWillRelease',
  'onReleaseRenderer',
  'clearReleasedReferences',
  'dispose',
  'cleanup',
  'destroy',
  'stop',
]);

function unwrapExpression(node: AnyNode | null | undefined): AnyNode | undefined {
  let current = node ?? undefined;
  while (current && WRAPPER_NODE_TYPES.has(current.type)) {
    const inner = current.expression as AnyNode | undefined;
    if (!inner) break;
    current = inner;
  }
  return current;
}

function getPropertyKeyName(key: AnyNode | undefined, computed: boolean): string | undefined {
  if (!key) return undefined;
  if (!computed && key.type === 'Identifier') {
    return key.name as string;
  }
  if (key.type === 'Literal' && typeof key.value === 'string') {
    return key.value;
  }
  return undefined;
}

function containsThisReference(root: AnyNode, visitorKeys: Record<string, readonly string[] | undefined>): boolean {
  const stack: AnyNode[] = [root];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.type === 'ThisExpression') {
      return true;
    }
    if (THIS_BOUNDARY_TYPES.has(current.type)) {
      continue;
    }
    const keys = visitorKeys[current.type];
    if (!keys) continue;
    for (const key of keys) {
      const value = current[key];
      if (!value) continue;
      if (Array.isArray(value)) {
        for (const child of value) {
          if (child && typeof child === 'object' && typeof (child as AnyNode).type === 'string') {
            stack.push(child as AnyNode);
          }
        }
      } else if (typeof value === 'object' && typeof (value as AnyNode).type === 'string') {
        stack.push(value as AnyNode);
      }
    }
  }
  return false;
}

function isUndefinedClearingExpression(node: AnyNode | undefined): boolean {
  const unwrapped = unwrapExpression(node);
  if (!unwrapped) return false;
  if (unwrapped.type === 'Identifier' && unwrapped.name === 'undefined') {
    return true;
  }
  if (unwrapped.type === 'Literal' && unwrapped.value === null) {
    return true;
  }
  if (unwrapped.type === 'UnaryExpression' && unwrapped.operator === 'void') {
    return true;
  }
  return false;
}

function isThisPropertyMember(node: AnyNode | undefined, fieldName: string): boolean {
  const unwrapped = unwrapExpression(node);
  if (!unwrapped || unwrapped.type !== 'MemberExpression') return false;
  const obj = unwrapExpression(unwrapped.object as AnyNode | undefined);
  if (!obj || obj.type !== 'ThisExpression') return false;
  const propName = getPropertyKeyName(unwrapped.property as AnyNode | undefined, Boolean(unwrapped.computed));
  return propName === fieldName;
}

function teardownClearsField(
  classBody: AnyNode | undefined,
  fieldName: string,
  visitorKeys: Record<string, readonly string[] | undefined>
): boolean {
  if (!classBody || classBody.type !== 'ClassBody' || !Array.isArray(classBody.body)) {
    return false;
  }

  for (const member of classBody.body as AnyNode[]) {
    if (member.type !== 'MethodDefinition' || member.static) continue;
    const methodName = getPropertyKeyName(member.key as AnyNode | undefined, Boolean(member.computed));
    if (!methodName || !TEARDOWN_METHOD_NAMES.has(methodName)) continue;

    const fn = member.value as AnyNode | undefined;
    const body = fn?.body as AnyNode | undefined;
    if (!body) continue;

    const stack: AnyNode[] = [body];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current.type === 'AssignmentExpression' && current.operator === '=') {
        if (
          isThisPropertyMember(current.left as AnyNode | undefined, fieldName) &&
          isUndefinedClearingExpression(current.right as AnyNode | undefined)
        ) {
          return true;
        }
      } else if (current.type === 'UnaryExpression' && current.operator === 'delete') {
        if (isThisPropertyMember(current.argument as AnyNode | undefined, fieldName)) {
          return true;
        }
      }

      if (current !== body && THIS_BOUNDARY_TYPES.has(current.type)) {
        continue;
      }
      const keys = visitorKeys[current.type];
      if (!keys) continue;
      for (const key of keys) {
        const value = current[key];
        if (!value) continue;
        if (Array.isArray(value)) {
          for (const child of value) {
            if (child && typeof child === 'object' && typeof (child as AnyNode).type === 'string') {
              stack.push(child as AnyNode);
            }
          }
        } else if (typeof value === 'object' && typeof (value as AnyNode).type === 'string') {
          stack.push(value as AnyNode);
        }
      }
    }
  }

  return false;
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow class-field arrow functions that capture `this` without teardown cleanup, which create BrightScript reference cycles on Roku.',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [],
    messages: {
      selfCapturingClassFieldArrow:
        'Class field arrow "{{name}}" captures `this`, creating a BrightScript reference cycle on Roku (instance -> closure -> instance) that blocks reference-counted reclamation. Convert "{{name}}" to a class method or clear `this.{{name}} = undefined` in release()/onUnmount()/dispose().',
    },
  },
  create(context) {
    const visitorKeys = context.sourceCode.visitorKeys as Record<string, readonly string[] | undefined>;

    return {
      PropertyDefinition(rawNode: Rule.Node) {
        const node = rawNode as AnyNode;
        if (node.static) return;

        const fieldName = getPropertyKeyName(node.key as AnyNode | undefined, Boolean(node.computed));
        if (!fieldName) return;

        const value = unwrapExpression(node.value as AnyNode | undefined);
        if (!value || value.type !== 'ArrowFunctionExpression') return;

        const arrowBody = value.body as AnyNode | undefined;
        if (!arrowBody || !containsThisReference(arrowBody, visitorKeys)) return;

        const classBody = node.parent as AnyNode | undefined;
        if (teardownClearsField(classBody, fieldName, visitorKeys)) {
          return;
        }

        context.report({
          node: rawNode,
          messageId: 'selfCapturingClassFieldArrow',
          data: { name: fieldName },
        });
      },
    };
  },
};

export default rule;
