import * as vscode from 'vscode';

/**
 * Definition provider that resolves `pkg:/assets/...` and `assets/...` paths inside quoted strings
 * to actual files in the current workspace folder. It substitutes `@res` → `-fhd` before resolution.
 */
export class AssetDefinitionProvider implements vscode.DefinitionProvider {
  public async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken
  ): Promise<vscode.Location | undefined> {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder) {
      return undefined;
    }

    // Must be within a quoted string
    const quoteRange = document.getWordRangeAtPosition(position, /["'][^"']*["']/);
    if (!quoteRange) {
      return undefined;
    }

    const raw = document.getText(quoteRange);
    let value = raw.slice(1, -1);
    // Support optional comma-separated params, e.g., fonts: "...Poppins.ttf, 36"
    value = value.split(',')[0].trim();

    // Only handle pkg:/assets or assets/ paths
    if (!/^(pkg:\/\/|pkg:\/)?assets\//.test(value)) {
      return undefined;
    }

    // Substitute @res → -fhd
    value = value.replace(/@res/g, '-fhd');

    // Normalize leading pkg:/
    const normalized = value.replace(/^pkg:\/\//, 'pkg:/').replace(/^pkg:\//, 'pkg:/');
    const afterPkg = normalized.startsWith('pkg:/') ? normalized.substring('pkg:/'.length) : normalized;
    const relPath = afterPkg.startsWith('assets/') ? afterPkg : `assets/${afterPkg}`;
    const fileUri = vscode.Uri.joinPath(folder.uri, relPath);

    try {
      await vscode.workspace.fs.stat(fileUri);
      return new vscode.Location(fileUri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0)));
    } catch {
      return undefined;
    }
  }
}


