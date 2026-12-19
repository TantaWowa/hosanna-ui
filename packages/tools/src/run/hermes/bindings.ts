import ts from 'typescript';
import { prepareNavigation } from './navigation.js';

// Roku prepares nested functions lazily. Closing over thousands of names in
// one bundled JS file makes the first key and each new screen expensive.
// Use the TS emitter for scope-aware references, including shadowed names.
// The resulting table is module-private and has no runtime dependency on TS.
export function groupBindings(source: string): string {
  if (/\b__hosannaBindings\b|\b__hosannaExports\b/.test(source)) {
    throw new Error('Reserved identifier in the Roku UI bundle');
  }
  const file = prepareNavigation(ts.createSourceFile('app.js', source, ts.ScriptTarget.ES2020));
  const called = new Set<string>();
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) || ts.isTaggedTemplateExpression(node)) {
      let callee: ts.Expression = ts.isCallExpression(node) ? node.expression : node.tag;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if (ts.isIdentifier(callee)) called.add(callee.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);

  const exports: string[] = [];
  const names: string[] = [];
  const body: string[] = [];
  for (const statement of file.statements) {
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      if (statement.moduleSpecifier || !clause || !ts.isNamedExports(clause)) {
        throw new Error('Expected a self-contained Roku application with named exports');
      }
      for (const item of clause.elements) {
        names.push(item.name.text);
        exports.push(item.name.text + ': ' + (item.propertyName ?? item.name).text);
      }
    } else {
      // A bare call must remain bare. Changing fn() to table.fn() changes this.
      const move = ts.isVariableStatement(statement) && statement.declarationList.declarations.every(
        decl => ts.isIdentifier(decl.name) && !called.has(decl.name.text),
      );
      body.push((move ? 'export ' : '') + statement.getText(file));
    }
  }
  const result = ts.transpileModule([
    'namespace __hosannaBindings {', ...body,
    'export const __hosannaExports = {' + exports.join(', ') + '};',
    '}',
    'export const {' + names.join(', ') + '} = __hosannaBindings.__hosannaExports;',
  ].join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, removeComments: true },
    reportDiagnostics: true,
  });
  const error = result.diagnostics?.[0];
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  return result.outputText;
}
