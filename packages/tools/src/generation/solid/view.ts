// hs:exclude-from-platform roku
import * as ts from 'typescript';
import * as path from 'node:path';
import { viewMap } from './maps.js';
import { unsupported, type Anchor } from './anchors.js';
import { taskCommands, type SolidExtensions } from './extensions.js';

const primitives = new Set(['createSignal', 'createMemo', 'createEffect', 'createRoot', 'onCleanup', 'batch', 'untrack']);
const timers = new Map(Object.entries({
  setTimeout: 'hsSetTimeout', setInterval: 'hsSetInterval', clearTimeout: 'hsClearTimeout', clearInterval: 'hsClearInterval',
}));
const transport = new Set(['hsFetch', 'hsWebGlobals', 'hsWebApi', 'hsIterable', 'hsIsBlob']);
const resources = new Set(['hsResourceField', 'useTransition', 'startTransition', 'createResource']);
const hardware = new Set(['getDeviceInfo', 'getAppInfo', 'getAppMemoryMonitor', 'getHdmiStatus', 'scaleForDeviceResolution',
  'cecActiveSourceStateToString', 'whenFontReady', 'hsUnavailable', 'hsLogger']);
const extensions = new Set(['getSignalBeacon', 'createStore', 'useInput', 'setUncaughtExceptionHandler', 'enableExceptionTagging', 'createFontReady', 'getFontMeasure', 'useUiResolution', 'useLaunchConfig', 'onMount', 'createUniqueId', 'createSelector', 'on', 'createContext', 'useContext']);
const special = new Set(['Show', 'For', 'Index', 'Match', 'Switch', 'Dynamic', 'ErrorBoundary', 'Suspense']);
const literals = new Set([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword, ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.StringLiteral, ts.SyntaxKind.NoSubstitutionTemplateLiteral]);
const sdkNative = new Map(Object.entries({
  ListPanel: 'managedListPanel', BoundingTracker: 'bounding-tracker', KeyHandler: 'key-handler',
  Focusable: 'focusable', FocusableGroup: 'focusable-group', DynamicKeyGrid: 'KeyGridExt',
  DynamicKeyboard: 'KeyboardExt', DynamicMiniKeyboard: 'MiniKeyboardExt', DynamicPinPad: 'PinPadExt',
}));
const f = ts.factory;
const id = f.createIdentifier;
const str = f.createStringLiteral;
const no = () => id('undefined');
const thunk = (value: ts.Expression) => f.createArrowFunction(undefined, undefined, [], undefined, undefined, value);
const call = (name: string, args: ts.Expression[]) => f.createCallExpression(id(name), undefined, args);
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: true });

export function supportsScreenImport(name: string) {
  return primitives.has(name) || extensions.has(name) || special.has(name) || (resources.has(name) && name !== 'hsResourceField');
}

function plain(n: ts.Expression): boolean {
  return literals.has(n.kind) || ts.isIdentifier(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) ||
    (ts.isArrayLiteralExpression(n) && n.elements.every(plain));
}

export function compileView(source: ts.SourceFile, checker: ts.TypeChecker, anchors: Anchor[], needs: Set<string>,
  exported: string, localPath: (spec: string) => { name: string; path: string }, protectBoot = false, entry = false,
  methods = new Set<string>(), screen = false, installed: SolidExtensions = new Map(), valueType?: (node: ts.Node, props?: boolean) => ts.TypeNode | undefined,
  debug = false) {
  const selfReferences = new Set<ts.Symbol>();
  const asyncCaptures = new Map<ts.Symbol, ts.Block | undefined>();
  const liveBindings = new Set<ts.Symbol>();
  const reserved = new Map<ts.Symbol, string>();
  const externalCallbacks = new Set<string>();
  const installedBindings = new Set<ts.Symbol>();
  const storeReaders = new Set<ts.Symbol>();
  const resourceReaders = new Set<ts.Symbol>();
  let usesDate = false;
  const componentParams = new Set<ts.Symbol>();
  const missing = new Set<string>();
  const headers = new Set<ts.Symbol>();
  const sdk = new Map<string, string>();
  const imports = new Map<string, Set<string>>();
  const helpers = new Set<string>();
  const descriptors = new Set<string>();
  function use(module: string, name: string) {
    const items = imports.get(module) ?? new Set<string>();
    items.add(name);
    imports.set(module, items);
  }
  function helper(name: string, args: ts.Expression[], target?: ts.Node) {
    helpers.add(name);
    // Only the erased SDK call sites are dynamic. Keep the adapter itself typed.
    if (name === 'hsRead' || name === 'hsInvoke' || name === 'hsWebApi' || name === 'hsIterable') {
      const result = target && valueType?.(target);
      const expression = f.createCallExpression(id(name), [result ?? f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)], args);
      return debug && target ? ts.setSourceMapRange(expression, target) : expression;
    }
    if (name === 'hsWebGlobals' || name === 'hsUnavailable' || name === 'hsBuffer' || name === 'hsLogger') {
      return f.createAsExpression(call(name, args), f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword));
    }
    return call(name, args);
  }
  function isProps(n: ts.Identifier) {
    return ['props', 'inputs', 'outputs'].includes(n.text) || componentParams.has(checker.getSymbolAtLocation(n)!);
  }
  function containsView(n: ts.Node): boolean {
    return ts.isJsxElement(n) || ts.isJsxFragment(n) || ts.isJsxSelfClosingElement(n) ||
      (!ts.isFunctionLike(n) && !!ts.forEachChild(n, containsView));
  }
  function symbolOf(n: ts.Identifier) {
    return ts.isShorthandPropertyAssignment(n.parent) ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
  }
  function isAsync(n: ts.Node) {
    return ts.canHaveModifiers(n) && ts.getModifiers(n)?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
  }
  function isWrite(n: ts.Identifier) {
    const parent = n.parent;
    if (ts.isPostfixUnaryExpression(parent)) return true;
    if (ts.isPrefixUnaryExpression(parent)) {
      return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
    }
    return ts.isBinaryExpression(parent) && parent.left === n &&
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
  }
  function recordCapture(n: ts.Identifier) {
    const symbol = symbolOf(n);
    const binding = symbol?.valueDeclaration;
    const d = binding && ts.isBindingElement(binding) && ts.isObjectBindingPattern(binding.parent) ?
      binding.parent.parent : binding;
    if (!symbol || !d || !ts.isVariableDeclaration(d) || d.name === n ||
        !ts.isVariableDeclarationList(d.parent) || !ts.isVariableStatement(d.parent.parent) ||
        d.getSourceFile() !== source) return;
    if (d.initializer && d.initializer.pos <= n.pos && n.end <= d.initializer.end &&
        (ts.isArrowFunction(d.initializer) || ts.isCallExpression(d.initializer))) {
      selfReferences.add(symbol);
    }
    const forward = n.pos < d.pos && d.parent.declarations.length === 1;
    if (!forward && (d.parent.flags & ts.NodeFlags.Const || !ts.isIdentifier(d.name))) return;
    const owner = ts.findAncestor(d, ts.isFunctionLike);
    let fn = ts.findAncestor(n, ts.isFunctionLike);
    if (!owner || fn === owner) return;
    // HSC 1.61 skips captures across an async boundary (HS-1023, HS-1155).
    // A synchronous writer or forward reference already gives all readers a live binding.
    while (fn && fn !== owner && !isAsync(fn)) fn = ts.findAncestor(fn.parent, ts.isFunctionLike);
    if (fn === owner && !isAsync(owner)) {
      if (forward || isWrite(n)) liveBindings.add(symbol);
      return;
    }
    // HSC snapshots later declarations as invalid across an async boundary.
    // Keep just these handles alive from the start of the enclosing block.
    const block = d.parent.parent.parent;
    if (forward && ts.isBlock(block)) asyncCaptures.set(symbol, block);
    else if (!asyncCaptures.has(symbol)) asyncCaptures.set(symbol, undefined);
  }
  function record(n: ts.Node, asyncLocals?: Set<string>) {
    // HSC 1.61 stores locals in one flat async frame (HS-1155). Use the
    // existing symbol aliases only when a second block reuses a name.
    if (ts.isFunctionLike(n)) {
      asyncLocals = isAsync(n) ? new Set() : undefined;
    }
    if (asyncLocals && (ts.isParameter(n) || ts.isVariableDeclaration(n) && !ts.isCatchClause(n.parent)) &&
        ts.isIdentifier(n.name)) {
      const name = n.name.text.toLowerCase();
      const symbol = checker.getSymbolAtLocation(n.name);
      if (symbol && asyncLocals.has(name)) reserved.set(symbol, 'hsLocal' + n.pos + '_' + n.name.text);
      asyncLocals.add(name);
    }
    // A cell template, like any function component, can name its props parameter freely.
    if (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
      const name = ts.isVariableDeclaration(n.parent) ? n.parent.name : n.name;
      const param = n.parameters[0]?.name;
      if (name && ts.isIdentifier(name) && /^[A-Z]/.test(name.text) && param && ts.isIdentifier(param) &&
          n.body && containsView(n.body)) {
        const symbol = checker.getSymbolAtLocation(param);
        if (symbol) componentParams.add(symbol);
      }
    }
    if (ts.isVariableDeclaration(n) && ts.isArrayBindingPattern(n.name) && n.initializer &&
        ts.isCallExpression(n.initializer)) {
      // A named import may be aliased or appear after the component.
      const target = n.initializer.expression;
      const binding = checker.getSymbolAtLocation(target)?.declarations?.[0];
      const factory = binding && ts.isImportSpecifier(binding) ? (binding.propertyName ?? binding.name).text : target.getText();
      const first = n.name.elements[0];
      const taskResource = factory === 'createTaskResource' && binding && ts.isImportSpecifier(binding) &&
        ts.isStringLiteral(binding.parent.parent.parent.moduleSpecifier) &&
        binding.parent.parent.parent.moduleSpecifier.text === '@tantawowa/hosanna-solid';
      if ((factory === 'createStore' || factory === 'createResource' || taskResource) && ts.isBindingElement(first)) {
        const sym = checker.getSymbolAtLocation(first.name);
        if (sym) (factory === 'createStore' ? storeReaders : resourceReaders).add(sym);
      }
    }
    if (ts.isIdentifier(n)) recordCapture(n);
    if (ts.isIdentifier(n) && /^(m|keys|entries|shift|match|repeat|next|run|stop|end|to|step|type|rem|in|goto|line|print|pos|tab|box|exit)$/i.test(n.text)) {
      const symbol = checker.getSymbolAtLocation(n);
      if (symbol?.valueDeclaration && !reserved.has(symbol) && (ts.isVariableDeclaration(symbol.valueDeclaration) ||
        ts.isParameter(symbol.valueDeclaration) || ts.isBindingElement(symbol.valueDeclaration) || ts.isFunctionDeclaration(symbol.valueDeclaration))) {
        reserved.set(symbol, 'hsLocal_' + n.text);
      }
    }
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isNewExpression(n.initializer) &&
        /(^|\.)Headers$/.test(n.initializer.expression.getText())) {
      const symbol = checker.getSymbolAtLocation(n.name);
      if (symbol) headers.add(symbol);
    }
    if (ts.isCallExpression(n) && n.expression.getText() === 'defineAnchorNode') descriptors.add(n.arguments[0].getText());
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const spec = n.moduleSpecifier.text;
      const extension = installed.get(spec);
      if ((extension || spec.startsWith('.')) && n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings)) {
        for (const b of n.importClause.namedBindings.elements) {
          if (extension) {
            const symbol = checker.getSymbolAtLocation(b.name);
            if (symbol) installedBindings.add(symbol);
          } else externalCallbacks.add(b.name.text);
          if (extension && !extension.source) {
            const name = (b.propertyName ?? b.name).text;
            const [target, runtime = name] = extension.bindings.get(name)!.split('#');
            use(target.slice('@hs-src/hosanna-solid/'.length), runtime === b.name.text ? runtime : runtime + ' as ' + b.name.text);
          }
        }
      }
      if (spec.startsWith('@roku-sdk/')) {
        const named = n.importClause?.namedBindings;
        if (named && ts.isNamedImports(named)) {
          for (const binding of named.elements) {
            const name = (binding.propertyName ?? binding.name).text;
            const local = binding.name.text;
            sdk.set(local, name);
            needs.add(spec + ':' + name);
            const item = name === local ? name : name + ' as ' + local;
            if (primitives.has(name)) use('solid', item);
            else if (name === 'getComponentLibraryFactory' || name === 'getDCLComponent') use('libraries', item);
            else if (hardware.has(name)) use('device', item);
            else if (resources.has(name)) use('resources', item);
            else if (extensions.has(name)) use('bindings', item);
            else if (spec.includes('/runtime') && (/^(get|use)/.test(name) || name === 'crypto')) {
              missing.add(local);
              needs.add('unsupported:' + name);
            }
            else if (spec.startsWith('@roku-sdk/flex-grid') && !['Position', 'RemoteKey'].includes(name)) use(screen ? 'hosted-flex-grid' : 'flex-grid', item);
            else if (spec.startsWith('@roku-sdk/slideshow') && name !== 'FocusableSlide') use('slideshow', item);
            else if (name === 'useModal' || spec === '@roku-sdk/navigation' && !['RootFocusBoundary', 'FocusBoundary'].includes(name)) use('navigation', item);
            else if (!special.has(name) && !['enableExceptionTagging', 'registerAnchorNode', 'declareTsComponent',
              'defineAnchorNode', 'FieldType', 'main'].includes(name)) {
              // Component tags are resolved statically below. Remaining imports are linked when referenced.
            }
          }
        }
      }
    }
    ts.forEachChild(n, child => record(child, asyncLocals));
  }
  record(source);
  for (const symbol of liveBindings) asyncCaptures.delete(symbol);
  const asyncForward = new Map<ts.Block, ts.Symbol[]>();
  for (const [symbol, block] of asyncCaptures) {
    if (block) {
      const names = asyncForward.get(block) ?? [];
      names.push(symbol);
      asyncForward.set(block, names);
    }
  }

  const transformed = ts.transform(source, [context => {
    const expr = (n: ts.Expression): ts.Expression => ts.visitNode(n, visit, ts.isExpression);
    function contents(nodes: ts.NodeArray<ts.JsxChild>, data = false, panel = false): ts.Expression[] {
      const result: ts.Expression[] = [];
      for (const node of nodes) {
        if (ts.isJsxText(node)) {
          if (node.text.trim()) unsupported(node, 'Use the text field on a label');
        } else if (ts.isJsxExpression(node)) {
          if (node.expression) {
            const x = node.expression;
            result.push(data || ts.isArrowFunction(x) || ts.isFunctionExpression(x) ? expr(x) : panel ? thunk(expr(x)) : helper('hsChild', [thunk(expr(x))]));
          }
        } else result.push(expr(node));
      }
      return result;
    }
    function jsx(node: ts.JsxElement | ts.JsxSelfClosingElement): ts.Expression {
      const open = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = open.tagName.getText();
      const builtin = sdk.get(tag);
      const kind = builtin === 'ScreenControllerProvider' ? id(tag) : builtin ? str(sdkNative.get(builtin) ?? builtin) :
        /^[a-z]/.test(tag) && !tag.includes('.') ? str(tag) : expr(open.tagName as ts.Expression);
      const fixed: ts.ObjectLiteralElementLike[] = [];
      const live: ts.ObjectLiteralElementLike[] = [];
      for (const attr of open.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) {
          fixed.push(f.createSpreadAssignment(expr(attr.expression)));
          continue;
        }
        const name = attr.name.getText();
        const init = attr.initializer;
        const value = init && ts.isJsxExpression(init) ? init.expression : init;
        if (!value) fixed.push(f.createPropertyAssignment(name, f.createTrue()));
        else if (plain(value) || name === 'ref' || name.startsWith('on') && ts.isArrowFunction(value)) {
          fixed.push(f.createPropertyAssignment(name, expr(value)));
        } else live.push(f.createPropertyAssignment(name, thunk(expr(value))));
      }
      const children = ts.isJsxElement(node) ? contents(node.children, tag.toLowerCase() === 'contentnode', builtin === 'ListPanel') : [];
      const params = [kind, f.createObjectLiteralExpression(fixed)];
      if (live.length || children.length) params.push(live.length ? f.createObjectLiteralExpression(live) : no());
      if (children.length) {
        const render = builtin !== 'ListPanel' && children.length === 1 && ts.isArrowFunction(children[0]) ? children[0] : f.createArrayLiteralExpression(children);
        params.push(thunk(render));
      }
      const view = helper('hsView', params);
      return debug ? ts.setSourceMapRange(view, node) : view;
    }
    // Module state is outside HSC's lexical scope. Share scalar fields across
    // anchor VMs and keep module objects local to their VM (HS-1023).
    function storage(n: ts.Identifier) {
      const symbol = symbolOf(n);
      if (symbol && asyncCaptures.has(symbol)) return 'record';
      const d = symbol?.valueDeclaration;
      if (!d || !ts.isVariableDeclaration(d) || !ts.isVariableDeclarationList(d.parent) ||
          d.parent.flags & ts.NodeFlags.Const || !ts.isVariableStatement(d.parent.parent) ||
          !ts.isSourceFile(d.parent.parent.parent)) return undefined;
      // Hosted modules share the BaseApp interpreter. Only separate XML anchors need SG fields.
      if (screen || !d.initializer) return 'record';
      if (ts.isNumericLiteral(d.initializer)) return 'double';
      if (ts.isStringLiteralLike(d.initializer)) return 'string';
      if (d.initializer.kind === ts.SyntaxKind.TrueKeyword || d.initializer.kind === ts.SyntaxKind.FalseKeyword) return 'boolean';
      return 'record';
    }
    function spreadsDictionary(p: ts.ObjectLiteralElementLike) {
      if (!ts.isSpreadAssignment(p)) return false;
      const declaration = ts.isIdentifier(p.expression) ? checker.getSymbolAtLocation(p.expression)?.valueDeclaration : undefined;
      const value = declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : p.expression;
      return value && ts.isCallExpression(value) && value.expression.getText() === 'Object.fromEntries';
    }
    // Async generators support a suspending while loop in HSC 1.61. Keep the
    // counter local and lazy. Leave captures and control transfers to HSC.
    function simpleLoop(n: ts.Node): boolean {
      return !ts.isFunctionLike(n) && !ts.isContinueStatement(n) && !ts.forEachChild(n, child => !simpleLoop(child));
    }
    function parameterType(node: ts.ParameterDeclaration) {
      if (ts.isIdentifier(node.name)) return valueType?.(node, isProps(node.name));
      // Hosted adapters supply generic Component props. Keep their contextual
      // type for destructuring and recover the types of the reads inside.
      if (!screen) return valueType?.(node);
    }
    function visit(node: ts.Node): ts.VisitResult<ts.Node> {
      if (valueType && ts.isParameter(node) && !node.type && !node.dotDotDotToken) {
        const type = parameterType(node);
        if (type) {
          const parameter = ts.visitEachChild(node, visit, context);
          return f.updateParameterDeclaration(parameter, parameter.modifiers, parameter.dotDotDotToken,
            parameter.name, parameter.questionToken, type, parameter.initializer);
        }
      }
      if (ts.isBlock(node) && asyncForward.has(node)) {
        const declarations = asyncForward.get(node)!.map(symbol =>
          f.createVariableDeclaration(reserved.get(symbol) ?? symbol.name, undefined, undefined,
            f.createObjectLiteralExpression([f.createPropertyAssignment('value', no())])));
        return f.updateBlock(node, [
          f.createVariableStatement(undefined, f.createVariableDeclarationList(declarations, ts.NodeFlags.Const)),
          ...ts.visitNodes(node.statements, visit, ts.isStatement),
        ]);
      }
      if (ts.isForStatement(node) && node.initializer && ts.isVariableDeclarationList(node.initializer) &&
          node.condition && node.incrementor && ts.isBlock(node.parent) && ts.isFunctionDeclaration(node.parent.parent) &&
          node.parent.parent.asteriskToken && ts.getModifiers(node.parent.parent)?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword) &&
          simpleLoop(node)) {
        const loop = ts.visitEachChild(node, visit, context);
        return f.createBlock([
          f.createVariableStatement(undefined, loop.initializer as ts.VariableDeclarationList),
          f.createWhileStatement(loop.condition!, f.createBlock([loop.statement, f.createExpressionStatement(loop.incrementor!)], true)),
        ], true);
      }
      if (ts.isObjectLiteralExpression(node) && node.properties.some(spreadsDictionary)) {
        // HSC's default object spread creates a case-insensitive result.
        const parts = node.properties.map(p => ts.isSpreadAssignment(p) ? expr(p.expression) :
          f.createObjectLiteralExpression([ts.visitNode(p, visit, ts.isObjectLiteralElementLike)]));
        return helper('hsMergeEntries', [f.createArrayLiteralExpression(parts)]);
      }
      // The JS package reader uses file://pkg:/, while BrightScript accepts pkg:/ directly.
      if (ts.isStringLiteralLike(node) && node.text.includes('file://pkg:/')) {
        return str(node.text.replaceAll('file://pkg:/', 'pkg:/'));
      }
      if (ts.isSpreadElement(node) && ts.isArrayLiteralExpression(node.parent)) {
        if (checker.getTypeAtLocation(node.expression).flags & ts.TypeFlags.StringLike) {
          return f.updateSpreadElement(node, helper('hsCharacters', [expr(node.expression)]));
        }
        if (headers.size) return f.updateSpreadElement(node, helper('hsIterable', [expr(node.expression)]));
      }
      if (ts.isCatchClause(node) && node.variableDeclaration) {
        const original = node.variableDeclaration;
        const binding = f.updateVariableDeclaration(original, original.name, undefined, f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword), undefined);
        return f.updateCatchClause(node, binding, ts.visitNode(node.block, visit, ts.isBlock));
      }
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const spec = node.moduleSpecifier.text;
        if (screen && spec === taskCommands) return node;
        if (spec === '@roku-sdk/components/glyphs' && node.importClause?.namedBindings && ts.isNamespaceImport(node.importClause.namedBindings)) {
          needs.add('hosanna:glyphs');
          return f.createVariableStatement(undefined, f.createVariableDeclarationList([
            f.createVariableDeclaration(node.importClause.namedBindings.name, undefined, undefined,
              helper('hsGlyphs', [])),
          ], ts.NodeFlags.Const));
        }
        if (spec.startsWith('@roku-sdk/') || !node.importClause) return undefined;
        const extension = installed.get(spec);
        if (extension) return extension.source
          ? f.updateImportDeclaration(node, node.modifiers, node.importClause, str(localPath(spec).path), undefined)
          : undefined;
        if (/\.(xml|brs)$/i.test(spec)) {
          const target = node.importClause.name;
          if (!target) return undefined;
          return f.createVariableStatement(undefined, f.createVariableDeclarationList([
            f.createVariableDeclaration(target, undefined, undefined, str(path.parse(spec).name)),
          ], ts.NodeFlags.Const));
        }
        if (/\.(png|jpe?g|webp|gif|ttf|otf|wav|mp3|aac)$/i.test(spec)) {
          const named = node.importClause.namedBindings;
          const bindings = named && ts.isNamedImports(named) ? named.elements.map(e => e.name.text) : [node.importClause.name!.text];
          return f.createVariableStatement(undefined, f.createVariableDeclarationList(bindings.map(name =>
            f.createVariableDeclaration(name, undefined, undefined, str((/\.[ot]tf$/i.test(spec) ? 'pkg:/fonts/' : 'pkg:/images/') + path.basename(spec)))), ts.NodeFlags.Const));
        }
        let clause = node.importClause;
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          const items = clause.namedBindings.elements.filter(n => !n.name.text.endsWith('Description'));
          if (items.length !== clause.namedBindings.elements.length) {
            if (!items.length && !clause.name) return undefined;
            clause = f.updateImportClause(clause, false, clause.name, f.createNamedImports(items));
          }
        }
        if (clause.name && (!clause.namedBindings || ts.isNamedImports(clause.namedBindings))) {
          const named = f.createNamedImports([f.createImportSpecifier(false, id(localPath(spec).name), clause.name),
            ...clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : []]);
          return f.updateImportDeclaration(node, node.modifiers, f.createImportClause(false, undefined, named), str(localPath(spec).path), undefined);
        }
        return f.updateImportDeclaration(node, node.modifiers, clause, str(localPath(spec).path), undefined);
      }
      if (ts.isGetAccessorDeclaration(node) && ts.isObjectLiteralExpression(node.parent) && node.body) {
        if (node.body.statements.length !== 1 || !ts.isReturnStatement(node.body.statements[0]) || !node.body.statements[0].expression) {
          unsupported(node, 'Only simple read-only getters are supported');
        }
        return f.createPropertyAssignment(node.name, expr(node.body.statements[0].expression));
      }
      if (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent) && node.body) {
        if (node.asteriskToken) unsupported(node, 'Generator methods require a class or module function');
        return f.createPropertyAssignment(node.name, f.createArrowFunction(ts.getModifiers(node), undefined,
          ts.visitNodes(node.parameters, visit, ts.isParameter), undefined, undefined, ts.visitNode(node.body, visit, ts.isBlock)));
      }
      if (ts.isVariableStatement(node) && node.declarationList.declarations[0]?.name.getText() === 'DCL_COMPONENTS') return undefined;
      if (ts.isExpressionStatement(node) && ts.isVoidExpression(node.expression) && ts.isIdentifier(node.expression.expression)) return undefined;
      if (ts.isVariableStatement(node) && node.declarationList.declarations.length === 1) {
        const d = node.declarationList.declarations[0];
        if (d.initializer && ts.isArrayBindingPattern(d.name) &&
            (ts.isSourceFile(node.parent) || d.name.elements.some(e => ts.isBindingElement(e) && ts.isObjectBindingPattern(e.name)))) {
          const binding = id('hsPair' + node.pos);
          const make = (name: ts.Identifier, value: ts.Expression, exported = false) =>
            f.createVariableStatement(exported ? node.modifiers : undefined, f.createVariableDeclarationList([
              f.createVariableDeclaration(name, undefined, undefined, value),
            ], ts.NodeFlags.Const));
          const parts = [make(binding, expr(d.initializer))];
          for (const [i, item] of d.name.elements.entries()) {
            if (ts.isOmittedExpression(item)) continue;
            if (ts.isObjectBindingPattern(item.name)) {
              const field = f.createElementAccessExpression(binding, i);
              for (const part of item.name.elements) {
                if (part.dotDotDotToken || !ts.isIdentifier(part.name)) unsupported(part, 'Nested tuple binding');
                const key = part.propertyName ?? part.name;
                const value = f.createElementAccessExpression(field, ts.isStringLiteral(key) ? key : str(key.getText()));
                parts.push(make(id(reserved.get(checker.getSymbolAtLocation(part.name)!) ?? part.name.text),
                  part.initializer ? f.createBinaryExpression(value, ts.SyntaxKind.QuestionQuestionToken, expr(part.initializer)) : value,
                  true));
              }
              continue;
            }
            if (!ts.isIdentifier(item.name) || item.dotDotDotToken) unsupported(item, 'Nested module binding');
            parts.push(make(id(reserved.get(checker.getSymbolAtLocation(item.name)!) ?? item.name.text),
              f.createElementAccessExpression(binding, i), true));
          }
          return parts;
        }
        if (ts.isIdentifier(d.name) && ts.isBlock(node.parent) && asyncCaptures.get(symbolOf(d.name)!) === node.parent) {
          return d.initializer ? f.createExpressionStatement(f.createAssignment(expr(d.name), expr(d.initializer))) : undefined;
        }
        // Split self-referential initializers (HS-1116) so HSC can track the
        // declaration and the assignment as one live binding.
        if (ts.isIdentifier(d.name) && d.initializer && selfReferences.has(symbolOf(d.name)!)) {
          const local = id(reserved.get(symbolOf(d.name)!) ?? d.name.text);
          const initial = storage(d.name) ? f.createObjectLiteralExpression([f.createPropertyAssignment('value', no())]) : undefined;
          const decl = f.createVariableDeclaration(local, undefined, f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword), initial);
          return [f.createVariableStatement(node.modifiers, f.createVariableDeclarationList([decl], ts.NodeFlags.Let)),
            f.createExpressionStatement(f.createAssignment(expr(d.name), expr(d.initializer)))];
        }
        if (ts.isObjectBindingPattern(d.name) && d.initializer && d.name.elements.some(e =>
          e.dotDotDotToken || e.propertyName || ts.isIdentifier(e.name) && (storage(e.name) || reserved.has(checker.getSymbolAtLocation(e.name)!)))) {
          const receiver = id('hsSource' + node.pos);
          const declare = (name: ts.Identifier, value: ts.Expression) => f.createVariableStatement(node.modifiers,
            f.createVariableDeclarationList([f.createVariableDeclaration(name, undefined, undefined, value)], ts.NodeFlags.Const));
          const statements: ts.Statement[] = [declare(receiver, expr(d.initializer))];
          const omitted: ts.Expression[] = [];
          for (const e of d.name.elements) {
            if (!ts.isIdentifier(e.name)) unsupported(e, 'Nested rest destructuring');
            const key = e.propertyName ?? e.name;
            const name = ts.isStringLiteral(key) ? key : str(key.getText());
            let value: ts.Expression = e.dotDotDotToken ? helper('hsExcept', [receiver, f.createArrayLiteralExpression(omitted)]) :
              f.createElementAccessExpression(receiver, name);
            if (e.initializer) value = f.createBinaryExpression(value, ts.SyntaxKind.QuestionQuestionToken, expr(e.initializer));
            if (storage(e.name)) statements.push(f.createExpressionStatement(f.createAssignment(expr(e.name), value)));
            else statements.push(declare(id(reserved.get(checker.getSymbolAtLocation(e.name)!) ?? e.name.text), value));
            omitted.push(name);
          }
          return statements;
        }
      }
      if (ts.isExportAssignment(node)) {
        return f.createVariableStatement([f.createModifier(ts.SyntaxKind.ExportKeyword)],
          f.createVariableDeclarationList([f.createVariableDeclaration(exported, undefined, undefined, expr(node.expression))], ts.NodeFlags.Const));
      }
      if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
        const operation = node.expression.expression.getText();
        if (['registerAnchorNode', 'declareTsComponent'].includes(operation)) return undefined;
        if (operation === 'main') {
          if (!protectBoot || !entry) return undefined;
          const cb = node.expression.arguments[0];
          if (!ts.isArrowFunction(cb) || !ts.isBlock(cb.body)) unsupported(node, 'Expected a main callback with a block');
          return f.createFunctionDeclaration([f.createModifier(ts.SyntaxKind.ExportKeyword)], undefined, 'hsRunMain',
            undefined, [], undefined, ts.visitNode(cb.body, visit, ts.isBlock));
        }
      }
      if (ts.isVariableStatement(node) && node.declarationList.declarations.every(d =>
        descriptors.has(d.name.getText()) || anchors.some(a => a.fn + 'Description' === d.name.getText()))) return undefined;
      if (ts.isCallExpression(node) && node.expression.getText() === 'defineAnchorNode') return expr(node.arguments[1]);
      if ((ts.isPostfixUnaryExpression(node) || ts.isPrefixUnaryExpression(node)) &&
          (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken) &&
          ts.isIdentifier(node.operand) && storage(node.operand)) {
        return helper('hsIncrement', [id(reserved.get(checker.getSymbolAtLocation(node.operand)!) ?? node.operand.text),
          node.operator === ts.SyntaxKind.PlusPlusToken ? f.createNumericLiteral(1) : f.createPrefixUnaryExpression(ts.SyntaxKind.MinusToken, f.createNumericLiteral(1)),
          ts.isPrefixUnaryExpression(node) ? f.createTrue() : f.createFalse()]);
      }
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && !ts.isNumericLiteral(node.operand)) {
        return f.createPrefixUnaryExpression(node.operator,
          f.createAsExpression(expr(node.operand), f.createKeywordTypeNode(ts.SyntaxKind.NumberKeyword)));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword &&
          /^(Error|TypeError|ArrayBuffer|g\.Blob)$/.test(node.right.getText())) {
        if (node.right.getText() === 'g.Blob') return helper('hsIsBlob', [expr(node.left)]);
        return helper('hsInstance', [expr(node.left), str(node.right.getText())]);
      }
      // HSC's dynamic equality compares two associative arrays structurally.
      // Distinct focus IDs can both be empty objects and must retain identity.
      if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
          node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) &&
          !literals.has(node.left.kind) && !literals.has(node.right.kind) &&
          node.left.getText() !== 'undefined' && node.right.getText() !== 'undefined') {
        use('solid', 'solidValueEqual');
        const compare = call('solidValueEqual', [expr(node.left), expr(node.right)]);
        return node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ? compare :
          f.createPrefixUnaryExpression(ts.SyntaxKind.ExclamationToken, compare);
      }
      if (ts.isConditionalExpression(node) && ts.isIdentifier(node.condition)) {
        const declaration = checker.getSymbolAtLocation(node.condition)?.valueDeclaration;
        const init = declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
        if (init && ts.isBinaryExpression(init) && (init.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
            init.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
          // A stored conjunction can be undefined. BrightScript requires a boolean in the emitted IF.
          return f.updateConditionalExpression(node, call('Boolean', [expr(node.condition)]), node.questionToken,
            expr(node.whenTrue), node.colonToken, expr(node.whenFalse));
        }
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
        return helper('hsHas', [expr(node.right), expr(node.left)]);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
        return helper('hsLast', [expr(node.left), expr(node.right)]);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
        const rhs = ts.isParenthesizedExpression(node.right) ? node.right.expression : node.right;
        if (ts.isJsxElement(rhs) || ts.isJsxSelfClosingElement(rhs) || ts.isJsxFragment(rhs)) {
          return helper('hsView', [str('Show'), f.createObjectLiteralExpression([]),
            f.createObjectLiteralExpression([f.createPropertyAssignment('when', thunk(expr(node.left)))]),
            thunk(f.createArrayLiteralExpression([expr(rhs)]))]);
        }
      }
      if (ts.isJsxFragment(node)) return f.createArrayLiteralExpression(contents(node.children));
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) return jsx(node);
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
          ts.isObjectLiteralExpression(node.initializer) && !storage(node.name) &&
          node.parent.parent.getSourceFile().text.includes(node.name.text + '.') &&
          new RegExp('\\b' + node.name.text + '\\.\\w+\\s*=(?!=)').test(source.text)) {
        return f.updateVariableDeclaration(node, expr(node.name) as ts.Identifier, node.exclamationToken,
          f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword), expr(node.initializer));
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
        const field = storage(node.name);
        if (field) {
          const initial = node.initializer ? expr(node.initializer) : no();
          const shared = field === 'record' ? f.createObjectLiteralExpression([f.createPropertyAssignment('value', initial)]) :
            helper('hsSharedCell', [str(exported + '_' + node.name.text), str(field), initial]);
          const local = reserved.get(checker.getSymbolAtLocation(node.name)!);
          return f.updateVariableDeclaration(node, local ? id(local) : node.name, undefined, undefined, shared);
        }
      }
      if (!screen && valueType && ts.isVariableDeclaration(node) && !node.initializer && !node.type && ts.isIdentifier(node.name)) {
        const type = valueType(node);
        if (type) return f.updateVariableDeclaration(node, expr(node.name) as ts.Identifier, node.exclamationToken, type, undefined);
      }
      // HSC inlines destructured parameters using their binding name. Expand aliases explicitly
      // so BrightScript's reserved words (e.g. goTo) never change the caller's property keys.
      if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) && node.body &&
          node.parameters.some(p => !ts.isFunctionDeclaration(node) && !!p.initializer || ts.isArrayBindingPattern(p.name) || ts.isObjectBindingPattern(p.name) && p.name.elements.some(e =>
            !!e.propertyName || ts.isIdentifier(e.name) && reserved.has(checker.getSymbolAtLocation(e.name)!)))) {
        const before: ts.Statement[] = [];
        const params = node.parameters.map((p, i) => {
          const temp = id('hsArg' + i);
          if (ts.isIdentifier(p.name) && p.initializer && !ts.isFunctionDeclaration(node)) {
            const local = reserved.get(checker.getSymbolAtLocation(p.name)!) ?? p.name.text;
            const value = ts.isIdentifier(p.initializer) && p.initializer.text === 'undefined' ? temp :
              f.createBinaryExpression(temp, ts.SyntaxKind.QuestionQuestionToken, expr(p.initializer));
            before.push(f.createVariableStatement(undefined, f.createVariableDeclarationList([
              f.createVariableDeclaration(local, undefined, undefined, value),
            ], ts.NodeFlags.Let)));
            return f.updateParameterDeclaration(p, p.modifiers, p.dotDotDotToken, temp, f.createToken(ts.SyntaxKind.QuestionToken),
              f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword), undefined);
          }
          if (!ts.isObjectBindingPattern(p.name) && !ts.isArrayBindingPattern(p.name)) return ts.visitNode(p, visit, ts.isParameter);
          for (const [position, e] of p.name.elements.entries()) {
            if (ts.isOmittedExpression(e)) continue;
            if (!ts.isIdentifier(e.name) || e.dotDotDotToken) unsupported(e, 'Nested or rest binding in aliased parameter');
            const key = e.propertyName ?? e.name;
            const field = f.createElementAccessExpression(temp, ts.isArrayBindingPattern(p.name) ?
              f.createNumericLiteral(position) : ts.isStringLiteral(key) ? key : str(key.getText()));
            const value = e.initializer ? f.createBinaryExpression(field, ts.SyntaxKind.QuestionQuestionToken, expr(e.initializer)) : field;
            before.push(f.createVariableStatement(undefined, f.createVariableDeclarationList([
              f.createVariableDeclaration(reserved.get(checker.getSymbolAtLocation(e.name)!) ?? e.name.text, undefined, undefined, value),
            ], ts.NodeFlags.Const)));
          }
          return f.updateParameterDeclaration(p, p.modifiers, p.dotDotDotToken, temp, p.questionToken,
            p.type ?? parameterType(p), p.initializer);
        });
        const tail = ts.isBlock(node.body) ? ts.visitNode(node.body, visit, ts.isBlock).statements : [f.createReturnStatement(expr(node.body))];
        const block = f.createBlock([...before, ...tail], true);
        if (ts.isArrowFunction(node)) return f.updateArrowFunction(node, node.modifiers, node.typeParameters, params, node.type, node.equalsGreaterThanToken, block);
        if (ts.isFunctionExpression(node)) return f.updateFunctionExpression(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, params, node.type, block);
        return f.updateFunctionDeclaration(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, params, node.type, block);
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) &&
          ts.isIdentifier(node.name) && !node.propertyName && !node.dotDotDotToken) {
        const name = reserved.get(checker.getSymbolAtLocation(node.name)!);
        if (name) return f.updateBindingElement(node, undefined, node.name, id(name), node.initializer && expr(node.initializer));
      }
      if (ts.isShorthandPropertyAssignment(node)) {
        const symbol = symbolOf(node.name);
        const renamed = symbol && reserved.get(symbol);
        const local = renamed ? id(renamed) : node.name;
        if (storage(node.name)) return f.createPropertyAssignment(node.name, f.createPropertyAccessExpression(local, 'value'));
        if (renamed) return f.createPropertyAssignment(node.name, local);
      }
      if (ts.isIdentifier(node)) {
        if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ||
          ts.isPropertyAssignment(node.parent) && node.parent.name === node ||
          ts.isBindingElement(node.parent) && node.parent.propertyName === node) return node;
        if (storeReaders.has(checker.getSymbolAtLocation(node)!) && !ts.isBindingElement(node.parent)) {
          return helper('hsInvoke', [node, f.createArrayLiteralExpression([])]);
        }
        if (missing.has(node.text) && sdk.get(node.text) === 'crypto') {
          return helper('hsUnavailable', [str('Web Crypto')]);
        }
        if (sdk.get(node.text) === 'BULLET') return str('\u2022');
        if (sdk.get(node.text) === 'BLACK_CIRCLE') return str('\u25CF');
        if (/^\w+KDF$/.test(sdk.get(node.text) ?? '')) return str('pkg:/keyboards/' + sdk.get(node.text) + '.keyboard.json');
        if (node.text === 'fetch' && !checker.getSymbolAtLocation(node)?.valueDeclaration) {
          helpers.add('hsFetch');
          return id('hsFetch');
        }
        if (node.text === 'globalThis') return helper(/\b(?:fetch|Headers|Request|Response)\b/.test(source.text) ? 'hsWebGlobals' : 'hsGlobals', []);
        if (node.text === '__FETCH_DATA_BASE__') return no();
        if (node.text === '__DEV__') return f.createFalse();
        if (node.text === '__SIGNAL__') return f.createFalse();
        if (sdk.get(node.text) === 'BACK_BUTTON_GLYPH') return str('\uE021');
        if (sdk.get(node.text) === 'OPTIONS_GLYPH') return str('\uE000');
        if (node.text === 'process') return f.createObjectLiteralExpression([f.createPropertyAssignment('env',
          f.createObjectLiteralExpression([f.createPropertyAssignment('JEST_WORKER_ID', no())]))]);
        const renamed = reserved.get(checker.getSymbolAtLocation(node)!);
        const local = renamed ? id(renamed) : node;
        if (storage(node)) return f.createPropertyAccessExpression(local, 'value');
        if (renamed) return local;
      }
      if (ts.isVoidExpression(node)) return expr(node.expression);
      if (ts.isNewExpression(node) && /^(?:(?:g|globalThis)\.)?(?:Request|Response|Headers|AbortController|Blob)$/.test(node.expression.getText())) {
        return helper('hsWebApi', [str(node.expression.getText().split('.').pop()!), f.createArrayLiteralExpression(node.arguments?.map(expr) ?? [])]);
      }
      if (ts.isNewExpression(node) && ['ArrayBuffer', 'Uint8Array', 'Float64Array'].includes(node.expression.getText())) {
        return helper('hsBuffer', [str(node.expression.getText()), ...node.arguments?.map(expr) ?? []]);
      }
      if (ts.isNewExpression(node) && node.expression.getText() === 'Date') {
        // HSC's implicit Date conversion can miss the uninitialized hs-date module.
        needs.add('hosanna:date');
        usesDate = true;
        const args = node.arguments?.map(expr);
        const time = node.arguments?.[0];
        if (args?.length === 1 && time && ts.isBinaryExpression(time) && time.operatorToken.kind === ts.SyntaxKind.AsteriskToken) {
          // A dynamic 32-bit second count overflows before the date constructor receives it.
          if (ts.isNumericLiteral(time.right) && time.right.text === '1000') args[0] = helper('hsEpochMillis', [expr(time.left)]);
          else if (ts.isNumericLiteral(time.left) && time.left.text === '1000') args[0] = helper('hsEpochMillis', [expr(time.right)]);
        }
        return f.createNewExpression(id('HsDate'), undefined, args);
      }
      if (ts.isNewExpression(node) && node.expression.getText() === 'Map' && node.arguments?.length === 1 &&
          ts.isArrayLiteralExpression(node.arguments[0]) && ts.isVariableDeclaration(node.parent) &&
          /nav(?:igation)?map$/i.test(node.parent.name.getText())) return expr(node.arguments[0]);
      if (ts.isCallExpression(node)) {
        const sourceFn = node.expression;
        // An installed hook may be aliased to a name used by a built-in SDK transform.
        if (installedBindings.size && ts.isIdentifier(sourceFn) && installedBindings.has(symbolOf(sourceFn)!)) {
          return helper('hsInvoke', [sourceFn, f.createArrayLiteralExpression(node.arguments.map(expr))], node);
        }
        if (ts.isIdentifier(sourceFn) && sdk.has(sourceFn.text)) {
          const sdkName = sdk.get(sourceFn.text)!;
          if (sdkName === 'useContext' && valueType) {
            const type = valueType(node);
            if (type) return f.createCallExpression(sourceFn, [type], node.arguments.map(expr));
          }
          if (sdkName === 'useContext' || sdkName === 'useInput' || hardware.has(sdkName)) {
            return f.createAsExpression(call(sourceFn.text, node.arguments.map(expr)), f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword));
          }
        }
        if (ts.isIdentifier(sourceFn) && sourceFn.text === 'untrack' && sdk.has('untrack')) {
          return f.createCallExpression(sourceFn, [f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)], node.arguments.map(expr));
        }
        if (ts.isIdentifier(sourceFn) && ['Number', 'parseInt'].includes(sourceFn.text)) {
          return helper('hsNumeric', [str(sourceFn.text), ...node.arguments.map(expr)]);
        }
        if (ts.isIdentifier(sourceFn) && missing.has(sourceFn.text)) {
          if (sourceFn.text.startsWith('use')) return f.createAsExpression(f.createObjectLiteralExpression([]), f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword));
          return helper('hsUnavailable', [str(sdk.get(sourceFn.text)!)]);
        }
        if (ts.isIdentifier(sourceFn) && (resources.has(sourceFn.text) || transport.has(sourceFn.text))) return helper(sourceFn.text, node.arguments.map(expr));
        if (ts.isIdentifier(sourceFn) && sourceFn.text === 'fetch') return helper('hsFetch', node.arguments.map(expr));
        if (ts.isPropertyAccessExpression(sourceFn)) {
          if (ts.isIdentifier(sourceFn.expression) && headers.has(checker.getSymbolAtLocation(sourceFn.expression)!) ||
            ts.isNewExpression(sourceFn.expression) && sourceFn.expression.expression.getText().endsWith('Headers')) {
            return helper('hsInvoke', [expr(sourceFn), f.createArrayLiteralExpression(node.arguments.map(expr))]);
          }
          if (sourceFn.expression.getText() === 'fileSystem' && sourceFn.name.text === 'find') {
            return helper('hsInvoke', [expr(sourceFn), f.createArrayLiteralExpression(node.arguments.map(expr))]);
          }
          if (sourceFn.getText() === 'JSON.stringify' && node.arguments.length > 1) {
            return f.createCallExpression(sourceFn, undefined, [expr(node.arguments[0])]);
          }
          if (sourceFn.name.text === 'includes') return helper('hsIncludes', [expr(sourceFn.expression), ...node.arguments.map(expr)]);
          if (sourceFn.getText() === 'Object.fromEntries') return helper('hsFromEntries', node.arguments.map(expr));
          if (sourceFn.name.text === 'lastIndexOf') return helper('hsLastIndexOf', [expr(sourceFn.expression), ...node.arguments.map(expr)]);
          if (sourceFn.name.text === 'trimStart') {
            const receiver = f.createAsExpression(expr(sourceFn.expression), f.createKeywordTypeNode(ts.SyntaxKind.StringKeyword));
            return f.createCallExpression(f.createPropertyAccessExpression(receiver, 'trimStart'), undefined, []);
          }
          if (sourceFn.getText() === 'Date.now') return helper('hsNow', []);
          if (sourceFn.getText() === 'globalThis.setTimeout') return helper('hsSetTimeout', node.arguments.map(expr));
        }
        if (ts.isPropertyAccessExpression(sourceFn) && sourceFn.getText() === 'Array.from' && node.arguments.length >= 1 &&
            ts.isObjectLiteralExpression(node.arguments[0]) && node.arguments[0].properties.length === 1) {
          const size = node.arguments[0].properties[0];
          if (ts.isPropertyAssignment(size) && size.name.getText() === 'length') {
            return helper('hsSeries', [expr(size.initializer), ...node.arguments.slice(1).map(expr)]);
          }
        }
        if (ts.isPropertyAccessExpression(sourceFn) && sourceFn.name.text === 'push' &&
            node.arguments.length === 1 && !ts.isSpreadElement(node.arguments[0])) {
          return helper('hsAppend', [expr(sourceFn.expression), expr(node.arguments[0])]);
        }
        if (ts.isPropertyAccessExpression(sourceFn) && sourceFn.name.text === 'slice') {
          return helper('hsSlice', [expr(sourceFn.expression), ...node.arguments.map(expr)]);
        }
        if (ts.isPropertyAccessExpression(sourceFn) &&
            /^(map|forEach|some|every|filter|findIndex|find|reduce|push|pop|splice|unshift|reverse|flatMap|sort|join|indexOf)$/.test(sourceFn.name.text)) {
          const array = f.createAsExpression(expr(sourceFn.expression), f.createArrayTypeNode(f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)));
          const method = ts.isOptionalChain(sourceFn) ?
            f.createPropertyAccessChain(array, f.createToken(ts.SyntaxKind.QuestionDotToken), sourceFn.name) :
            f.createPropertyAccessExpression(array, sourceFn.name);
          return ts.isOptionalChain(sourceFn) ? f.createCallChain(method, node.questionDotToken, undefined, node.arguments.map(expr)) :
            f.createCallExpression(method, undefined, node.arguments.map(expr));
        }
        if (ts.isPropertyAccessExpression(sourceFn) && !['console', 'logger'].includes(sourceFn.expression.getText()) &&
            /^(focus|signal|abort|addEventListener|removeEventListener|throwIfAborted|resetScreen|x|dataIndex|open|isOpen|close|focusedId|isActive|hasFootprint|hasReturnFootprint|setFocus|isFocused|onFocus|onSelect|render|children|updateRows|resetRowPosition|setRowHeight|setRowHeights|setRowGeometry|forwardKeyEvent|setNumRows|dispose|layoutCount|poolOps|txCounts|warmupComplete|focusedRow|focusedCol|focusedItem|focused|jumpTo|goTo|getTotal|row|col|getManifestValue|getRandomUUID|isConnected|isHdcpActive|getHdcpVersion|getTVPowerStatus|getMemoryLimitPercent|getChannelMemoryLimit|getChannelAvailableMemory|getTSHeapInfo|completeResume|completeSuspend|resumeParams|suspendParams|inputParams|voiceInputParams|updateVoiceInputStatus|run|load|createLibrary|setLoadStatusHandler|onEdgeReached|openBrand|openDetails|column|numCols|activeTab|contentReady|focusedRegion|isCovered|gridFocusChromeVisible|computeScrollY|computeFocusY|getRowY|pushScreen|popScreen|setScreen|getScreen|registerScreen|onScreenCovered|onScreenUncovered|getOneLineHeight|getOneLineWidth|getAscent|getDescent|getMaxAdvance|info|error)$/.test(sourceFn.name.text)) {
          return helper('hsInvoke', [expr(sourceFn), f.createArrayLiteralExpression(node.arguments.map(expr))], node);
        }
        if (ts.isIdentifier(sourceFn) && ['createSignal', 'createMemo'].includes(sourceFn.text) && sdk.has(sourceFn.text)) {
          return f.createCallExpression(sourceFn, [f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)], node.arguments.map(expr));
        }
        if (ts.isPropertyAccessExpression(sourceFn) && ts.isIdentifier(sourceFn.expression) && sourceFn.expression.text === 'logger') {
          if (!['info', 'warn', 'debug', 'error', 'trace'].includes(sourceFn.name.text) || source.text.includes('registerLogHandler')) {
            return helper('hsLogger', [str(sourceFn.name.text), ...node.arguments.map(expr)]);
          }
          return helper('hsLog', node.arguments.map(expr));
        }
        if (ts.isPropertyAccessExpression(sourceFn) && methods.has(sourceFn.name.text) &&
            !['Math', 'Object', 'Array', 'JSON', 'Number', 'console', 'logger'].includes(sourceFn.expression.getText()) &&
            !(ts.isIdentifier(sourceFn.expression) && isProps(sourceFn.expression))) {
          // A callable signature lets HSC preserve the receiver for native methods
          // and use closure dispatch for function-valued members on plain objects.
          const dynamic = f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword);
          const params = node.arguments.map((_, i) => f.createParameterDeclaration(undefined, undefined, 'a' + i, undefined, dynamic));
          const method = f.createPropertySignature(undefined, sourceFn.name, undefined, f.createFunctionTypeNode(undefined, params, dynamic));
          const receiver = f.createAsExpression(expr(sourceFn.expression), f.createTypeLiteralNode([method]));
          const fn = ts.isOptionalChain(sourceFn) ?
            f.createPropertyAccessChain(receiver, f.createToken(ts.SyntaxKind.QuestionDotToken), sourceFn.name) :
            f.createPropertyAccessExpression(receiver, sourceFn.name);
          return ts.isOptionalChain(node) ? f.createCallChain(fn, node.questionDotToken, undefined, node.arguments.map(expr)) :
            f.createCallExpression(fn, undefined, node.arguments.map(expr));
        }
        const local = ts.isIdentifier(sourceFn) && checker.getSymbolAtLocation(sourceFn)?.valueDeclaration;
        const parameterCall = local && (ts.isParameter(local) || ts.isBindingElement(local) ||
          (ts.isVariableDeclaration(local) && (!local.initializer || (!ts.isFunctionExpression(local.initializer) && !ts.isArrowFunction(local.initializer)))));
        if (ts.isIdentifier(sourceFn) && (externalCallbacks.has(sourceFn.text) || parameterCall ||
          selfReferences.has(symbolOf(sourceFn)!) || storage(sourceFn)) ||
          ts.isPropertyAccessExpression(sourceFn) && ts.isIdentifier(sourceFn.expression) &&
          isProps(sourceFn.expression)) {
          return helper('hsInvoke', [expr(sourceFn), f.createArrayLiteralExpression(node.arguments.map(expr))], node);
        }
      }
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'length' &&
          !(ts.isBinaryExpression(node.parent) && node.parent.left === node && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) &&
          (checker.getTypeAtLocation(node.expression).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))) {
        return helper('hsLength', [expr(node.expression)]);
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
        const object = node.expression.text;
        if (resourceReaders.has(checker.getSymbolAtLocation(node.expression)!) &&
            ['loading', 'state', 'latest', 'error'].includes(node.name.text)) {
          return f.createAsExpression(helper('hsResourceField', [expr(node.expression), str(node.name.text)]),
            f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword));
        }
        if (node.parent && ts.isBinaryExpression(node.parent) && node.parent.left === node &&
            node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && !storage(node.expression)) {
          const local = checker.getSymbolAtLocation(node.expression)?.valueDeclaration;
          if (local && ts.isVariableDeclaration(local) && local.initializer && ts.isCallExpression(local.initializer)) {
            const fn = local.initializer.expression;
            if (ts.isIdentifier(fn) && installedBindings.has(symbolOf(fn)!)) return ts.visitEachChild(node, visit, context);
            return f.createPropertyAccessExpression(f.createAsExpression(expr(node.expression), f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)), node.name);
          }
        }
        if (object === 'Symbol' && node.name.text === 'iterator') return str('@@iterator');
        if (isProps(node.expression)) return helper('hsRead', [node.expression, str(node.name.text)], node);
        if (sdk.get(object) === 'RemoteKey') {
          const name = node.name.text;
          return str(name === 'Select' ? 'OK' : name.charAt(0).toLowerCase() + name.slice(1));
        }
        if (sdk.has(object) && /^[A-Z]/.test(object)) return helper('hsEnum', [str(sdk.get(object)!), str(node.name.text)]);
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const timer = timers.get(node.expression.text);
        if (timer) {
          use(screen ? 'host' : 'bindings', timer);
          return call(timer, node.arguments.map(expr));
        }
      }
      return ts.visitEachChild(node, visit, context);
    }
    return root => ts.visitNode(root, visit, ts.isSourceFile);
  }]);
  try {
    const body = printer.printFile(transformed.transformed[0]);
    const glue = anchors.map(a => {
      helpers.add('hsMount');
      return 'export function hsAttach' + a.name + '(host: any): () => void {\n' +
        '  return hsMount(host, ' + a.fn + ', ' + JSON.stringify(a.inputs) + ', ' + JSON.stringify(a.outputs) + ');\n}';
    });
    for (const name of helpers) use(transport.has(name) ? 'fetch' : hardware.has(name) ? 'device' : resources.has(name) ? 'resources' :
      ['hsLog', 'hsRead', 'hsInvoke', 'hsSharedCell', 'hsGlobals', 'hsExcept', 'hsBuffer', 'hsSlice', 'hsAppend', 'hsEpochMillis', 'hsNow', 'hsLast', 'hsIncrement', 'hsHas', 'hsInstance', 'hsIncludes', 'hsNumeric', 'hsFromEntries', 'hsMergeEntries', 'hsCharacters', 'hsLastIndexOf', 'hsLength'].includes(name) ? 'properties' : 'bindings', name);
    if (imports.has('device')) needs.add('hosanna:device');
    if (imports.has('resources')) needs.add('hosanna:resources');
    if (imports.has('fetch')) {
      needs.add('hosanna:fetch');
      needs.add('hosanna:resources');
    }
    const prefix = [...imports].map(([mod, names]) =>
      'import { ' + [...names].sort().join(', ') + ' } from "@hs-src/hosanna-solid/' + mod + '";');
    if (usesDate) prefix.push('import { HsDate } from "@hs-src/hosanna-bridge-core/hs-date";');
    if (protectBoot && !entry) glue.push('export function hsLoad_' + exported + '(): void {}');
    if (protectBoot && entry) {
      const calls: string[] = [];
      for (const stmt of source.statements) {
        if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
        const spec = stmt.moduleSpecifier.text;
        if (!spec.startsWith('.') || /\.(xml|brs)$/i.test(spec)) continue;
        const target = localPath(spec);
        const fn = 'hsLoad_' + target.name;
        prefix.push('import { ' + fn + ' } from "' + target.path + '";');
        calls.push(fn + '();');
      }
      glue.push('export function hsExecuteMain(): void { ' + calls.join(' ') + ' hsRunMain(); }');
    }
    // writeProject prepends one generated ownership line.
    const map = debug ? viewMap(source, transformed.transformed[0], body, prefix.length + 1) : undefined;
    return { contents: [...prefix, body, ...glue].join('\n'), map };
  } finally { transformed.dispose(); }
}
