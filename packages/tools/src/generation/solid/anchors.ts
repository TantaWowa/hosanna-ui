// hs:exclude-from-platform roku
import * as ts from 'typescript';

export type Field = { name: string; type: string; initial?: string | number | boolean };
export type Anchor = { name: string; base: string; fn: string; module: string; inputs: Field[]; outputs: Field[] };

export function unsupported(node: ts.Node, message: string): never {
  const source = node.getSourceFile();
  const position = source.getLineAndCharacterOfPosition(node.getStart());
  throw new Error(source.fileName + ':' + (position.line + 1) + ':' + (position.character + 1) + ' ' + message);
}
function properties(node: ts.Node) {
  if (!ts.isObjectLiteralExpression(node)) unsupported(node, 'Expected a literal anchor descriptor');
  const fields = new Map<string, ts.Expression>();
  for (const field of node.properties) {
    if (!ts.isPropertyAssignment(field) || !ts.isIdentifier(field.name)) unsupported(field, 'Expected a named descriptor field');
    fields.set(field.name.text, field.initializer);
  }
  return fields;
}
function readAnchor(descriptor: ts.Expression, fn: string, module: string): Anchor {
  const props = properties(descriptor);
  function identifier(key: string) {
    const n = props.get(key);
    if (!n || !ts.isStringLiteral(n) || !/^[A-Za-z_]\w*$/.test(n.text)) unsupported(descriptor, 'Expected a component ' + key);
    return n.text;
  }
  function fields(key: string): Field[] {
    const obj = props.get(key);
    if (!obj) return [];
    const result: Field[] = [];
    for (const [name, field] of properties(obj)) {
      if (!ts.isCallExpression(field) || !ts.isPropertyAccessExpression(field.expression) ||
        field.expression.expression.getText() !== 'FieldType') unsupported(field, 'Use a Roku FieldType');
      const types = new Map(Object.entries({ Object: 'assocarray', Number: 'integer', Array: 'array', Boolean: 'boolean', String: 'string' }));
      const type = types.get(field.expression.name.text);
      if (!type) unsupported(field, 'Unsupported anchor field type');
      const init = field.arguments[0];
      if (init && !(ts.isStringLiteral(init) || ts.isNumericLiteral(init) || init.kind === ts.SyntaxKind.TrueKeyword ||
        init.kind === ts.SyntaxKind.FalseKeyword)) unsupported(init, 'Expected a scalar field default');
      const initial = init && (ts.isStringLiteral(init) ? init.text : JSON.parse(init.getText()));
      result.push({ name, type, initial });
    }
    return result;
  }
  const base = identifier('extends');
  return { name: identifier('componentName'), base: base === 'FocusBoundaryBase' ? 'FocusBoundaryBaseShim' : base,
    fn, module, inputs: fields('inputFields'), outputs: fields('outputFields') };
}

export function anchorsOf(source: ts.SourceFile, module: string): Anchor[] {
  const definitions = new Map<string, ts.Expression>();
  const pairs = new Map<string, string>();
  function scan(n: ts.Node) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
      definitions.set(n.name.text, n.initializer);
    }
    if (ts.isCallExpression(n) && n.expression.getText() === 'defineAnchorNode' && n.arguments.length === 2) {
      pairs.set(n.arguments[0].getText(), n.arguments[1].getText());
    }
    ts.forEachChild(n, scan);
  }
  scan(source);
  // Older declareTsComponent projects export a description beside the implementation.
  for (const [name, node] of definitions) {
    if (name.endsWith('Description') && !pairs.has(name) && node.getText().includes('componentName:')) {
      pairs.set(name, name.slice(0, -'Description'.length));
    }
  }
  return [...pairs].map(([desc, fn]) => {
    const value = definitions.get(desc);
    if (!value || !/^[A-Za-z_]\w*$/.test(fn)) unsupported(source, 'Expected a local descriptor and implementation for ' + desc);
    return readAnchor(value, fn, module);
  });
}
