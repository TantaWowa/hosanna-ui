import type { Rule, Scope } from 'eslint';

type Fn = Extract<Rule.Node, { type: 'FunctionDeclaration' | 'FunctionExpression' | 'ArrowFunctionExpression' }>;

function isFunction(node: Rule.Node): node is Fn {
  return node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';
}

const loops = new Set(['ForStatement', 'ForOfStatement', 'ForInStatement', 'WhileStatement', 'DoWhileStatement']);
const typeWrappers = new Set(['TSAsExpression', 'TSNonNullExpression', 'TSTypeAssertion']);

// Walk only the expression path. Calls may nest, but their callee must
// already be known, and none of the calls may conditionally skip an argument.
function checkPosition(node: Rule.Node): string | undefined {
  let child = node;
  for (let parent = child.parent; parent; parent = parent.parent) {
    if (parent.type === 'ExpressionStatement' || parent.type === 'ReturnStatement' ||
      (parent.type === 'ArrowFunctionExpression' && parent.body === child)) return;
    if (parent.type === 'VariableDeclarator' && parent.init === child && parent.parent.type === 'VariableDeclaration' &&
      parent.parent.declarations.length === 1) return;
    if (parent.type === 'AssignmentExpression' && parent.operator === '=' && parent.right === child &&
      parent.parent.type === 'ExpressionStatement') return;
    if (parent.type === 'LogicalExpression' || parent.type === 'ConditionalExpression' ||
      parent.type === 'ChainExpression' || (parent.type === 'CallExpression' && parent.optional)) return 'conditional';
    if (parent.type === 'CallExpression') {
      if (parent.callee === child || parent.arguments.some(arg => arg.type === 'SpreadElement')) return 'position';
    } else if (parent.type !== 'AwaitExpression' && !typeWrappers.has(parent.type)) {
      return 'position';
    }
    child = parent;
  }
  return 'position';
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Check await and async callbacks against the opt-in Roku compiler subset',
      category: 'Best Practices',
      recommended: true,
    },
    schema: [{
      type: 'object',
      properties: { enableAsyncAwait: { type: 'boolean' } },
      additionalProperties: false,
    }],
    messages: {
      awaitNotSupported: 'HS-1032: Async/await is disabled. Set transpileOptions.enableAsyncAwait and this rule’s enableAsyncAwait option to true, or use read().then(value => use(value)).',
      outside: 'HS-1032: Put await inside an async module function, instance method or arrow, e.g. async function load() { return await read(); }',
      position: 'HS-1150: Use await as a statement, initializer, assignment, return value or call argument. For other expressions use a temporary, e.g. const value = await read(); return value + 1;',
      conditional: 'HS-1150: A short-circuit or conditional expression may skip this await. Use an if/else branch, e.g. if (ready) { const value = await read(); use(value); }',
      loop: 'HS-1151: Loops cannot suspend. Build a promise chain in a synchronous loop, then await the chain outside it.',
      switch: 'HS-1152: A switch cannot suspend. Use if/else branches or assign the awaited value before the switch.',
      finally: 'HS-1153: A try with finally cannot suspend. Move cleanup to the returned promise, e.g. return load().finally(() => cleanup());',
      expression: 'HS-1154: Replace the async function expression with an async arrow or a named module function, e.g. async function load() { return await read(); } and onMount(load).',
      static: 'HS-1155: Static async methods are unsupported. Use an async module function instead.',
      parameter: 'HS-1155: Use a simple identifier in place of a rest or destructured parameter. Pass one array or object and read its properties.',
      binding: 'HS-1155: Use a simple local name. Assign to a const first and read its properties.',
      mutable: "HS-1155: Async arrows cannot capture reassigned local '{{name}}' by reference. Store it in a const object and read or write state.{{name}} instead.",
      name: "HS-1155: Rename '{{name}}' to a unique name that does not start with __hs.",
      long: 'HS-1155: roLongInteger cannot be stored in async state. Compute it in a synchronous helper.',
      nestedVar: 'HS-1155: Declare this variable with let or const at the top level of the async function.',
      complex: 'HS-1156: More than 200 async blocks. Split the work into smaller async functions.',
    },
  },
  create(context) {
    const enabled = context.options[0]?.enableAsyncAwait === true;
    const source = context.sourceCode;
    const suspending = new Set<Rule.Node>();
    const blocks = new Map<Fn, number>();

    function reportKeyword(node: Rule.Node, messageId: string) {
      const token = node.type === 'ForOfStatement' ? source.getFirstToken(node, { skip: 1 }) : source.getFirstToken(node);
      context.report({ node, messageId, loc: token?.loc ?? node.loc! });
    }

    function checkAwait(node: Rule.Node) {
      if (!enabled) return reportKeyword(node, 'awaitNotSupported');
      let restriction = node.type === 'ForOfStatement' ? 'loop' : checkPosition(node);
      let parent = node.parent;
      let added = 1;
      while (parent && !isFunction(parent)) {
        if (loops.has(parent.type)) restriction = 'loop';
        if (parent.type === 'SwitchStatement') restriction = 'switch';
        if (parent.type === 'TryStatement' && parent.finalizer) restriction = 'finally';
        if (parent.type === 'LabeledStatement') restriction = 'position';
        if (!suspending.has(parent)) {
          if (parent.type === 'IfStatement') added += parent.alternate ? 3 : 2;
          if (parent.type === 'TryStatement') added += 3;
          suspending.add(parent);
        }
        parent = parent.parent;
      }
      if (!parent?.async) return reportKeyword(node, 'outside');
      if (parent.type === 'FunctionExpression' && (parent.parent.type !== 'MethodDefinition' || parent.parent.static)) return;
      blocks.set(parent, (blocks.get(parent) ?? 1) + added);
      if (restriction) reportKeyword(node, restriction);
    }

    // Closures capture values. Check both an async arrow reading an outer
    // local and an inner callback reading the async arrow's own local.
    const captures = new Map<Scope.Scope, Set<Scope.Variable>>();
    function checkCaptures(fn: Fn) {
      const scope = source.getScope(fn);
      for (const ref of scope.through) {
        const variable = ref.resolved;
        if (!variable || !ref.isRead() || ref.from.variableScope !== scope) continue;
        const owner = variable.scope.variableScope;
        if (owner.type !== 'function' || !variable.references.some(write =>
          write.isWrite() && !write.init && write.from.variableScope === owner)) continue;
        for (let current: Scope.Scope | null = scope; current; current = current.upper) {
          if (current.block.type === 'ArrowFunctionExpression' && current.block.async) {
            const reported = captures.get(current) ?? new Set();
            if (!reported.has(variable)) {
              reported.add(variable);
              captures.set(current, reported);
              context.report({ node: ref.identifier, messageId: 'mutable', data: { name: variable.name } });
            }
            break;
          }
          if (current === owner) break;
        }
      }
    }

    function checkFunction(fn: Fn) {
      if (!enabled) return;
      checkCaptures(fn);
      if (!fn.async) return;
      if (fn.type === 'FunctionExpression') {
        if (fn.parent.type !== 'MethodDefinition') return reportKeyword(fn, 'expression');
        if (fn.parent.static) return context.report({ node: fn.parent.key, messageId: 'static' });
      }
      if (!blocks.has(fn) && !(fn.type === 'ArrowFunctionExpression' && fn.params.some(p => p.type === 'AssignmentPattern'))) return;
      if ((blocks.get(fn) ?? 0) > 200) context.report({ node: fn, messageId: 'complex' });

      // Only declarations on the paths split at awaits live in async state.
      const names = new Set<string>();
      const hoisted = new Set<Rule.Node>();
      function binding(node: Rule.Node, parameter = false, caught = false) {
        if (node.type !== 'Identifier') return context.report({ node, messageId: parameter ? 'parameter' : 'binding' });
        hoisted.add(node);
        const name = node.name;
        if (/^:\s*roLongInteger\b/.test(source.getText(node).slice(name.length))) {
          context.report({ node, messageId: 'long' });
        }
        if (/^__hs/i.test(name) || (!caught && names.has(name))) {
          context.report({ node, messageId: 'name', data: { name } });
        }
        names.add(name);
      }
      for (const param of fn.params) binding((param.type === 'AssignmentPattern' ? param.left : param) as Rule.Node, true);
      function checkStatement(stmt: Rule.Node, branch = false) {
        if (stmt.type === 'VariableDeclaration') {
          for (const decl of stmt.declarations) binding(decl.id as Rule.Node);
        } else if (suspending.has(stmt) || (branch && stmt.type === 'BlockStatement')) {
          if (stmt.type === 'BlockStatement') stmt.body.forEach(child => checkStatement(child as Rule.Node));
          if (stmt.type === 'IfStatement') {
            checkStatement(stmt.consequent as Rule.Node, true);
            if (stmt.alternate) checkStatement(stmt.alternate as Rule.Node, true);
          }
          if (stmt.type === 'TryStatement' && stmt.handler) {
            checkStatement(stmt.block as Rule.Node, true);
            if (stmt.handler.param) binding(stmt.handler.param as Rule.Node, false, true);
            checkStatement(stmt.handler.body as Rule.Node, true);
          }
        }
      }
      checkStatement(fn.body as Rule.Node, true);
      for (const variable of source.getScope(fn).variables) {
        for (const def of variable.defs) {
          if (def.type === 'Variable' && def.parent.kind === 'var' && !hoisted.has(def.name as Rule.Node)) {
            context.report({ node: def.name, messageId: 'nestedVar' });
          }
        }
      }
    }

    return {
      AwaitExpression: checkAwait,
      ForOfStatement(node) {
        if (node.await) checkAwait(node);
      },
      'FunctionDeclaration:exit': checkFunction,
      'FunctionExpression:exit': checkFunction,
      'ArrowFunctionExpression:exit': checkFunction,
    };
  },
};

export default rule;
