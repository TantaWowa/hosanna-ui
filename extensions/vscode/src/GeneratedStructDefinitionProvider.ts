import * as vscode from 'vscode';
import * as path from 'path';

export class GeneratedStructDefinitionProvider implements vscode.DefinitionProvider {
  async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): Promise<vscode.Location | vscode.Location[] | undefined> {
    return undefined;
  }
}
