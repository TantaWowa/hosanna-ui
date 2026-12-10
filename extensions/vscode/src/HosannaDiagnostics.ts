// HosannaDiagnostics.ts
import * as vscode from 'vscode';
import * as ts from 'typescript';
import { Minimatch } from 'minimatch';


export class HosannaDiagnostics {
  private diagnosticCollection: vscode.DiagnosticCollection;
  private excludeMatchers!: Minimatch[];

  constructor() {
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection('ts-brs');
    this.updateExcludeMatchers();

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('vsc-hosanna-ui.excludeDiagnosticsGlobs')) {
        this.updateExcludeMatchers();
      }
    });
  }

  public analyzeDocument(document: vscode.TextDocument) {
    if (document.languageId !== 'typescript' || this.isExcluded(document.uri)) {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

    const firstLine = document.lineAt(0).text.trim();
    if (firstLine === '// hs:exclude-from-platform roku') {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

    const diagnostics = this.getDiagnostics(document);
    this.diagnosticCollection.set(document.uri, diagnostics);
  }

  public dispose() {
    this.diagnosticCollection.dispose();
  }

  private updateExcludeMatchers() {
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui');
    const excludeGlobs = config.get<string[]>('excludeDiagnosticsGlobs') || [];
    this.excludeMatchers = excludeGlobs.map(glob => new Minimatch(glob, { dot: true }));
  }

  private isExcluded(uri: vscode.Uri): boolean {
    const relativePath = vscode.workspace.asRelativePath(uri.fsPath);
    return this.excludeMatchers.some(matcher => matcher.match(relativePath));
  }

  private getDiagnostics(document: vscode.TextDocument): vscode.Diagnostic[] {
    // Keeping boilerplate for potential future use - lint handles diagnostics now
    return [];
  }

  private createDiagnostic(
    document: vscode.TextDocument,
    node: ts.Node,
    message: string,
    severity: vscode.DiagnosticSeverity,
    code?: number
  ): vscode.Diagnostic {
    const start = document.positionAt(node.getStart());
    const end = document.positionAt(node.getEnd());
    const diagnostic = new vscode.Diagnostic(new vscode.Range(start, end), message, severity);
    if (code) {
      diagnostic.code = code;
    }
    return diagnostic;
  }

  private isArrayType(expression: ts.Expression, sourceFile: ts.SourceFile): boolean {
    return ts.isArrayLiteralExpression(expression) ||
      (ts.isIdentifier(expression) && expression.text.toLowerCase().includes('array'));
  }

  private isComplexBinaryComparison(node: ts.BinaryExpression): boolean {
    const operators = [ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken,
    ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken,
    ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken];
    return operators.includes(node.operatorToken.kind) &&
      (this.isComplexExpression(node.left) || this.isComplexExpression(node.right));
  }

  private isComplexExpression(node: ts.Expression): boolean {
    return !(ts.isLiteralExpression(node) ||
      (ts.isIdentifier(node) && ['string', 'number', 'boolean'].includes(node.text.toLowerCase())));
  }

  private hasTypeInfo(node: ts.FunctionExpression): boolean {
    return node.parameters.some(p => !!p.type);
  }

  private isEnumOrLiteral(expression: ts.Expression): boolean {
    return ts.isLiteralExpression(expression) ||
      (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression));
  }
}