import { Rule } from 'eslint';

type AnyNode = Rule.Node & Record<string, unknown>;

const OBSERVE_METHODS = new Set(['observeField', 'observeFieldScoped', 'observeFieldScopedEx']);
const UNOBSERVE_METHODS = new Set(['unobserveField', 'unobserveFieldScoped']);

const EXEMPT_SINGLETON_CLASS_NAMES = new Set(['BaseApp', 'AsyncManager']);

interface ObservedCall {
  node: Rule.Node;
  methodName: string;
  fieldName: string | undefined;
}

interface ScopeTracker {
  kind: 'program' | 'class';
  exempt: boolean;
  observes: ObservedCall[];
  unobservedFields: Set<string>;
  hasDynamicUnobserve: boolean;
}

function getMemberMethodName(callee: AnyNode | undefined): string | undefined {
  if (!callee) return undefined;
  let target = callee;
  if (target.type === 'ChainExpression' && target.expression) {
    target = target.expression as AnyNode;
  }
  if (target.type !== 'MemberExpression') return undefined;
  if (!target.computed && (target.property as AnyNode | undefined)?.type === 'Identifier') {
    return (target.property as AnyNode).name as string;
  }
  if (target.computed && (target.property as AnyNode | undefined)?.type === 'Literal') {
    const val = (target.property as AnyNode).value;
    return typeof val === 'string' ? val : undefined;
  }
  return undefined;
}

function extractStringLiteral(node: AnyNode | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (
    node.type === 'TemplateLiteral' &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    Array.isArray(node.quasis) &&
    node.quasis.length === 1
  ) {
    const cooked = (node.quasis[0] as AnyNode).value as { cooked?: string } | undefined;
    return typeof cooked?.cooked === 'string' ? cooked.cooked : undefined;
  }
  return undefined;
}

function isExemptClass(node: AnyNode): boolean {
  if (node.declare) return true;
  const id = node.id as AnyNode | undefined;
  if (id?.type === 'Identifier' && EXEMPT_SINGLETON_CLASS_NAMES.has(id.name as string)) {
    return true;
  }
  const superClass = node.superClass as AnyNode | undefined;
  if (superClass?.type === 'Identifier' && EXEMPT_SINGLETON_CLASS_NAMES.has(superClass.name as string)) {
    return true;
  }
  return false;
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Warn when SceneGraph observeField/observeFieldScoped calls have no matching unobserveField/unobserveFieldScoped cleanup in the same class or module.',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [],
    messages: {
      unpairedSgObserver:
        'SceneGraph "{{method}}" on field {{field}} has no matching unobserveField/unobserveFieldScoped cleanup in this {{scope}}. Unpaired SceneGraph observers retain nodes and callbacks across screen transitions on Roku; pair it in onReleaseRenderer(), onUnmount(), release(), or the one-shot callback.',
    },
  },
  create(context) {
    const stack: ScopeTracker[] = [];

    function pushScope(kind: 'program' | 'class', exempt: boolean): void {
      stack.push({
        kind,
        exempt,
        observes: [],
        unobservedFields: new Set(),
        hasDynamicUnobserve: false,
      });
    }

    function popAndReport(): void {
      const tracker = stack.pop();
      if (!tracker || tracker.exempt) return;

      for (const call of tracker.observes) {
        if (tracker.hasDynamicUnobserve) {
          continue;
        }
        if (call.fieldName !== undefined) {
          if (tracker.unobservedFields.has(call.fieldName)) {
            continue;
          }
        } else if (tracker.unobservedFields.size > 0) {
          continue;
        }

        context.report({
          node: call.node,
          messageId: 'unpairedSgObserver',
          data: {
            method: call.methodName,
            field: call.fieldName !== undefined ? `"${call.fieldName}"` : '(dynamic field)',
            scope: tracker.kind === 'class' ? 'class' : 'module',
          },
        });
      }
    }

    return {
      Program() {
        pushScope('program', false);
      },
      'Program:exit'() {
        popAndReport();
      },
      ClassDeclaration(node: Rule.Node) {
        pushScope('class', isExemptClass(node as AnyNode));
      },
      'ClassDeclaration:exit'() {
        popAndReport();
      },
      ClassExpression(node: Rule.Node) {
        pushScope('class', isExemptClass(node as AnyNode));
      },
      'ClassExpression:exit'() {
        popAndReport();
      },
      CallExpression(rawNode: Rule.Node) {
        const tracker = stack[stack.length - 1];
        if (!tracker || tracker.exempt) return;

        const node = rawNode as AnyNode;
        const methodName = getMemberMethodName(node.callee as AnyNode | undefined);
        if (!methodName) return;

        const args = (node.arguments as AnyNode[] | undefined) ?? [];
        const fieldName = extractStringLiteral(args[0]);

        if (OBSERVE_METHODS.has(methodName)) {
          tracker.observes.push({
            node: rawNode,
            methodName,
            fieldName,
          });
        } else if (UNOBSERVE_METHODS.has(methodName)) {
          if (fieldName !== undefined) {
            tracker.unobservedFields.add(fieldName);
          } else {
            tracker.hasDynamicUnobserve = true;
          }
        }
      },
    };
  },
};

export default rule;
