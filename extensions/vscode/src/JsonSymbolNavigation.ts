import * as vscode from 'vscode';
import { JsonPropertySymbolProvider } from './JsonPropertySymbolProvider';

/**
 * Command handler for "Go to Symbol in JSON" - shows a Quick Pick with dotted-path
 * symbols and navigates on selection. Bypasses the built-in outline when the LSP
 * takes precedence for JSON files.
 */
export async function goToSymbolInJson(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || (editor.document.languageId !== 'json' && editor.document.languageId !== 'jsonc')) {
    vscode.window.showErrorMessage('Please open a JSON or JSONC file first.');
    return;
  }

  const provider = new JsonPropertySymbolProvider();
  const symbols = await provider.provideDocumentSymbols(editor.document, new vscode.CancellationTokenSource().token);
  if (symbols.length === 0) {
    vscode.window.showInformationMessage('No symbols found in this document.');
    return;
  }

  const items: vscode.QuickPickItem[] = symbols.map((s) => ({
    label: s.name,
    description: s.detail || undefined,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: 'Type to search (e.g. cells.regular)',
    matchOnDescription: true,
  });

  if (!picked) {
    return;
  }

  const symbol = symbols.find((s) => s.name === picked.label);
  if (!symbol) {
    return;
  }

  const range = symbol.selectionRange || symbol.range;
  await editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
  editor.selection = new vscode.Selection(range.start, range.end);
}
