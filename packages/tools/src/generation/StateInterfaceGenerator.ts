/* eslint-disable @typescript-eslint/no-explicit-any */
import * as ts from 'typescript';

export class StateInterfaceGenerator {
  static generate(viewClassNode: ts.ClassDeclaration, viewName: string, sourceFile: ts.SourceFile, members: ts.Node[], viewStateClassName: string = 'ViewState'): string {
    const stateFields: { name: string; type: string }[] = [];

    for (const member of viewClassNode.members) {
      if (!ts.isPropertyDeclaration(member)) continue;

      // Skip private or protected members
      if (
        member.modifiers &&
        member.modifiers.some(
          (mod) =>
            mod.kind === ts.SyntaxKind.PrivateKeyword ||
            mod.kind === ts.SyntaxKind.ProtectedKeyword
        )
      ) {
        continue;
      }

      const stateField = getStateField(member);
      if (!stateField) {
        continue;
      }

      const name = (member.name as ts.Identifier)?.text;
      if (!name) continue;

      let typeText = 'any';

      if (member.type) {
        typeText = member.type.getText(sourceFile);
      } else if (member.initializer) {
        typeText = this.inferTypeFromInitializer(member.initializer);
      }

      members.push(member);
      stateFields.push({ name, type: typeText });
    }

    const typeParams = viewClassNode.typeParameters ?? [];
    const typeParamDeclFull = typeParams.length ? `<${typeParams.map(tp => tp.getText(sourceFile)).join(', ')}>` : '';
    const typeParamDeclWithDefaults = typeParams.length ? `<${typeParams.map(tp => `${tp.name.getText(sourceFile)} = any`).join(', ')}>` : '';
    const interfaceName = `${viewName}State`;

    const interfaceBody = stateFields
      .map((f) => `  ${f.name}?: ${f.type};`)
      .join('\n');

    // Only propagate generics to the state interface if any state field references a type parameter
    const typeParamNames = typeParams.map(tp => tp.name.getText(sourceFile));
    const usesGenericsInState = typeParamNames.length > 0 && stateFields.some(f => typeParamNames.some(name => f.type.includes(name)));

    // Prefer defaults so that referring to the interface without type args continues to work in user code
    const typeParamDecl = usesGenericsInState ? (typeParamDeclWithDefaults || typeParamDeclFull) : '';
    return `export interface ${interfaceName}${typeParamDecl} extends ${viewStateClassName} {\n${interfaceBody}\n}\n`;
  }

  private static getDecoratorName(decorator: ts.Decorator): string | undefined {
    if (ts.isCallExpression(decorator.expression)) {
      const expr = decorator.expression.expression;
      if (ts.isIdentifier(expr)) {
        return expr.text;
      }
    } else if (ts.isIdentifier(decorator.expression)) {
      return decorator.expression.text;
    }
    return undefined;
  }

  private static inferTypeFromInitializer(initializer: ts.Expression): string {
    switch (initializer.kind) {
      case ts.SyntaxKind.StringLiteral:
        return 'string';
      case ts.SyntaxKind.NumericLiteral:
        return 'number';
      case ts.SyntaxKind.TrueKeyword:
      case ts.SyntaxKind.FalseKeyword:
        return 'boolean';
      case ts.SyntaxKind.ArrayLiteralExpression:
        return 'any[]';
      case ts.SyntaxKind.ObjectLiteralExpression:
        return 'Record<string, any>';
      default:
        return 'any';
    }
  }
}



function getStateField(node: ts.Node): string | undefined {
  for (const modifier of (node as any).modifiers || []) {
    if (ts.isDecorator(modifier)) {
      const name = (ts.isCallExpression(modifier?.expression) && (modifier?.expression?.expression as any)?.text) || (ts.isIdentifier(modifier?.expression) && (modifier?.expression as any)?.text);
      if (name === 'state') {
        return 'state';
      } else if (name === 'layoutState') {
        return 'layoutState';
      } else if (name === 'injectState') {
        return 'injectState';
      } else if (name === 'observable') {
        return 'observable';
      } else if (name === 'injectObservable') {
        return 'injectObservable';
      }
    }

  }
  return undefined;
}