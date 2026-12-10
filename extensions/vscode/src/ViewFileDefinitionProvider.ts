import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

// Reentrancy guard to avoid infinite recursion when we call the built-in provider
let __definitionProxyDepth = 0;

export class ViewFileDefinitionProvider implements vscode.DefinitionProvider {
  async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): Promise<vscode.Location | vscode.Location[] | undefined> {
    // If we are already proxying builtin definitions, do not participate to avoid recursion
    if (__definitionProxyDepth > 0) {
      return undefined;
    }
    // Only act on real view files

    const wordRange = document.getWordRangeAtPosition(position, /[A-Za-z0-9_$.]+/);
    if (!wordRange) {
      return undefined;
    }
    const symbol = document.getText(wordRange);

    // First, ask VS Code for its normal definition results
    let baseDefs: (vscode.Location | vscode.LocationLink)[] | undefined;
    try {
      __definitionProxyDepth++;
      baseDefs = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
        'vscode.executeDefinitionProvider',
        document.uri,
        position
      );
    } catch {
      baseDefs = undefined;
    } finally {
      __definitionProxyDepth--;
    }

    const processOne = async (def: vscode.Location | vscode.LocationLink): Promise<vscode.Location | undefined> => {
      const isLink = (def as vscode.LocationLink).targetUri !== undefined;
      const targetUri = isLink ? (def as vscode.LocationLink).targetUri : (def as vscode.Location).uri;
      const targetRange = isLink
        ? ((def as vscode.LocationLink).targetSelectionRange || (def as vscode.LocationLink).targetRange)
        : (def as vscode.Location).range;
      const targetPath = targetUri.fsPath || targetUri.path || String(targetUri);

      // With GeneratedNavigation removed, pass through definitions unmodified
      return isLink ? new vscode.Location(targetUri as any, targetRange as any) : (def as vscode.Location);


    };

    if (baseDefs && baseDefs.length > 0) {
      const remapped = await Promise.all(baseDefs.map(processOne));
      const filtered = remapped.filter(Boolean) as vscode.Location[];
      return filtered.length === 1 ? filtered[0] : (filtered.length > 1 ? filtered : undefined);
    }

    // Fallback: if the editor didn't return builtin definitions (e.g., in tests),
    // simple import-based lookup (no generated remap anymore).
    const importRegex = new RegExp(`import\\s+\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s+from\\s+['\"]([^'\"]+)['\"]`);
    const text = document.getText();
    const importMatch = importRegex.exec(text);
    if (!importMatch) {
      return undefined;
    }
    const importPath = importMatch[1];
    const docDir = path.dirname(document.fileName);
    const resolvedGenerated = path.resolve(docDir, importPath);
    const candidateTs = `${resolvedGenerated}.ts`;
    const candidateJs = `${resolvedGenerated}.js`;
    const targetActual = fs.existsSync(candidateTs) ? candidateTs : (fs.existsSync(candidateJs) ? candidateJs : undefined);
    if (!targetActual) {
      return undefined;
    }
    const doc = await vscode.workspace.openTextDocument(targetActual);
    return new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 0));
  }
}
