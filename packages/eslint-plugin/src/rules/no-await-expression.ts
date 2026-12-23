import type { Rule, Scope } from 'eslint';
import type { Identifier, Node, Pattern, Statement, VariableDeclaration } from 'estree';
import { TypeFlags } from 'typescript';
import { getCachedTypeAtLocation, getCachedTypeChecker, getTypeAwareParserServices } from '../utils/type-aware-cache';

type Fn = Extract<Rule.Node, { type: 'FunctionDeclaration' | 'FunctionExpression' | 'ArrowFunctionExpression' }>;

function isFunction(node: Node): node is Fn {
  return node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';
}

const typeWrappers = new Set(['TSAsExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSSatisfiesExpression']);

function unwrap(node: Node | null | undefined) {
  while (node && typeWrappers.has(node.type)) node = (node as { expression: Node }).expression;
  return node;
}

function acceptsForAwait(context: Rule.RuleContext, node: Node) {
  const services = getTypeAwareParserServices(context);
  if (!services) return unwrap(node)?.type !== 'ArrayExpression';
  const checker = getCachedTypeChecker(services.program);
  const type = checker.getNonNullableType(getCachedTypeAtLocation(context.sourceCode, services, node as Rule.Node));
  return (type.isUnion() ? type.types : [type]).every(part =>
    (part.flags & (TypeFlags.Any | TypeFlags.Unknown)) ||
    part.getProperties().some(prop => /^__@asyncIterator(@|$)/.test(prop.name)));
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
      asyncDisabled: 'HS-1032: An async function returns a promise even without await. Enable transpileOptions.enableAsyncAwait and this rule’s enableAsyncAwait option, or remove async and return a promise explicitly.',
      outside: 'HS-1032: Put await inside an async module function, instance method or arrow, e.g. async function load() { return await read(); }',
      position: 'HS-1150: This expression cannot suspend. Use a temporary where the await should run, e.g. const value = await read(); return value + 1;',
      conditional: 'HS-1150: An optional call may skip this await. Use an if/else branch, e.g. if (callback) { callback(await read()); }',
      bindingDefault: 'HS-1150: A binding default cannot suspend. Use let { value } = await read(); if (value === undefined) value = await fallback();',
      header: 'HS-1151: Keep loop initializers, tests and updates synchronous. Move the await into the loop body or before the loop.',
      loop: 'HS-1151: This loop cannot suspend. Use a for-of loop or build a promise chain in a synchronous loop.',
      iterable: 'HS-1151: for-await-of requires an AsyncIterable or async generator. For arrays, use a for-of loop or build a promise chain.',
      switch: 'HS-1152: A switch cannot suspend. Use if/else branches or assign the awaited value before the switch.',
      expression: 'HS-1154: Replace the async function expression with an async arrow or a named module function, e.g. async function load() { return await read(); } and onMount(load).',
      static: 'HS-1155: Static async methods are unsupported. Use an async module function instead.',
      parameter: 'HS-1155: Use a simple identifier or a flat object parameter. Pass an array or object and read its properties or elements.',
      binding: 'HS-1155: Destructured locals require a single const or let with an awaited initializer. Otherwise use a simple local name.',
      pattern: 'HS-1155: Use flat bindings with static keys. For nested, computed or rest bindings, await the result in a temporary and read its properties or elements.',
      caught: 'HS-1155: Use catch (error) and read error.message instead of destructuring the error.',
      loopBinding: 'HS-1155: Use a single identifier per let or const binding in suspending loop headers. Read properties or elements in the loop body.',
      delegate: 'HS-1155: Async generators cannot use yield*. Yield each item explicitly.',
      mutable: "HS-1155: Async arrows cannot capture reassigned local '{{name}}' by reference. Store it in a const object and read or write state.{{name}} instead.",
      name: "HS-1155: Rename '{{name}}' to a unique name that does not start with __hs.",
      long: 'HS-1155: roLongInteger cannot be stored in async state. Compute it in a synchronous helper.',
      nestedVar: 'HS-1155: Declare this variable with let/const at the top level of the async function.',
      complex: 'HS-1156: More than 200 async blocks. Split the work into smaller async functions.',
    },
  },
  create(context) {
    const enabled = context.options[0]?.enableAsyncAwait === true;
    const source = context.sourceCode;
    const suspending = new Map<Node, Rule.Node>();
    const blocks = new Map<Fn, number>();
    const nestedVars = new Map<Node, Pattern>();

    function reportKeyword(node: Rule.Node, messageId: string) {
      if (node.type === 'YieldExpression') return context.report({ node, messageId });
      const token = node.type === 'ForOfStatement'
        ? source.getFirstToken(node, { skip: 1 })
        : source.getFirstToken(node, { filter: token => token.value === 'async' || token.value === 'await' });
      context.report({ node, messageId, loc: token?.loc ?? node.loc! });
    }

    function markSuspension(node: Rule.Node) {
      const yielding = node.type === 'YieldExpression';
      if (!enabled && yielding) return;
      let parent = node;
      let added = 1;
      while (parent && !isFunction(parent)) {
        if (!suspending.has(parent)) {
          if (parent.type === 'IfStatement') added += parent.alternate ? 3 : 2;
          if (parent.type === 'TryStatement') added += 3;
          suspending.set(parent, node);
        }
        parent = parent.parent;
      }
      if (!enabled) return reportKeyword(node, 'awaitNotSupported');
      if (!parent?.async) {
        if (!yielding) reportKeyword(node, 'outside');
        return;
      }
      blocks.set(parent, (blocks.get(parent) ?? 1) + added);
    }

    function checkExpression(expression: Node | null | undefined) {
      const node = unwrap(expression);
      if (!node) return;
      const at = suspending.get(node);
      if (!at) return;
      switch (node.type) {
        case 'AwaitExpression':
          return checkExpression(node.argument);
        case 'YieldExpression':
          if (node.delegate) return context.report({ node, messageId: 'delegate' });
          return checkExpression(node.argument);
        case 'ConditionalExpression':
          checkExpression(node.test);
          checkExpression(node.consequent);
          return checkExpression(node.alternate);
        case 'LogicalExpression':
          checkExpression(node.left);
          return checkExpression(node.right);
        case 'ArrayExpression':
          if (node.elements.some(item => !item || item.type === 'SpreadElement')) break;
          return node.elements.forEach(checkExpression);
        case 'ChainExpression':
          return reportKeyword(at, 'conditional');
        case 'CallExpression':
          if (suspending.has(node.callee) || node.arguments.some(arg => arg.type === 'SpreadElement')) break;
          return node.arguments.forEach(checkExpression);
      }
      reportKeyword(at, 'position');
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
      if (enabled) checkCaptures(fn);
      if (!fn.async) return;
      if (fn.type === 'FunctionDeclaration' && source.getAncestors(fn).some(isFunction)) return;
      if (!enabled) {
        if (!fn.generator && !suspending.has(fn.body)) {
          reportKeyword(fn.parent.type === 'MethodDefinition' ? fn.parent : fn, 'asyncDisabled');
        }
        return;
      }
      if (fn.type === 'FunctionExpression') {
        if (fn.parent.type !== 'MethodDefinition') return reportKeyword(fn, 'expression');
        if (fn.parent.static) return context.report({ node: fn.parent.key, messageId: 'static' });
      }
      const loweredParam = fn.params.some(p => fn.type === 'ArrowFunctionExpression'
        ? p.type === 'AssignmentPattern' || p.type === 'ObjectPattern'
        : p.type === 'AssignmentPattern' && p.left.type === 'ObjectPattern');
      if (!fn.generator && !blocks.has(fn) && !loweredParam) return;
      if ((blocks.get(fn) ?? 0) > 200) context.report({ node: fn, messageId: 'complex' });

      const names = new Set<string>();
      function binding(node: Identifier, allowRename = false) {
        const name = node.name;
        if (/^:\s*roLongInteger\b/.test(source.getText(node).slice(name.length))) {
          context.report({ node, messageId: 'long' });
        }
        if (/^__hs/i.test(name) || (!allowRename && names.has(name))) {
          context.report({ node, messageId: 'name', data: { name } });
        }
        names.add(name);
      }

      function pattern(node: Pattern, parameter = false) {
        const messageId = parameter ? 'parameter' : 'pattern';
        if (node.type === 'Identifier') return binding(node);
        if (node.type !== 'ObjectPattern' && (parameter || node.type !== 'ArrayPattern')) {
          return context.report({ node, messageId });
        }
        for (const part of node.type === 'ArrayPattern' ? node.elements : node.properties) {
          if (!part) continue;
          if (part.type === 'RestElement' || (part.type === 'Property' && part.computed)) {
            context.report({ node: part, messageId });
            continue;
          }
          const value = part.type === 'Property' ? part.value : part;
          const target = value.type === 'AssignmentPattern' ? value.left : value;
          const at = value.type === 'AssignmentPattern' && suspending.get(value.right);
          if (target.type !== 'Identifier') context.report({ node: target, messageId });
          else if (at) reportKeyword(at, 'bindingDefault');
          else binding(target);
        }
      }

      function loopBindings(node: VariableDeclaration | Pattern) {
        if (node.type !== 'VariableDeclaration') {
          context.report({ node, messageId: 'loopBinding' });
          return false;
        }
        if (node.kind === 'var') {
          context.report({ node: node.declarations[0].id, messageId: 'nestedVar' });
          return false;
        }
        for (const { id } of node.declarations) {
          if (id.type !== 'Identifier') {
            context.report({ node: id, messageId: 'loopBinding' });
            return false;
          }
          binding(id, true);
        }
        return true;
      }

      function branch(stmt: Statement) {
        if (stmt.type === 'BlockStatement') stmt.body.forEach(checkStatement);
        else checkStatement(stmt);
      }

      function checkStatement(stmt: Statement) {
        const at = suspending.get(stmt);
        if (stmt.type === 'VariableDeclaration') {
          if (stmt.declarations.length > 1 && at) return reportKeyword(at, 'position');
          for (const { id, init } of stmt.declarations) {
            if (id.type === 'Identifier') binding(id);
            else if ((stmt.kind === 'let' || stmt.kind === 'const') && unwrap(init)?.type === 'AwaitExpression') pattern(id);
            else context.report({ node: id, messageId: 'binding' });
            checkExpression(init);
          }
          return;
        }
        if (!at) {
          const nestedVar = nestedVars.get(stmt);
          if (nestedVar) context.report({ node: nestedVar, messageId: 'nestedVar' });
          return;
        }
        switch (stmt.type) {
          case 'BlockStatement':
            return branch(stmt);
          case 'ExpressionStatement': {
            const expr = stmt.expression;
            if (expr.type === 'AssignmentExpression' && expr.operator === '=' && !suspending.has(expr.left)) {
              return checkExpression(expr.right);
            }
            return checkExpression(expr);
          }
          case 'ReturnStatement':
            return checkExpression(stmt.argument);
          case 'IfStatement':
            checkExpression(stmt.test);
            branch(stmt.consequent);
            if (stmt.alternate) branch(stmt.alternate);
            return;
          case 'TryStatement':
            branch(stmt.block);
            if (stmt.handler) {
              const param = stmt.handler.param;
              if (param?.type === 'Identifier') binding(param, true);
              else if (param) context.report({ node: param, messageId: 'caught' });
              branch(stmt.handler.body);
            }
            if (stmt.finalizer) {
              const nestedVar = nestedVars.get(stmt.finalizer);
              if (nestedVar) context.report({ node: nestedVar, messageId: 'nestedVar' });
              else checkStatement(stmt.finalizer);
            }
            return;
          case 'ForOfStatement':
            if (stmt.await && !acceptsForAwait(context, stmt.right)) return reportKeyword(at, 'iterable');
            if (!loopBindings(stmt.left)) return;
            checkExpression(stmt.right);
            return branch(stmt.body);
          case 'ForStatement':
          case 'WhileStatement':
          case 'DoWhileStatement': {
            if ((stmt.type === 'ForStatement' && fn.generator) || (stmt.type === 'DoWhileStatement' && !fn.generator)) {
              return reportKeyword(at, 'loop');
            }
            const init = stmt.type === 'ForStatement' ? stmt.init : undefined;
            const update = stmt.type === 'ForStatement' ? stmt.update : undefined;
            const header = (init && suspending.get(init)) || (stmt.test && suspending.get(stmt.test)) ||
              (update && suspending.get(update));
            if (header) return reportKeyword(header, fn.generator ? 'position' : 'header');
            if (init?.type === 'VariableDeclaration' && !loopBindings(init)) return;
            return branch(stmt.body);
          }
          case 'ForInStatement':
            return reportKeyword(at, 'loop');
          case 'SwitchStatement':
            return reportKeyword(at, 'switch');
          default:
            return reportKeyword(at, 'position');
        }
      }

      for (const param of fn.params) pattern(param.type === 'AssignmentPattern' ? param.left : param, true);
      if (fn.body.type === 'BlockStatement') branch(fn.body);
      else checkExpression(fn.body);
    }

    return {
      AwaitExpression: markSuspension,
      YieldExpression: markSuspension,
      VariableDeclaration(node) {
        if (!enabled || node.kind !== 'var') return;
        for (let parent = node.parent; parent && !isFunction(parent) && !nestedVars.has(parent); parent = parent.parent) {
          nestedVars.set(parent, node.declarations[0].id);
        }
      },
      ForOfStatement(node) {
        if (node.await) markSuspension(node);
      },
      'FunctionDeclaration:exit': checkFunction,
      'FunctionExpression:exit': checkFunction,
      'ArrowFunctionExpression:exit': checkFunction,
    };
  },
};

export default rule;
