import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { findAllTSFiles } from '../lib/hosanna-tools-utils.js';

type NodeKind = 'node' | 'taskNode';

interface ExposedField {
  name: string;
  type: string;
}

interface ExposedFunctionParam {
  name: string;
  optional: boolean;
}

interface ExposedFunction {
  name: string;
  params: ExposedFunctionParam[];
}

interface NodeLibraryClass {
  kind: NodeKind;
  className: string;
  nodeName: string;
  extendsNode: string;
  sourceFile: string;
  fields: ExposedField[];
  functions: ExposedFunction[];
  hasStart: boolean;
}

interface InterfaceEntry {
  declaration: ts.InterfaceDeclaration;
}

// Mirrors NODE_LIBRARY_BASE_CLASSES / NODE_LIBRARY_BASE_INTERFACES in
// hosanna-transpiler/src/node-library/NodeLibraryGenerator.ts — the two
// emitters must agree on the authoring contract.
const NODE_LIBRARY_BASE_CLASSES = new Set(['HsSGNode', 'HsSGTask']);
const NODE_LIBRARY_BASE_INTERFACES = new Set(['ISGNode', 'ISGNNode', 'ISGISGNodeField', 'SGNode', 'ISGNTask']);

// Keep in sync with RESERVED_NODE_MEMBER_NAMES in
// hosanna-transpiler/src/node-library/NodeLibraryGenerator.ts (the transpiler
// errors; generate warns and skips so web-only flows still get feedback).
// 'run' is deliberately allowed — it is the task entry-point contract.
const RESERVED_NODE_MEMBER_NAMES = new Set([
  'init', 'constructor', 'start', 'top', 'global',
  'id', 'visible', 'opacity', 'translation', 'rotation', 'scale', 'focusable', 'focusedchild', 'change', 'childrencount',
  'control', 'state', 'functionname',
  'callfunc', 'findnode', 'issamenode', 'subtype', 'issubtype', 'parentsubtype', 'clone', 'threadinfo', 'getscene',
  'appendchild', 'appendchildren', 'insertchild', 'removechild', 'removechildindex', 'removechildren', 'getchild', 'getchildcount', 'getchildren', 'createchild', 'replacechild', 'reparent', 'getparent',
  'observefield', 'unobservefield', 'observefieldscoped', 'unobservefieldscoped',
  'setfield', 'getfield', 'hasfield', 'addfield', 'addfields', 'setfields', 'getfields', 'removefield', 'removefields', 'update', 'queuefields', 'signalbeacon', 'keys', 'items', 'getall', 'addreplace', 'count', 'delete',
  'setfocus', 'hasfocus', 'isinfocuschain',
  'render', 'mount', 'unmount', 'setparent', 'div', 'children', 'parent',
]);

export function generateNodeLibraryMocks(rootFolder: string, generatedFolder: string): number {
  const root = path.resolve(rootFolder);
  const generated = path.resolve(generatedFolder);
  const sourceFiles = findAllTSFiles(root)
    .filter(file =>
      file.endsWith('.ts') &&
      !file.endsWith('.d.ts') &&
      !file.endsWith('.test.ts') &&
      !file.endsWith('.spec.ts') &&
      !file.includes(`${path.sep}src-generated${path.sep}`)
    )
    .map(file => parseSourceFile(file));

  const interfaces = collectInterfaces(sourceFiles);
  const classes = sourceFiles.flatMap(sourceFile => collectNodeLibraryClasses(sourceFile, interfaces));

  if (classes.length === 0) {
    return 0;
  }

  const outputDir = path.join(generated, 'node-library');
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'register-node-library-mocks.ts'), renderRegistrationFile(classes, outputDir), 'utf8');
  return classes.length;
}

function parseSourceFile(filePath: string): ts.SourceFile {
  const source = fs.readFileSync(filePath, 'utf8');
  return ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function collectInterfaces(sourceFiles: ts.SourceFile[]): Map<string, InterfaceEntry> {
  const interfaces = new Map<string, InterfaceEntry>();
  for (const sourceFile of sourceFiles) {
    const visit = (node: ts.Node) => {
      if (ts.isInterfaceDeclaration(node) && !interfaces.has(node.name.text)) {
        interfaces.set(node.name.text, { declaration: node });
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return interfaces;
}

function collectNodeLibraryClasses(sourceFile: ts.SourceFile, interfaces: Map<string, InterfaceEntry>): NodeLibraryClass[] {
  const classes: NodeLibraryClass[] = [];

  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node) && node.name) {
      const classDecorator = getDecoratorCall(node, ['node', 'taskNode']);
      if (classDecorator) {
        const nodeName = getStringArg(classDecorator.call, 0);
        if (nodeName) {
          const collected = collectClass(sourceFile.fileName, node, classDecorator, nodeName, interfaces);
          if (collected) {
            classes.push(collected);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return classes;
}

function collectClass(
  sourceFilePath: string,
  node: ts.ClassDeclaration,
  classDecorator: { name: string; call: ts.CallExpression },
  nodeName: string,
  interfaces: Map<string, InterfaceEntry>
): NodeLibraryClass | undefined {
  const kind = classDecorator.name as NodeKind;
  const extendsNode = getStringArg(classDecorator.call, 1) ?? (kind === 'taskNode' ? 'Task' : 'Node');

  const topInterfaceName = getTopInterfaceName(node);
  const contract = topInterfaceName
    ? collectInterfaceContract(topInterfaceName, interfaces, new Set())
    : { fields: [], functions: [] };

  const isReserved = (name: string) => RESERVED_NODE_MEMBER_NAMES.has(name.toLowerCase());
  for (const member of [...contract.fields.map(field => field.name), ...contract.functions.map(func => func.name)]) {
    if (isReserved(member)) {
      console.warn(`[node-library] ${nodeName}: "${member}" is a reserved node member name — skipped in the web mock. The Roku build will reject it; rename it on the top interface.`);
    }
  }
  contract.fields = contract.fields.filter(field => !isReserved(field.name));
  contract.functions = contract.functions.filter(func => !isReserved(func.name));

  let hasStart = false;
  for (const member of node.members) {
    if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name) && member.name.text === 'start') {
      hasStart = true;
    }
  }

  return {
    kind,
    className: node.name!.text,
    nodeName,
    extendsNode,
    sourceFile: sourceFilePath,
    fields: contract.fields,
    functions: contract.functions,
    hasStart,
  };
}

function getTopInterfaceName(node: ts.ClassDeclaration): string | undefined {
  for (const heritage of node.heritageClauses ?? []) {
    for (const type of heritage.types) {
      const baseName = getEntityName(type.expression);
      if (!baseName || !NODE_LIBRARY_BASE_CLASSES.has(baseName)) {
        continue;
      }
      const topType = type.typeArguments?.[0];
      if (topType && ts.isTypeReferenceNode(topType)) {
        return getEntityName(topType.typeName);
      }
      return undefined;
    }
  }
  return undefined;
}

function collectInterfaceContract(
  interfaceName: string,
  interfaces: Map<string, InterfaceEntry>,
  visited: Set<string>
): { fields: ExposedField[]; functions: ExposedFunction[] } {
  if (visited.has(interfaceName)) {
    return { fields: [], functions: [] };
  }
  visited.add(interfaceName);

  const entry = interfaces.get(interfaceName);
  if (!entry) {
    return { fields: [], functions: [] };
  }

  const fields: ExposedField[] = [];
  const functions: ExposedFunction[] = [];

  for (const heritage of entry.declaration.heritageClauses ?? []) {
    for (const type of heritage.types) {
      const baseName = getEntityName(type.expression);
      if (!baseName || NODE_LIBRARY_BASE_INTERFACES.has(baseName)) {
        continue;
      }
      const inherited = collectInterfaceContract(baseName, interfaces, visited);
      fields.push(...inherited.fields);
      functions.push(...inherited.functions);
    }
  }

  for (const member of entry.declaration.members) {
    if (ts.isPropertySignature(member) && ts.isIdentifier(member.name)) {
      const functionParams = member.type && getFunctionTypeParams(member.type);
      if (functionParams) {
        functions.push({ name: member.name.text, params: functionParams });
        continue;
      }
      const type = member.type && getXmlFieldType(member.type);
      if (type) {
        fields.push({ name: member.name.text, type });
      }
    } else if (ts.isMethodSignature(member) && ts.isIdentifier(member.name)) {
      functions.push({
        name: member.name.text,
        params: getParameterNames(member.parameters),
      });
    }
  }

  return { fields, functions };
}

function renderRegistrationFile(classes: NodeLibraryClass[], outputDir: string): string {
  const baseClasses = new Set(classes.map(item => webBaseClass(item)));
  const imports = [
    `import { TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';`,
    `import { registerWebSgNodeFactory } from '@hs-src/hosanna-bridge-targets/web/sg/WebFactoryFunctions';`,
    ...[...baseClasses].sort().map(base => `import { ${base} } from '@hs-src/hosanna-bridge-targets/web/sg/${base}';`),
    `import { createWebTaskGlobalAA, runWithGlobalAA } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';`,
    ...classes.map(item => `import { ${item.className} } from '${toImportPath(outputDir, item.sourceFile)}';`),
  ];

  const body = classes.map(renderWrapperClass).join('\n\n');
  const registrations = classes
    .map(item => `registerWebSgNodeFactory('${item.nodeName}', Web${item.nodeName});`)
    .join('\n');

  return [
    '// This file is auto-generated. Do not edit manually.',
    '/* eslint-disable @typescript-eslint/no-explicit-any */',
    ...imports,
    '',
    body,
    '',
    'export function registerNodeLibraryMocks(): void {',
    registrations.split('\n').map(line => `  ${line}`).join('\n'),
    '}',
    '',
  ].join('\n');
}

function webBaseClass(item: NodeLibraryClass): string {
  if (item.kind === 'taskNode') {
    return 'WebSGTask';
  }
  return item.extendsNode.toLowerCase() === 'group' ? 'WebSGGroup' : 'WebSGNode';
}

function fieldDefault(field: ExposedField): string {
  switch (field.type) {
    case 'string':
      return `''`;
    case 'boolean':
      return 'false';
    case 'integer':
    case 'float':
      return '0';
    case 'assocarray':
      return '{}';
    case 'array':
      return '[]';
    default:
      return 'undefined';
  }
}

function renderWrapperClass(item: NodeLibraryClass): string {
  const baseClass = webBaseClass(item);
  // control/state/functionName live on WebSGTask itself — never redeclare them.
  const reservedTaskFields = new Set(['control', 'state', 'functionName']);
  const fields = item.fields.filter(field => !(item.kind === 'taskNode' && reservedTaskFields.has(field.name)));
  const fieldDefaults = fields.map(field => `${field.name}: ${fieldDefault(field)}`).join(', ');

  const constructorLines = [
    `    super();`,
    fields.length > 0 ? `    this.addFields({ ${fieldDefaults} });` : '',
    `    this.__hsInstance = new ${item.className}();`,
    `    (this.__hsInstance as unknown as { top: unknown }).top = this;`,
    item.kind === 'taskNode' ? `    this.observeFieldScoped('control', () => this.__hsOnControlChanged());` : '',
    item.kind === 'node' && item.hasStart ? `    this.__hsInstance.start();` : '',
  ].filter(Boolean);

  const methods = item.functions.map(func => {
    const signature = func.params.map(param => `${param.name}${param.optional ? '?' : ''}: unknown`).join(', ');
    const args = func.params.map(param => param.name).join(', ');
    return `  ${func.name}(${signature}) {\n    return (this.__hsInstance as any).${func.name}(${args});\n  }`;
  });

  // mirror the Roku XML <function> interface: callFunc/CallFunc dispatches to
  // the exposed functions (the platform base CallFunc is a warn-only stub)
  if (item.functions.length > 0) {
    const cases = item.functions
      .map(func => `      case '${func.name}': return (this.__hsInstance as any).${func.name}(...args);`)
      .join('\n');
    methods.push([
      `  override CallFunc(funcName: string, ...args: unknown[]): unknown {`,
      `    switch (funcName) {`,
      cases,
      `      default: return super.CallFunc(funcName, ...args);`,
      `    }`,
      `  }`,
    ].join('\n'));
  }

  const taskMethods = item.kind === 'taskNode'
    ? [
      `  private __hsOnControlChanged(): void {`,
      `    if (this.control === TaskControl.Run) {`,
      `      if (this.state === 'run') { return; }`,
      `      this.__hsCancelled = false;`,
      `      this.state = 'run';`,
      `      // Roku starts the task thread asynchronously after control is set; match that timing.`,
      `      Promise.resolve().then(() => this.__hsExecute());`,
      `    } else if (this.control === TaskControl.Stop) {`,
      `      if (this.state === 'run') {`,
      `        this.__hsCancelled = true;`,
      `        this.state = 'stop';`,
      `      }`,
      `    }`,
      `  }`,
      ``,
      `  private __hsExecute(): void {`,
      `    if (this.__hsCancelled) { return; }`,
      `    const parentAA = GetGlobalAA() as Record<string, any>;`,
      `    const taskAA = createWebTaskGlobalAA(this.id || '${item.nodeName}', parentAA, this) as Record<string, any>;`,
      `    // On Roku every task scope initializes its own runtime services; on web the`,
      `    // mock bridges the parent scope's services so @inject resolves inside run().`,
      `    taskAA.__hs_container = Object.create(parentAA.__hs_container ?? {});`,
      `    taskAA.__hs_ioc = parentAA.__hs_ioc;`,
      `    let result: unknown;`,
      `    try {`,
      `      result = runWithGlobalAA(taskAA, () => this.__hsInstance.run());`,
      `    } catch (error) {`,
      `      console.error('${item.nodeName} run() threw', error);`,
      `      this.__hsFinish(undefined, 'stop');`,
      `      return;`,
      `    }`,
      `    const thenable = result as { then?: (onFulfilled: (value: unknown) => void, onRejected: (error: unknown) => void) => unknown } | undefined;`,
      `    if (thenable && typeof thenable.then === 'function') {`,
      `      thenable.then(`,
      `        value => this.__hsFinish(value, 'done'),`,
      `        error => {`,
      `          console.error('${item.nodeName} run() rejected', error);`,
      `          this.__hsFinish(undefined, 'stop');`,
      `        }`,
      `      );`,
      `    } else {`,
      `      this.__hsFinish(result, 'done');`,
      `    }`,
      `  }`,
      ``,
      `  private __hsFinish(value: unknown, state: string): void {`,
      `    if (this.__hsCancelled) { return; }`,
      `    if (state === 'done' && this.hasField('output')) {`,
      `      (this as Record<string, unknown>)['output'] = value;`,
      `    }`,
      `    this.state = state;`,
      `  }`,
    ].join('\n')
    : '';

  return [
    `class Web${item.nodeName} extends ${baseClass} {`,
    `  private __hsInstance: ${item.className};`,
    item.kind === 'taskNode' ? `  private __hsCancelled = false;` : '',
    `  constructor() {`,
    ...constructorLines,
    `  }`,
    ...methods,
    taskMethods,
    `}`,
  ].filter(Boolean).join('\n');
}

function toImportPath(fromDir: string, targetFile: string): string {
  const relative = path.relative(fromDir, targetFile).replace(/\\/g, '/').replace(/\.ts$/, '');
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function getDecoratorCall(node: ts.Node, names: string[]): { name: string; call: ts.CallExpression } | undefined {
  const decorators = ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined;
  for (const decorator of decorators ?? []) {
    const expression = decorator.expression;
    if (!ts.isCallExpression(expression)) {
      continue;
    }
    const name = getExpressionName(expression.expression);
    if (name && names.includes(name)) {
      return { name, call: expression };
    }
  }
  return undefined;
}

function getExpressionName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) {
    return expression.text;
  }
  if (ts.isPropertyAccessExpression(expression)) {
    return expression.name.text;
  }
  return undefined;
}

function getEntityName(expression: ts.EntityName | ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) {
    return expression.text;
  }
  if (ts.isQualifiedName(expression)) {
    return expression.right.text;
  }
  if (ts.isPropertyAccessExpression(expression)) {
    return expression.name.text;
  }
  return undefined;
}

function getStringArg(call: ts.CallExpression, index: number): string | undefined {
  const arg = call.arguments[index];
  return arg && ts.isStringLiteralLike(arg) ? arg.text : undefined;
}

function getXmlFieldType(type: ts.TypeNode): string | undefined {
  switch (type.kind) {
    case ts.SyntaxKind.StringKeyword:
    case ts.SyntaxKind.StringLiteral:
      return 'string';
    case ts.SyntaxKind.BooleanKeyword:
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return 'boolean';
    case ts.SyntaxKind.NumberKeyword:
      return 'float';
    case ts.SyntaxKind.AnyKeyword:
    case ts.SyntaxKind.UnknownKeyword:
    case ts.SyntaxKind.ObjectKeyword:
      return 'object';
  }

  if (ts.isArrayTypeNode(type) || ts.isTupleTypeNode(type)) {
    return 'array';
  }

  if (ts.isTypeLiteralNode(type)) {
    return 'assocarray';
  }

  if (ts.isUnionTypeNode(type)) {
    const concreteTypes = type.types.filter(item => item.kind !== ts.SyntaxKind.UndefinedKeyword && item.kind !== ts.SyntaxKind.NullKeyword);
    return concreteTypes.length === 1 ? getXmlFieldType(concreteTypes[0]) : undefined;
  }

  if (ts.isTypeReferenceNode(type)) {
    const typeName = getEntityName(type.typeName);
    const lowerTypeName = typeName?.toLowerCase();
    if (!lowerTypeName) {
      return undefined;
    }
    if (lowerTypeName === 'array' || lowerTypeName === 'readonlyarray') {
      return 'array';
    }
    if (lowerTypeName === 'record') {
      return 'assocarray';
    }
    if (lowerTypeName === 'object') {
      return 'object';
    }
    if (lowerTypeName === 'string') {
      return 'string';
    }
    if (lowerTypeName === 'boolean') {
      return 'boolean';
    }
    if (lowerTypeName === 'number') {
      return 'float';
    }
    if (lowerTypeName.endsWith('node')) {
      return 'node';
    }
  }

  return undefined;
}

function getFunctionTypeParams(type: ts.TypeNode): ExposedFunctionParam[] | undefined {
  if (ts.isFunctionTypeNode(type)) {
    return getParameterNames(type.parameters);
  }
  return undefined;
}

function getParameterNames(parameters: ts.NodeArray<ts.ParameterDeclaration>): ExposedFunctionParam[] {
  return parameters
    .filter(param => ts.isIdentifier(param.name))
    .map(param => ({
      name: (param.name as ts.Identifier).text,
      optional: !!param.questionToken || !!param.initializer,
    }));
}
