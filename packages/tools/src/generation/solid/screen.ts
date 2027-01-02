// hs:exclude-from-platform roku
import { SourceMap } from 'node:module';
import * as path from 'node:path';
import * as ts from 'typescript';
import { unsupported } from './anchors.js';
import { extensionInput, resolveExtensionEntry, taskCommands, type SolidExtension, type SolidExtensions } from './extensions.js';
import { supportsScreenImport } from './view.js';

const navigation = new Set([
  'ScreenControllerContext', 'ScreenControllerProvider', 'RootFocusBoundary', 'FocusBoundary',
  'useFocusActions', 'useFocusable', 'onPress', 'bubble',
]);
const gridImports = new Map([
  ['@roku-sdk/flex-grid', new Set(['createFlexGrid', 'defineFlexGrid', 'fixedFocusStrategy', 'floatingFocusStrategy', 'floatingFocusYStrategy', 'Position', 'RemoteKey'])],
  ['@roku-sdk/flex-grid/focus-highlight', new Set(['createFocusHighlightPlugin'])],
  ['@roku-sdk/components', new Set(['Tween'])],
]);
const screenTypes = new Set(['Component', 'Accessor', 'Setter', 'Signal', 'JSX']);

// Check the authored graph before transpileModule can discard unused imports or
// change line numbers. A hosted screen cannot register a second application.
function checkImport(node: ts.Node, extensions: SolidExtensions, owner?: SolidExtension) {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    const spec = node.moduleSpecifier.text;
    const grid = gridImports.get(spec);
    const extension = extensions.get(spec);
    const commands = !owner && spec === taskCommands && extensions.get('@tantawowa/hosanna-solid')?.bindings.has('useTask');
    if (!commands && !grid && !extension && spec !== '@roku-sdk/solid' && spec !== '@roku-sdk/navigation' && !/^\.\.?\//.test(spec)) {
      unsupported(node, 'Unsupported Solid import ' + spec + '. Enable installed extensions in hosanna.json solid-extensions.');
    }
    if (extension && owner && !owner.requires.includes(spec)) {
      unsupported(node, owner.name + ' must declare ' + spec + ' in hosannaSolid.requires');
    }
    if (extension && resolveExtensionEntry(spec, node.getSourceFile().fileName) !== extension.entry) {
      unsupported(node, 'Solid import ' + spec + ' resolves to a different copy. Use the package installed in the app.');
    }
    if (spec.startsWith('.') && /\.[cm]?[jt]sx?$/.test(spec)) unsupported(node, 'Use extensionless local Solid imports');
    const bindings = node.importClause?.namedBindings;
    if (node.importClause?.name || !bindings || !ts.isNamedImports(bindings)) {
      unsupported(node, 'Use named imports from local components or supported Roku SDK modules');
    }
    for (const binding of bindings.elements) {
      const name = (binding.propertyName ?? binding.name).text;
      if (extension && !node.importClause?.isTypeOnly && !binding.isTypeOnly && !extension.bindings.has(name)) {
        unsupported(binding, 'Unsupported Solid extension import ' + spec + ' ' + name + '. Check hosannaSolid.bindings or use import type.');
      }
      if (grid && !node.importClause?.isTypeOnly && !binding.isTypeOnly && !grid.has(name)) {
        unsupported(binding, 'Unsupported hosted FlexGrid import ' + spec + ' ' + name);
      }
      if (spec === '@roku-sdk/solid' && !screenTypes.has(name) && !supportsScreenImport(name)) {
        unsupported(binding, 'Unsupported @roku-sdk/solid import ' + name);
      }
      if (spec === '@roku-sdk/navigation' && !navigation.has(name)) {
        unsupported(binding, 'Unsupported @roku-sdk/navigation import ' + name);
      }
    }
  }
  if (ts.isImportEqualsDeclaration(node) || ts.isExportAssignment(node) ||
    ts.canHaveModifiers(node) && ts.getModifiers(node)?.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword) ||
    ts.isExportDeclaration(node) && node.moduleSpecifier ||
    ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText() === 'require')) {
    unsupported(node, 'Unsupported Solid import or export. Use named imports and exports');
  }
  ts.forEachChild(node, child => checkImport(child, extensions, owner));
}

// Keep TypeScript's inferred props, local interfaces and type imports. A
// lowered JSX expression produces SceneGraph children in both Hosanna hosts.
const sceneGraphTypes = (extensions: SolidExtensions): ts.TransformerFactory<ts.SourceFile | ts.Bundle> => context => {
  const f = ts.factory;
  const child = () => f.createImportTypeNode(f.createLiteralTypeNode(f.createStringLiteral('@hs-src/hosanna-solid/properties')),
    undefined, f.createIdentifier('Child'));
  return root => {
    function visit(node: ts.Node): ts.VisitResult<ts.Node> {
      // The TypeScript host has no JSX compiler. Keep extension declarations
      // in the same generated tree as the screen so its props stay checked.
      const spec = ts.isImportDeclaration(node) ? node.moduleSpecifier :
        ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
      const extension = spec && ts.isStringLiteral(spec) && extensions.get(spec.text);
      if (extension && extension.source) {
        const target = f.createStringLiteral('@hs-generated/solid/' + extensionInput(extension, extension.entry).replace(/\.tsx?$/, ''));
        if (ts.isImportDeclaration(node)) return f.updateImportDeclaration(node, node.modifiers, node.importClause, target, undefined);
        if (ts.isImportTypeNode(node)) return f.updateImportTypeNode(node, f.createLiteralTypeNode(target),
          node.attributes, node.qualifier, node.typeArguments, node.isTypeOf);
      }
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === '@roku-sdk/solid') {
        const clause = node.importClause;
        if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          // Roku ships TypeScript sources that expect the device-global "roku".
          // Its exported types come from Solid. Keep the host's globals separate.
          const statements: ts.Statement[] = [];
          const names: ts.ImportSpecifier[] = [];
          for (const binding of clause.namedBindings.elements) {
            if ((binding.propertyName ?? binding.name).text === 'Component') {
              // Keep the alias and scope of Component<P> even when its import
              // follows the component or a nested declaration shadows it.
              statements.push(f.createTypeAliasDeclaration(undefined, binding.name,
                [f.createTypeParameterDeclaration(undefined, 'P', undefined, f.createTypeLiteralNode([]))],
                f.createFunctionTypeNode(undefined,
                  [f.createParameterDeclaration(undefined, undefined, 'props', undefined, f.createTypeReferenceNode('P'))], child())));
            } else names.push(binding);
          }
          if (names.length) statements.push(f.updateImportDeclaration(node, node.modifiers,
            f.updateImportClause(clause, clause.isTypeOnly, undefined, f.createNamedImports(names)),
            f.createStringLiteral('solid-js'), undefined));
          return statements;
        }
      }
      const name = ts.isImportTypeNode(node) ? node.qualifier : ts.isTypeReferenceNode(node) ? node.typeName : undefined;
      if (name && ts.isQualifiedName(name) && ts.isIdentifier(name.left) && name.left.text === 'JSX' && name.right.text === 'Element') {
        return child();
      }
      return ts.visitEachChild(node, visit, context);
    }
    return ts.visitEachChild(root, visit, context);
  };
};

function valueOffset(node: ts.Node) {
  if (ts.isParameter(node) || ts.isVariableDeclaration(node) || ts.isPropertyAccessExpression(node)) return node.name.getStart();
  return ts.isNonNullExpression(node.parent) ? node.parent.end : node.end;
}

export function solidValues(program: ts.Program, source: ts.SourceFile, mappings: string, indexed?: Set<number>) {
  const original = program.getSourceFile(source.fileName);
  if (!original) return;
  const checker = program.getTypeChecker();
  const map = new SourceMap(JSON.parse(mappings));
  const nodes = new Map<number, ts.Node>();
  const fields = new Set<ts.Symbol>();
  const methods = new Set<ts.Symbol>();
  const spreads = new Set<ts.Symbol>();
  function collect(node: ts.Node) {
    if (ts.isParameter(node) || ts.isVariableDeclaration(node) || ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) {
      nodes.set(valueOffset(node), node);
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      const member = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression);
      if (member) {
        fields.add(member);
        if (ts.isPropertyAccessExpression(node) && indexed?.has(node.name.end)) methods.add(member);
      }
    }
    if (ts.isParameter(node) && ts.isObjectBindingPattern(node.name)) {
      const type = checker.getTypeAtLocation(node);
      for (const element of node.name.elements) {
        const name = element.propertyName ?? element.name;
        if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) continue;
        const member = type.getProperty(name.text);
        if (member) fields.add(member);
      }
    }
    if (ts.isJsxSpreadAttribute(node) && ts.isIdentifier(node.expression)) {
      const spread = checker.getSymbolAtLocation(node.expression);
      if (spread) spreads.add(spread);
    }
    ts.forEachChild(node, collect);
  }
  collect(original);

  function referencesErasedType(node: ts.Node): boolean {
    return ts.isImportTypeNode(node) || ts.isTypeQueryNode(node) || ts.isTypeReferenceNode(node) ||
      !!ts.forEachChild(node, referencesErasedType);
  }

  const f = ts.factory;
  const nullable = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
  const simple = ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.Void | ts.TypeFlags.NonPrimitive | nullable;
  function valueType(type: ts.Type, location: ts.Node, seen = new Set<ts.Type>()): ts.TypeNode | undefined {
    if (seen.has(type) || type.flags & ts.TypeFlags.TypeParameter) return;
    // Unresolved aliases can have the Any flag and still print the erased name.
    if (type.flags & ts.TypeFlags.Any) return f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword);
    if (type.flags & simple) return checker.typeToTypeNode(type, location, undefined);
    const value = checker.getNonNullableType(type);
    if (type.isUnion() && type !== value) {
      const result = valueType(value, location, seen);
      const absent = type.types.filter(t => t.flags & nullable).map(t => checker.typeToTypeNode(t, location, undefined)!);
      return result && f.createUnionTypeNode([result, ...absent]);
    }
    if (checker.isTypeAssignableTo(value, checker.getNumberType())) return f.createKeywordTypeNode(ts.SyntaxKind.NumberKeyword);
    if (checker.isTypeAssignableTo(value, checker.getStringType())) return f.createKeywordTypeNode(ts.SyntaxKind.StringKeyword);
    if (checker.isTypeAssignableTo(value, checker.getBooleanType())) return f.createKeywordTypeNode(ts.SyntaxKind.BooleanKeyword);
    if (!(value.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) return;
    const visited = new Set(seen).add(value);
    if (value.getCallSignatures().length) return callableType(value, location, visited);
    if (checker.isTupleType(value)) return tupleType(value as ts.TupleTypeReference, location, visited);
    if (checker.isArrayType(value)) {
      const element = value.getNumberIndexType();
      const item = element && valueType(element, location, visited);
      return f.createArrayTypeNode(item ?? f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword));
    }
    if (value.symbol?.name === 'Promise') {
      const result = checker.getAwaitedType(value);
      const awaited = result && valueType(result, location, visited);
      return f.createTypeReferenceNode('Promise', [awaited ?? f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword)]);
    }
    return selectedFields(value, location, visited, fields);
  }

  function callableType(value: ts.Type, location: ts.Node, visited: Set<ts.Type>): ts.TypeNode {
    const fn = checker.typeToTypeNode(value, location, ts.NodeBuilderFlags.InTypeAlias);
    if (fn && !referencesErasedType(fn)) return fn;

    const overloads = value.getCallSignatures().map(signature => {
      const parameters = signature.getParameters().map((symbol, index) => {
        const declaration = symbol.valueDeclaration;
        const parameter = declaration && ts.isParameter(declaration) ? declaration : undefined;
        const rest = parameter?.dotDotDotToken;
        const optional = parameter && checker.isOptionalParameter(parameter);
        const paramType = valueType(checker.getTypeOfSymbolAtLocation(symbol, location), location, visited);
        const unknown = f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword);
        return f.createParameterDeclaration(undefined, rest ? f.createToken(ts.SyntaxKind.DotDotDotToken) : undefined,
          'arg' + index, optional ? f.createToken(ts.SyntaxKind.QuestionToken) : undefined,
          paramType ?? (rest ? f.createArrayTypeNode(unknown) : unknown));
      });
      const result = valueType(signature.getReturnType(), location, visited);
      return f.createFunctionTypeNode(undefined, parameters, result ?? f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword));
    });
    return overloads.length === 1 ? overloads[0] : f.createIntersectionTypeNode(overloads);
  }

  function tupleType(tuple: ts.TupleTypeReference, location: ts.Node, visited: Set<ts.Type>) {
    const elements = checker.getTypeArguments(tuple).map((item, index) => {
      const type = valueType(item, location, visited) ?? f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword);
      const flags = tuple.target.elementFlags[index];
      if (flags & ts.ElementFlags.Optional) return f.createOptionalTypeNode(type);
      if (flags & ts.ElementFlags.Rest) return f.createRestTypeNode(f.createArrayTypeNode(type));
      return type;
    });
    const result = f.createTupleTypeNode(elements);
    return tuple.target.readonly ? f.createTypeOperatorNode(ts.SyntaxKind.ReadonlyKeyword, result) : result;
  }

  function selectedFields(value: ts.Type, location: ts.Node, visited: Set<ts.Type>, selected: Set<ts.Symbol>) {
    const properties = value.getProperties().filter(member => selected.has(member)).map(member => {
      const field = valueType(checker.getTypeOfSymbolAtLocation(member, location), location, visited);
      const name = /^[$A-Z_][$0-9A-Z_]*$/i.test(member.name) ? member.name : f.createStringLiteral(member.name);
      return f.createPropertySignature(undefined, name,
        member.flags & ts.SymbolFlags.Optional ? f.createToken(ts.SyntaxKind.QuestionToken) : undefined,
        field ?? f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword));
    });
    if (properties.length) return f.createTypeLiteralNode(properties);
  }

  return (node: ts.Node, props = false) => {
    const pos = source.getLineAndCharacterOfPosition(valueOffset(node));
    const entry = map.findEntry(pos.line, pos.character);
    if (!('originalLine' in entry) || entry.generatedLine !== pos.line || entry.generatedColumn !== pos.character) return;
    const target = nodes.get(original.getPositionOfLineAndCharacter(entry.originalLine, entry.originalColumn));
    if (!target || target.kind !== node.kind) return;
    const checked = ts.isNonNullExpression(target.parent) ? target.parent : target;
    const type = checker.getTypeAtLocation(checked);
    if (props && ts.isParameter(target)) {
      if (type.flags & ts.TypeFlags.Any) return;
      const shape = selectedFields(type, checked, new Set([type]), methods);
      if (!spreads.has(checker.getSymbolAtLocation(target.name)!)) return shape;
      const record = f.createTypeReferenceNode('Record', [
        f.createKeywordTypeNode(ts.SyntaxKind.StringKeyword), f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword),
      ]);
      return shape ? f.createIntersectionTypeNode([record, shape]) : record;
    }
    return valueType(type, checked);
  };
}

/** Use Roku's JSX and signal declarations only for typechecking, never as a runtime dependency. */
export function screenDeclarations(entry: string, extensions: SolidExtensions = new Map(), commandEnums?: string) {
  if (!entry.endsWith('.tsx')) throw new Error('Expected a .tsx Solid screen entry');
  const rootDir = path.dirname(entry);
  const packages = [...extensions.values()].filter(extension => extension.source);
  const ownerOf = (file: string) => packages.find(extension => file.startsWith(extension.directory + path.sep) &&
    !path.relative(extension.directory, file).split(path.sep).includes('node_modules'));
  const options: ts.CompilerOptions = {
    rootDir: packages.length ? undefined : rootDir, strict: true, skipLibCheck: true, target: ts.ScriptTarget.ES2020, lib: ['lib.es2020.d.ts'],
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    preserveSymlinks: extensions.size > 0,
    jsx: ts.JsxEmit.ReactJSX, jsxImportSource: '@roku-sdk/solid',
    types: ['@roku-sdk/interfaces/global', '@roku-sdk/components/jsx'],
    declaration: true, emitDeclarationOnly: true,
  };
  const host = ts.createCompilerHost(options, true);
  host.getCurrentDirectory = () => rootDir;
  const roots = [entry, ...packages.map(extension => extension.entry)];
  if (commandEnums !== undefined) {
    const file = path.join(rootDir, '.hosanna-task-commands.d.ts');
    const source = ts.createSourceFile(file, `declare module '${taskCommands}' {\n${commandEnums}\n}`, ts.ScriptTarget.ES2020, true);
    const read = host.getSourceFile;
    host.getSourceFile = (name, ...args) => name === file ? source : read(name, ...args);
    roots.push(file);
  }
  const sdk = ts.resolveModuleName('@roku-sdk/navigation', entry, options, host).resolvedModule;
  const xml = sdk && path.resolve(path.dirname(sdk.resolvedFileName), '../xml.d.ts');
  if (xml && host.fileExists(xml)) {
    // Hosted screens have no XML anchors. The npm-only focus and modal shims
    // shadow the SDK's SceneGraph types with native XML implementations.
    const exists = host.fileExists;
    host.fileExists = file => !['FocusBoundaryBaseShim.xml.d.ts', 'Modal.xml.d.ts'].includes(path.basename(file)) && exists(file);
    roots.push(xml);
  }
  // The grid imports the full components package. Use the SDK's own
  // jsx-runtime augmentation so <label> is a Roku label even with Tween.
  const grid = ts.resolveModuleName('@roku-sdk/flex-grid/jsx', entry, options, host).resolvedModule;
  const rsg = grid && ts.resolveModuleName('@roku-sdk/rsg-ts', entry, options, host).resolvedModule;
  if (grid && rsg) roots.push(grid.resolvedFileName, path.resolve(path.dirname(rsg.resolvedFileName), 'types/sg-jsx.d.ts'));
  const program = ts.createProgram(roots, options, host);
  const checker = program.getTypeChecker();
  const bindings = [...extensions.values()].filter(item => !item.source);
  const extensionMembers = new Map<string, Set<number>>();
  // Capture the declared receiver before type erasure. A hook result can
  // reach a call through a prop or alias, even in another module.
  function rememberMembers(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = checker.getResolvedSignature(node)?.declaration;
      if (method && ts.isMethodSignature(method) &&
          bindings.some(item => path.normalize(method.getSourceFile().fileName).startsWith(item.directory + path.sep))) {
        const file = path.normalize(node.getSourceFile().fileName);
        const offsets = extensionMembers.get(file) ?? new Set<number>();
        offsets.add(node.expression.name.end);
        extensionMembers.set(file, offsets);
      }
    }
    ts.forEachChild(node, rememberMembers);
  }
  for (const source of program.getSourceFiles()) {
    if (source.isDeclarationFile || program.isSourceFileFromExternalLibrary(source)) continue;
    checkImport(source, extensions, ownerOf(source.fileName));
    if (bindings.length) rememberMembers(source);
    if (!grid || !rsg) {
      for (const stmt of source.statements) {
        if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier) && stmt.moduleSpecifier.text.startsWith('@roku-sdk/flex-grid')) {
          unsupported(stmt, 'Hosted FlexGrid requires @roku-sdk/flex-grid and @roku-sdk/rsg-ts in the app');
        }
      }
    }
  }
  const diagnostic = ts.getPreEmitDiagnostics(program)[0];
  if (diagnostic) {
    const { file, start, messageText, code } = diagnostic;
    const pos = file?.getLineAndCharacterOfPosition(start ?? 0);
    const location = file && pos ? file.fileName + ':' + (pos.line + 1) + ':' + (pos.character + 1) : entry;
    throw new Error(location + ' TS' + code + ' ' + ts.flattenDiagnosticMessageText(messageText, '\n'));
  }
  const declarations = new Map<string, string>();
  program.emit(undefined, (file, text) => {
    const owner = ownerOf(file);
    const name = owner ? extensionInput(owner, file) : path.relative(rootDir, file).replaceAll('\\', '/');
    if (name.startsWith('../')) throw new Error('Solid import outside source directory ' + file);
    if (declarations.has(name)) throw new Error('Duplicate Solid declaration ' + name);
    declarations.set(name, text);
  }, undefined, true, { afterDeclarations: [sceneGraphTypes(extensions)] });
  return { declarations, extensionMembers, values: (source: ts.SourceFile, mappings?: string) =>
    mappings ? solidValues(program, source, mappings, extensionMembers.get(path.normalize(source.fileName))) : undefined };
}
