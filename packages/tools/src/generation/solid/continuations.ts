// hs:exclude-from-platform roku
import * as ts from 'typescript';
import { unsupported } from './anchors.js';

const f = ts.factory;
const id = f.createIdentifier;
const call = (name: string, args: ts.Expression[]) => f.createCallExpression(id(name), undefined, args);
const arrow = (body: ts.ConciseBody, arg?: ts.BindingName) => f.createArrowFunction(undefined, undefined,
  arg ? [f.createParameterDeclaration(undefined, undefined, arg)] : [], undefined, undefined, body);

/**
 * A small continuation transform for straight-line awaits. It runs before symbol
 * resolution, so captures created by a continuation use the normal HSC cell pass.
 * Unsupported structured control flow stays a diagnostic, never a blocking wait.
 */
export const lowerAsync: ts.TransformerFactory<ts.SourceFile> = context => {
  let sequence = 0;
  function firstAwait(node: ts.Node): ts.AwaitExpression | undefined {
    if (ts.isFunctionLike(node)) return undefined;
    if (ts.isAwaitExpression(node)) return firstAwait(node.expression) ?? node;
    return ts.forEachChild(node, firstAwait);
  }
  function loopExit(node: ts.Node): ts.Node | undefined {
    if (ts.isFunctionLike(node)) return undefined;
    if (ts.isReturnStatement(node) || ts.isBreakStatement(node) || ts.isContinueStatement(node)) return node;
    return ts.forEachChild(node, loopExit);
  }
  function unwrap(value?: ts.Expression) {
    while (value && ts.isParenthesizedExpression(value)) value = value.expression;
    return value;
  }

  // A nested choice must also keep its requests inside the selected arm.
  function choose(value: ts.ConditionalExpression, join?: string): ts.IfStatement {
    const branch = (arm: ts.Expression) => {
      const inner = unwrap(arm);
      if (inner && ts.isConditionalExpression(inner) && !firstAwait(inner.condition)) {
        return f.createBlock([choose(inner, join)], true);
      }
      return resume([f.createReturnStatement(join ? call(join, [arm]) : arm)]);
    };
    return f.createIfStatement(value.condition, branch(value.whenTrue), branch(value.whenFalse));
  }

  function resume(list: readonly ts.Statement[]): ts.Block {
    const before: ts.Statement[] = [];
    for (const [i, statement] of list.entries()) {
      // Evaluate only the chosen branch. Pulling its first await out of a
      // conditional would issue a request even on a cache hit. Share one
      // continuation so consecutive lookups don't duplicate the entire tail.
      const decl = ts.isVariableStatement(statement) && statement.declarationList.declarations.length === 1
        ? statement.declarationList.declarations[0] : undefined;
      const value = unwrap(ts.isReturnStatement(statement) ? statement.expression : decl?.initializer);
      if (value && ts.isConditionalExpression(value) && !firstAwait(value.condition) && firstAwait(value)) {
        if (!decl || !ts.isVariableStatement(statement)) {
          before.push(choose(value));
          return f.createBlock(before, true);
        }
        const join = 'hsChoose' + (++sequence);
        const selected = id('hsSelected' + sequence);
        const bind = f.updateVariableStatement(statement, statement.modifiers, f.updateVariableDeclarationList(
          statement.declarationList, [f.updateVariableDeclaration(decl, decl.name, decl.exclamationToken, decl.type, selected)]));
        const continuation = arrow(resume([bind, ...list.slice(i + 1)]), selected);
        before.push(f.createVariableStatement(undefined, f.createVariableDeclarationList([
          f.createVariableDeclaration(join, undefined, undefined, continuation),
        ], ts.NodeFlags.Const)));
        before.push(choose(value, join));
        return f.createBlock(before, true);
      }
      if (ts.isForOfStatement(statement) && statement.awaitModifier) unsupported(statement, 'Async iteration is unsupported');
      if (ts.isForOfStatement(statement) && firstAwait(statement.statement) && ts.isVariableDeclarationList(statement.initializer)) {
        const source = statement.statement;
        const exit = loopExit(source) ?? firstAwait(statement.expression);
        if (exit) unsupported(exit, 'Expected a sequential for-of without early exits or an awaited iterable');
        const body = resume(ts.isBlock(source) ? source.statements : [source]);
        const loop = call('hsSequential', [statement.expression, arrow(body, statement.initializer.declarations[0].name)]);
        before.push(f.createReturnStatement(call('hsThen', [loop, arrow(resume(list.slice(i + 1)))])));
        return f.createBlock(before, true);
      }
      if (ts.isTryStatement(statement) && firstAwait(statement) && !statement.finallyBlock) {
        const catcher = statement.catchClause;
        // A returned value (including undefined) must skip the trailing statements.
        // Only normal fall-through resolves to this private marker.
        const tail = list.slice(i + 1);
        const marker = id('hsFallthrough' + (++sequence));
        if (tail.length) before.push(f.createVariableStatement(undefined, f.createVariableDeclarationList([
          f.createVariableDeclaration(marker, undefined, undefined, f.createObjectLiteralExpression([])),
        ], ts.NodeFlags.Const)));
        const block = (body: ts.Block) => resume(tail.length ?
          [...body.statements, f.createReturnStatement(marker)] : body.statements);
        const task = call('hsAttempt', [arrow(block(statement.tryBlock))]);
        const recovered = catcher ? call('hsThen', [task, id('undefined'),
          arrow(block(catcher.block), catcher.variableDeclaration?.name ?? id('hsReason'))]) : task;
        before.push(f.createReturnStatement(tail.length ? call('hsAfterTry', [recovered, marker, arrow(resume(tail))]) : recovered));
        return f.createBlock(before, true);
      }
      if (ts.isIfStatement(statement) && firstAwait(statement) && !firstAwait(statement.expression)) {
        // A suspended arm must resume at the join. Explicit returns skip that join.
        const tail = list.slice(i + 1);
        const marker = id('hsFallthrough' + (++sequence));
        const nested = (s?: ts.Statement) => {
          const statements = s ? ts.isBlock(s) ? s.statements : [s] : [];
          return resume(tail.length ? [...statements, f.createReturnStatement(marker)] : statements);
        };
        const branch = f.updateIfStatement(statement, statement.expression, nested(statement.thenStatement), nested(statement.elseStatement));
        if (!tail.length) before.push(branch);
        else {
          before.push(f.createVariableStatement(undefined, f.createVariableDeclarationList([
            f.createVariableDeclaration(marker, undefined, undefined, f.createObjectLiteralExpression([])),
          ], ts.NodeFlags.Const)));
          const task = call('hsAttempt', [arrow(f.createBlock([branch], true))]);
          before.push(f.createReturnStatement(call('hsAfterTry', [task, marker, arrow(resume(tail))])));
        }
        return f.createBlock(before, true);
      }
      if (ts.isVariableStatement(statement) || ts.isReturnStatement(statement) || ts.isExpressionStatement(statement)
        || ts.isIfStatement(statement)) {
        const wait = firstAwait(statement);
        if (wait) {
          const binding = id('hsResult' + (++sequence));
          const rewrite: ts.Visitor = node => node === wait ? binding : ts.visitEachChild(node, rewrite, context);
          const rest = list.slice(i + 1);
          if (!ts.isExpressionStatement(statement) || statement.expression !== wait) {
            rest.unshift(ts.visitNode(statement, rewrite, ts.isStatement));
          }
          before.push(f.createReturnStatement(call('hsThen', [wait.expression, arrow(resume(rest), binding)])));
          return f.createBlock(before, true);
        }
      }
      const unhandled = firstAwait(statement);
      if (unhandled) unsupported(unhandled, 'Unsupported await in ' + ts.SyntaxKind[statement.kind]);
      before.push(statement);
    }
    return f.createBlock(before, true);
  }
  function visit(n: ts.Node): ts.VisitResult<ts.Node> {
    // Fetch transfers text in one response, so reading the completed body is synchronous.
    if (ts.isAwaitExpression(n) && ts.isCallExpression(n.expression) && ts.isPropertyAccessExpression(n.expression.expression)
      && n.expression.expression.name.text === 'text' && !firstAwait(n.expression.expression.expression)) {
      return call('hsTakeText', [ts.visitNode(n.expression.expression.expression, visit, ts.isExpression)]);
    }
    if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) && n.body
      && n.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      if (!ts.isArrowFunction(n) && n.asteriskToken) return undefined;
      const mods = (ts.getModifiers(n) ?? []).filter(m => m.kind !== ts.SyntaxKind.AsyncKeyword);
      const source = ts.visitNode(n.body, visit, (x): x is ts.ConciseBody => ts.isBlock(x) || ts.isExpression(x));
      const work = resume(ts.isBlock(source) ? source.statements : [f.createReturnStatement(source)]);
      const body = f.createBlock([f.createReturnStatement(call('hsAttempt', [arrow(work)]))], true);
      if (ts.isArrowFunction(n)) return f.updateArrowFunction(n, mods, n.typeParameters, n.parameters, undefined, n.equalsGreaterThanToken, body);
      if (ts.isFunctionExpression(n)) return f.updateFunctionExpression(n, mods, undefined, n.name, n.typeParameters, n.parameters, undefined, body);
      return f.updateFunctionDeclaration(n, mods, undefined, n.name, n.typeParameters, n.parameters, undefined, body);
    }
    return ts.visitEachChild(n, visit, context);
  }
  return root => ts.visitNode(root, visit, ts.isSourceFile);
};
