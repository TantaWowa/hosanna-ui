import { Rule } from 'eslint';
import * as ts from 'typescript';
import { isHosannaDeclaration, unwrapExpression } from '../utils/hosanna-lifecycle-api';
import { getHosannaTypeServices, isHosannaType, isHosannaViewType } from '../utils/hosanna-view-types';

function callbackTarget(handler: ts.Expression, checker: ts.TypeChecker): ts.Expression {
  const seen = new Set<ts.Node>();
  let value = unwrapExpression(handler);
  while (!seen.has(value)) {
    seen.add(value);
    const declaration = checker.getSymbolAtLocation(value)?.valueDeclaration;
    if (!declaration || declaration.getSourceFile() !== handler.getSourceFile()) break;
    if (ts.isIdentifier(value) && ts.isVariableDeclaration(declaration) && declaration.initializer
      && ts.isVariableDeclarationList(declaration.parent) && (declaration.parent.flags & ts.NodeFlags.Const)) {
      value = unwrapExpression(declaration.initializer);
    } else if (ts.isPropertyAccessExpression(value) && ts.isPropertyDeclaration(declaration) && declaration.initializer
      && declaration.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ReadonlyKeyword)) {
      value = unwrapExpression(declaration.initializer);
    } else {
      break;
    }
  }
  return value;
}

function retainsView(handler: ts.Expression, checker: ts.TypeChecker): boolean {
  const value = callbackTarget(handler, checker);
  function isView(node: ts.Node): boolean {
    const type = checker.getTypeAtLocation(node);
    return isHosannaViewType(checker, type) && !isHosannaType(checker, type, ['BaseApp']);
  }

  if (ts.isCallExpression(value) && ts.isPropertyAccessExpression(value.expression)
    && value.expression.name.text === 'bind' && value.arguments.length) {
    return isView(value.arguments[0]);
  }
  if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value)) return false;

  function captures(node: ts.Node, lexicalThis: boolean): boolean {
    if (ts.isClassLike(node) || ts.isTypeNode(node)) return false;
    if (node.kind === ts.SyntaxKind.ThisKeyword) return lexicalThis && isView(node);
    if (ts.isIdentifier(node) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)) {
      const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration;
      if (declaration && (ts.isVariableDeclaration(declaration) || ts.isParameter(declaration))
        && (declaration.pos < value.pos || declaration.end > value.end) && isView(node)) return true;
    }
    const inheritsThis = lexicalThis && (!ts.isFunctionLike(node) || ts.isArrowFunction(node));
    return ts.forEachChild(node, child => captures(child, inheritsThis)) === true;
  }
  return captures(value, true);
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Prevent named fragment callbacks from retaining a screen through the application provider.' },
    schema: [],
    messages: {
      retainedView: 'This fragment callback captures a view. The provider and pooled fragments can retain it after release. Register a module function and use the current callback host or data.',
    },
  },
  create(context) {
    const services = getHosannaTypeServices(context);
    if (!services) return {};
    const { checker, nodeAt } = services;
    return {
      CallExpression(node) {
        const call = nodeAt(node);
        if (!ts.isCallExpression(call) || call.arguments.length < 3) return;
        const callee = unwrapExpression(call.expression);
        const name = ts.isPropertyAccessExpression(callee) ? callee.name : ts.isElementAccessExpression(callee) ? callee.argumentExpression : undefined;
        if (!name || !(ts.isIdentifier(name) || ts.isStringLiteralLike(name)) || name.text !== 'registerViewFragmentCallback') return;
        const declaration = checker.getResolvedSignature(call)?.getDeclaration();
        if (!['IViewFragmentProvider', 'ViewFragmentProvider'].some(owner =>
          isHosannaDeclaration(declaration, 'hosanna-ui/views/lib/ViewFragmentProvider', owner, 'registerViewFragmentCallback'))) return;
        if (retainsView(call.arguments[2], checker)) {
          context.report({ node: node.arguments[2], messageId: 'retainedView' });
        }
      },
    };
  },
};

export default rule;
