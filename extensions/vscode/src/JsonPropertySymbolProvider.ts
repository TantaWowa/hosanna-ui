import * as vscode from 'vscode';
import { DocumentSymbolProvider, SymbolKind } from 'vscode';
import { Node } from 'jsonc-parser';
import { jsonParseCache } from './lib/jsonParseCache';

/**
 * Document symbol provider that creates symbols for nested JSON properties using dot notation.
 * This enables "Go to Symbol" (@) to find properties like "rows.regular" in JSON files.
 */
export class JsonPropertySymbolProvider implements DocumentSymbolProvider {
  public async provideDocumentSymbols(
    document: vscode.TextDocument,
    token: vscode.CancellationToken
  ): Promise<vscode.DocumentSymbol[]> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance', workspaceFolder);
    const enableOptimizations = config.get<boolean>('enableLargeFileOptimizations', true);
    
    // Try sync cache first for instant response when already warm
    let cached = jsonParseCache.getOrParse(document);

    // If cache is cold (e.g. file just opened), await async parse so "Go to Symbol" works
    if (!cached) {
      cached = await jsonParseCache.getOrParseAsync(document, token) ?? undefined;
    }

    if (token.isCancellationRequested || !cached) {
      return [];
    }

    const { tree: root } = cached;
    if (!root) {
      return [];
    }

    const symbols: vscode.DocumentSymbol[] = [];

    const maxSymbols = enableOptimizations
      ? config.get<number>('maxSymbolsForDocumentSymbols', 10000)
      : 0;

    await this.buildSymbolsAsync(root, [], symbols, document, token, maxSymbols);

    if (token.isCancellationRequested) {
      return [];
    }

    return symbols;
  }

  /**
   * Recursively builds symbols for nested JSON properties (async with yields).
   * Creates symbols with dot-notation names like "rows.regular" for easy searching.
   * Yields periodically to avoid blocking save operations.
   */
  private async buildSymbolsAsync(
    node: Node,
    path: string[],
    symbols: vscode.DocumentSymbol[],
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
    maxSymbols: number,
    symbolCount: { count: number } = { count: 0 }
  ): Promise<void> {
    if (!node || (maxSymbols > 0 && symbolCount.count >= maxSymbols)) {
      return;
    }

    // Yield every 50 symbols to avoid blocking (for files with 3000+ symbols)
    if (symbolCount.count > 0 && symbolCount.count % 50 === 0) {
      await new Promise(resolve => setImmediate(resolve));
      if (token.isCancellationRequested) {
        return;
      }
    }

    if (node.type === 'object' && node.children) {
      for (const propertyNode of node.children) {
        if (token.isCancellationRequested || (maxSymbols > 0 && symbolCount.count >= maxSymbols)) {
          return;
        }
        
        if (propertyNode.type === 'property' && propertyNode.children && propertyNode.children.length >= 2) {
          const keyNode = propertyNode.children[0];
          const valueNode = propertyNode.children[1];

          if (keyNode.type === 'string' && keyNode.value) {
            const keyName = keyNode.value as string;
            const currentPath = [...path, keyName];
            const fullPath = currentPath.join('.');

            // Create a symbol for this property
            const keyStartPos = document.positionAt(keyNode.offset);
            const keyEndPos = document.positionAt(keyNode.offset + keyNode.length);
            const valueEndPos = document.positionAt(valueNode.offset + valueNode.length);

            const symbol = new vscode.DocumentSymbol(
              fullPath, // Use dot-notation path as the symbol name
              this.getValueTypeDescription(valueNode),
              this.getSymbolKind(valueNode),
              new vscode.Range(keyStartPos, valueEndPos),
              new vscode.Range(keyStartPos, keyEndPos)
            );

            symbols.push(symbol);
            symbolCount.count++;

            // Recursively process nested objects and arrays
            if (valueNode.type === 'object' || valueNode.type === 'array') {
              await this.buildSymbolsAsync(valueNode, currentPath, symbols, document, token, maxSymbols, symbolCount);
            }
          }
        }
      }
    } else if (node.type === 'array' && node.children) {
      for (let i = 0; i < node.children.length; i++) {
        if (token.isCancellationRequested || (maxSymbols > 0 && symbolCount.count >= maxSymbols)) {
          return;
        }
        const itemNode = node.children[i];
        const currentPath = [...path, i.toString()];
        await this.buildSymbolsAsync(itemNode, currentPath, symbols, document, token, maxSymbols, symbolCount);
      }
    }
  }

  /**
   * Gets a description of the value type for the symbol detail.
   */
  private getValueTypeDescription(node: Node): string {
    switch (node.type) {
      case 'object':
        return 'object';
      case 'array':
        return 'array';
      case 'string':
        return 'string';
      case 'number':
        return 'number';
      case 'boolean':
        return 'boolean';
      case 'null':
        return 'null';
      default:
        return '';
    }
  }

  /**
   * Gets the appropriate SymbolKind for the node type.
   */
  private getSymbolKind(node: Node): SymbolKind {
    switch (node.type) {
      case 'object':
        return SymbolKind.Object;
      case 'array':
        return SymbolKind.Array;
      case 'string':
        return SymbolKind.String;
      case 'number':
        return SymbolKind.Number;
      case 'boolean':
        return SymbolKind.Boolean;
      default:
        return SymbolKind.Property;
    }
  }

}
