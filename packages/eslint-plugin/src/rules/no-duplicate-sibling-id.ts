import { Rule } from 'eslint';
import * as ts from 'typescript';
import { getHosannaTypeServices, isHosannaType, unwrapHosannaExpression } from '../utils/hosanna-view-types';

interface ExtractedId {
  id: string;
  node: ts.Node;
}

interface SlotContributions {
  definite: Map<string, ts.Node>;
  conditional: Map<string, ts.Node>;
}

const VIEW_API_FILE_RE = /\/hosanna-ui\/views\/lib\/view-api(?:\.d)?\.ts$/;
const GENERATED_STRUCT_FILE_RE = /-generated-struct(?:\.d)?\.ts$/;
const STATE_MUTATION_FLUENT_METHODS = new Set(['setState', 'applyInitialState', 'configure', 'assign']);

function nameOf(name: ts.PropertyName | undefined): string | undefined {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name) && ts.isStringLiteralLike(name.expression)) return name.expression.text;
  return undefined;
}

function staticNonEmptyString(node: ts.Expression): string | undefined {
  const unwrapped = unwrapHosannaExpression(node) as ts.Expression;
  if (ts.isStringLiteralLike(unwrapped) && unwrapped.text.length > 0) {
    return unwrapped.text;
  }
  return undefined;
}

function isNodeInside(inner: ts.Node, outer: ts.Node): boolean {
  return inner.getSourceFile() === outer.getSourceFile()
    && inner.pos >= outer.pos
    && inner.end <= outer.end;
}

function mergeBranchContributions(first: SlotContributions, second: SlotContributions): SlotContributions {
  const definite = new Map<string, ts.Node>();
  const conditional = new Map<string, ts.Node>();

  for (const [id, node] of first.definite) {
    if (second.definite.has(id)) {
      definite.set(id, node);
    } else {
      conditional.set(id, node);
    }
  }
  for (const [id, node] of second.definite) {
    if (!definite.has(id) && !conditional.has(id)) {
      conditional.set(id, node);
    }
  }
  for (const [id, node] of first.conditional) {
    if (!definite.has(id) && !conditional.has(id)) {
      conditional.set(id, node);
    }
  }
  for (const [id, node] of second.conditional) {
    if (!definite.has(id) && !conditional.has(id)) {
      conditional.set(id, node);
    }
  }

  return { definite, conditional };
}

function emptyContributions(): SlotContributions {
  return { definite: new Map(), conditional: new Map() };
}

function allConditional(contributions: SlotContributions): SlotContributions {
  const conditional = new Map<string, ts.Node>();
  for (const [id, node] of contributions.definite) conditional.set(id, node);
  for (const [id, node] of contributions.conditional) {
    if (!conditional.has(id)) conditional.set(id, node);
  }
  return { definite: new Map(), conditional };
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow duplicate static IDs in a single Hosanna view declaration tree.',
    },
    schema: [],
    messages: {
      duplicateSiblingId: 'Duplicate view id "{{id}}" in one getViews() tree. Nested groups share the same subView lookup. Give each SceneGraph child a unique ID.',
    },
  },
  create(context) {
    const services = getHosannaTypeServices(context);
    if (!services) return {};

    const { checker } = services;
    const sourceCode = context.sourceCode;
    const reported = new Set<ts.Node>();
    const checkedArrays = new Map<ts.ArrayLiteralExpression, SlotContributions>();
    const referenceCounts = new Map<ts.Symbol, number>();

    function referenceCount(symbol: ts.Symbol, source: ts.SourceFile): number {
      const existing = referenceCounts.get(symbol);
      if (existing !== undefined) return existing;
      let count = 0;
      function visit(node: ts.Node): void {
        if (ts.isIdentifier(node) && checker.getSymbolAtLocation(node) === symbol &&
            !(ts.isVariableDeclaration(node.parent) && node.parent.name === node)) {
          count++;
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      referenceCounts.set(symbol, count);
      return count;
    }

    function resolveConst(node: ts.Expression, seen = new Set<ts.Node>()): ts.Expression {
      const unwrapped = unwrapHosannaExpression(node) as ts.Expression;
      if (seen.has(unwrapped)) return unwrapped;
      seen.add(unwrapped);
      if (ts.isIdentifier(unwrapped)) {
        const symbol = checker.getSymbolAtLocation(unwrapped);
        const declaration = symbol?.valueDeclaration;
        if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer &&
            ts.isVariableDeclarationList(declaration.parent) && (declaration.parent.flags & ts.NodeFlags.Const) &&
            declaration.getSourceFile() === unwrapped.getSourceFile()) {
          const initializer = unwrapHosannaExpression(declaration.initializer);
          const isReferenceValue = ts.isObjectLiteralExpression(initializer)
            || ts.isArrayLiteralExpression(initializer)
            || ts.isCallExpression(initializer);
          if (isReferenceValue && symbol && referenceCount(symbol, unwrapped.getSourceFile()) !== 1) {
            return unwrapped;
          }
          return resolveConst(declaration.initializer, seen);
        }
      }
      return unwrapped;
    }

    function signatureFile(call: ts.CallExpression): string | undefined {
      const declaration = checker.getResolvedSignature(call)?.getDeclaration();
      return declaration?.getSourceFile().fileName.replace(/\\/g, '/');
    }

    function isViewStructFluentFile(file: string | undefined): boolean {
      return Boolean(file && (VIEW_API_FILE_RE.test(file) || GENERATED_STRUCT_FILE_RE.test(file)));
    }

    function isGeneratedStructFactory(call: ts.CallExpression): boolean {
      const file = signatureFile(call);
      return Boolean(file && GENERATED_STRUCT_FILE_RE.test(file));
    }

    function extractIdFromObjectLiteral(
      obj: ts.ObjectLiteralExpression,
      seen: Set<ts.Node>,
    ): { hasExplicitId: boolean; hasOpaqueSpread: boolean; extracted?: ExtractedId } {
      let hasExplicitId = false;
      let hasOpaqueSpread = false;
      let extracted: ExtractedId | undefined;

      for (const prop of obj.properties) {
        if (ts.isSpreadAssignment(prop)) {
          const spreadValue = resolveConst(prop.expression, new Set(seen));
          if (ts.isObjectLiteralExpression(spreadValue) && !seen.has(spreadValue)) {
            const nestedSeen = new Set(seen).add(spreadValue);
            const nested = extractIdFromObjectLiteral(spreadValue, nestedSeen);
            if (nested.hasOpaqueSpread) {
              hasOpaqueSpread = true;
              extracted = undefined;
            }
            if (nested.hasExplicitId) {
              hasExplicitId = true;
              extracted = nested.extracted;
            }
          } else {
            hasOpaqueSpread = true;
            extracted = undefined;
          }
          continue;
        }
        if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) continue;
        if (nameOf(prop.name) !== 'id') continue;

        hasExplicitId = true;
        const valueExpr = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name;
        const str = staticNonEmptyString(valueExpr);
        extracted = str !== undefined ? { id: str, node: valueExpr } : undefined;
      }

      return { hasExplicitId, hasOpaqueSpread, extracted };
    }

    function extractViewId(node: ts.Expression, seen = new Set<ts.Node>()): ExtractedId | undefined {
      const value = resolveConst(node, new Set(seen));
      if (seen.has(value) || !ts.isCallExpression(value)) return undefined;
      if (!isHosannaType(checker, checker.getTypeAtLocation(value), ['ViewStruct'])) return undefined;

      const nextSeen = new Set(seen).add(value);
      const callee = unwrapHosannaExpression(value.expression);

      if (ts.isPropertyAccessExpression(callee) &&
          isHosannaType(checker, checker.getTypeAtLocation(callee.expression), ['ViewStruct'])) {
        if (!isViewStructFluentFile(signatureFile(value))) return undefined;
        const method = callee.name.text;
        if (method === 'id') {
          const arg = value.arguments[0];
          if (!arg) return undefined;
          const str = staticNonEmptyString(arg);
          return str !== undefined ? { id: str, node: arg } : undefined;
        }
        if (STATE_MUTATION_FLUENT_METHODS.has(method)) {
          const arg = value.arguments[0];
          if (!arg) return undefined;
          const argValue = resolveConst(arg, new Set(nextSeen));
          if (!ts.isObjectLiteralExpression(argValue)) return undefined;
          const objInfo = extractIdFromObjectLiteral(argValue, nextSeen);
          if (objInfo.hasExplicitId) return objInfo.extracted;
          if (objInfo.hasOpaqueSpread) return undefined;
          return extractViewId(callee.expression, nextSeen);
        }
        return extractViewId(callee.expression, nextSeen);
      }

      if (!isGeneratedStructFactory(value)) return undefined;

      let extracted: ExtractedId | undefined;
      for (const arg of value.arguments) {
        const argValue = resolveConst(arg, new Set(nextSeen));
        if (!ts.isObjectLiteralExpression(argValue)) continue;
        const objInfo = extractIdFromObjectLiteral(argValue, nextSeen);
        if (objInfo.hasOpaqueSpread) {
          extracted = undefined;
        }
        if (objInfo.hasExplicitId) {
          extracted = objInfo.extracted;
        }
      }
      return extracted;
    }

    function reportDuplicate(id: string, idNode: ts.Node, slotNode: ts.Node): void {
      const target = isNodeInside(idNode, slotNode) ? idNode : slotNode;
      if (reported.has(target)) return;
      reported.add(target);
      context.report({
        loc: {
          start: sourceCode.getLocFromIndex(target.getStart()),
          end: sourceCode.getLocFromIndex(target.getEnd()),
        },
        messageId: 'duplicateSiblingId',
        data: { id },
      });
    }

    function childContributions(node: ts.Expression, seen: Set<ts.Node>): SlotContributions {
      const value = resolveConst(node, new Set(seen));
      if (seen.has(value) || !ts.isCallExpression(value)) return emptyContributions();
      const callee = unwrapHosannaExpression(value.expression);
      const nextSeen = new Set(seen).add(value);
      if (ts.isPropertyAccessExpression(callee) && isViewStructFluentFile(signatureFile(value))
        && isHosannaType(checker, checker.getTypeAtLocation(callee.expression), ['ViewStruct'])) {
        if (callee.name.text === 'children') {
          return value.arguments.length ? analyzeSpreadExpression(value.arguments[0], nextSeen) : emptyContributions();
        }
        return childContributions(callee.expression, nextSeen);
      }
      if (!isGeneratedStructFactory(value)) return emptyContributions();
      const signature = checker.getResolvedSignature(value);
      const index = signature?.parameters.findIndex(parameter => parameter.name === 'children') ?? -1;
      const children = index >= 0 ? value.arguments[index] : undefined;
      return children ? analyzeSpreadExpression(children, nextSeen) : emptyContributions();
    }

    function collectElementContributions(node: ts.Expression, seen: Set<ts.Node>): SlotContributions {
      const unwrapped = resolveConst(node, new Set(seen));
      if (seen.has(unwrapped)) return emptyContributions();
      const nextSeen = new Set(seen).add(unwrapped);
      if (ts.isConditionalExpression(unwrapped)) {
        const whenTrue = collectElementContributions(unwrapped.whenTrue, nextSeen);
        const whenFalse = collectElementContributions(unwrapped.whenFalse, nextSeen);
        return mergeBranchContributions(whenTrue, whenFalse);
      }
      if (ts.isBinaryExpression(unwrapped)) {
        const op = unwrapped.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
          return allConditional(collectElementContributions(unwrapped.right, nextSeen));
        }
        if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
          const left = collectElementContributions(unwrapped.left, nextSeen);
          const right = collectElementContributions(unwrapped.right, nextSeen);
          return mergeBranchContributions(left, right);
        }
      }
      const extracted = extractViewId(unwrapped, seen);
      const children = childContributions(unwrapped, seen);
      if (!extracted) return children;
      const { id, node: idNode } = extracted;
      const duplicate = children.definite.get(id) ?? children.conditional.get(id);
      if (duplicate) reportDuplicate(id, duplicate, unwrapped);
      const definite = new Map(children.definite);
      const conditional = new Map(children.conditional);
      definite.set(id, idNode);
      conditional.delete(id);
      return { definite, conditional };
    }

    function analyzeSpreadExpression(node: ts.Expression, seen: Set<ts.Node>): SlotContributions {
      const value = resolveConst(node, new Set(seen));
      if (seen.has(value)) return emptyContributions();

      if (ts.isArrayLiteralExpression(value)) {
        return analyzeSiblingArray(value, new Set(seen).add(value));
      }
      if (ts.isConditionalExpression(value)) {
        const nextSeen = new Set(seen).add(value);
        const whenTrue = analyzeSpreadExpression(value.whenTrue, nextSeen);
        const whenFalse = analyzeSpreadExpression(value.whenFalse, nextSeen);
        return mergeBranchContributions(whenTrue, whenFalse);
      }
      if (ts.isBinaryExpression(value)) {
        const op = value.operatorToken.kind;
        const nextSeen = new Set(seen).add(value);
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
          return allConditional(analyzeSpreadExpression(value.right, nextSeen));
        }
        if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
          const left = analyzeSpreadExpression(value.left, nextSeen);
          const right = analyzeSpreadExpression(value.right, nextSeen);
          return mergeBranchContributions(left, right);
        }
      }
      return emptyContributions();
    }

    function analyzeSiblingArray(
      arrayNode: ts.ArrayLiteralExpression,
      seen: Set<ts.Node>,
    ): SlotContributions {
      const cached = checkedArrays.get(arrayNode);
      if (cached) return cached;

      const seenDefinite = new Set<string>();
      const seenConditional = new Set<string>();
      const totalDefinite = new Map<string, ts.Node>();
      const totalConditional = new Map<string, ts.Node>();

      for (const element of arrayNode.elements) {
        if (ts.isOmittedExpression(element)) continue;

        const contributions = ts.isSpreadElement(element)
          ? analyzeSpreadExpression(element.expression, seen)
          : collectElementContributions(element, seen);

        for (const [id, idNode] of contributions.definite) {
          if (seenDefinite.has(id) || seenConditional.has(id)) {
            reportDuplicate(id, idNode, element);
          }
          seenDefinite.add(id);
          if (!totalDefinite.has(id)) {
            totalDefinite.set(id, idNode);
          }
          totalConditional.delete(id);
        }

        for (const [id, idNode] of contributions.conditional) {
          if (seenDefinite.has(id)) {
            reportDuplicate(id, idNode, element);
          }
          seenConditional.add(id);
          if (!totalDefinite.has(id) && !totalConditional.has(id)) {
            totalConditional.set(id, idNode);
          }
        }
      }

      const result = { definite: totalDefinite, conditional: totalConditional };
      checkedArrays.set(arrayNode, result);
      return result;
    }

    function checkChildArrayExpression(node: ts.Expression, seen = new Set<ts.Node>()): void {
      const value = resolveConst(node, new Set(seen));
      if (seen.has(value)) return;
      const nextSeen = new Set(seen).add(value);

      if (ts.isArrayLiteralExpression(value)) {
        analyzeSiblingArray(value, nextSeen);
        return;
      }
      if (ts.isConditionalExpression(value)) {
        checkChildArrayExpression(value.whenTrue, nextSeen);
        checkChildArrayExpression(value.whenFalse, nextSeen);
        return;
      }
      if (ts.isBinaryExpression(value)) {
        const op = value.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
          checkChildArrayExpression(value.right, nextSeen);
        } else if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
          checkChildArrayExpression(value.left, nextSeen);
          checkChildArrayExpression(value.right, nextSeen);
        }
      }
    }

    function checkGetViewsFunction(fn: ts.MethodDeclaration | ts.ArrowFunction | ts.FunctionExpression): void {
      if (!fn.body) return;
      if (!ts.isBlock(fn.body)) {
        checkChildArrayExpression(fn.body);
        return;
      }
      function visit(node: ts.Node): void {
        if (ts.isReturnStatement(node) && node.expression) {
          checkChildArrayExpression(node.expression);
          return;
        }
        if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
        ts.forEachChild(node, visit);
      }
      ts.forEachChild(fn.body, visit);
    }

    function checkClass(node: Rule.Node): void {
      const cls = services!.nodeAt(node);
      if (!ts.isClassLike(cls) || !isHosannaType(checker, checker.getTypeAtLocation(cls), ['BaseView'])) {
        return;
      }
      for (const member of cls.members) {
        if (nameOf(member.name) !== 'getViews') continue;
        if (ts.isMethodDeclaration(member)) {
          checkGetViewsFunction(member);
        } else if (ts.isPropertyDeclaration(member) && member.initializer) {
          const init = unwrapHosannaExpression(member.initializer);
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
            checkGetViewsFunction(init);
          }
        }
      }
    }

    return {
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      CallExpression(node) {
        const call = services.nodeAt(node);
        if (!ts.isCallExpression(call) || call.arguments.length === 0) return;
        if (!isHosannaType(checker, checker.getTypeAtLocation(call), ['ViewStruct'])) return;

        const callee = unwrapHosannaExpression(call.expression);
        const isFluentChildren = ts.isPropertyAccessExpression(callee)
          && callee.name.text === 'children'
          && isHosannaType(checker, checker.getTypeAtLocation(callee.expression), ['ViewStruct'])
          && isViewStructFluentFile(signatureFile(call));

        if (!isFluentChildren && !isGeneratedStructFactory(call)) return;

        for (const arg of call.arguments) {
          checkChildArrayExpression(arg);
        }
      },
    };
  },
};

export default rule;
