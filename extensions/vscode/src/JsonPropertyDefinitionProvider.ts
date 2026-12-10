import * as vscode from 'vscode';
import { DefinitionProvider } from 'vscode';
import { Node } from 'jsonc-parser';
import { jsonParseCache } from './lib/jsonParseCache';

/**
 * Definition provider that allows navigation to nested JSON properties using dot notation.
 * For example, typing "rows.regular" will navigate to the {rows: {regular: ...}} structure.
 */
export class JsonPropertyDefinitionProvider implements DefinitionProvider {
  public async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): Promise<vscode.Definition | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance', workspaceFolder);
    const enableOptimizations = config.get<boolean>('enableLargeFileOptimizations', true);
    
    // Early exit for very large files
    if (enableOptimizations) {
      const maxLines = config.get<number>('maxLinesForCompletions', 50000);
      if (maxLines > 0 && document.lineCount > maxLines) {
        return undefined;
      }
    }

    // Use async cache to avoid blocking
    const cached = await jsonParseCache.getOrParseAsync(document, token);
    
    if (token.isCancellationRequested || !cached) {
      return undefined;
    }

    const { tree: root, text } = cached;
    const offset = document.offsetAt(position);
    const { findNodeAtOffset } = require('jsonc-parser');

    if (!root) {
      return undefined;
    }

    const node = findNodeAtOffset(root, offset);
    if (!node) {
      return undefined;
    }

    // Extract the dot-notation path from the string node or word at cursor
    let path: string | undefined;

    if (node.type === 'string') {
      const nodeValue = node.value as string;
      // Check if it's a dot-notation path (e.g., "rows.regular")
      // Allow alphanumeric, underscore, and dots
      if (nodeValue.includes('.') && /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(nodeValue)) {
        path = nodeValue;
      }
    }

    // If we didn't find a path from the string node, try to get it from the word at cursor
    // This handles cases where the user might be typing the path outside of a string
    if (!path) {
      const wordRange = document.getWordRangeAtPosition(position, /[a-zA-Z_][a-zA-Z0-9_.]*/);
      if (wordRange) {
        const word = document.getText(wordRange);
        // Check if it's a valid dot-notation path
        if (word.includes('.') && /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(word)) {
          path = word;
        }
      }
    }

    if (!path) {
      return undefined;
    }

    // Split the path into parts
    const pathParts = path.split('.');
    if (pathParts.length < 2) {
      return undefined;
    }

    // Navigate through the JSON tree to find the matching property
    const result = this.findPropertyInTree(root, pathParts);
    if (!result) {
      return undefined;
    }

    // Prefer to return the property key node for better navigation UX
    // This highlights the property name (e.g., "regular" in rows.regular)
    const targetNode = result.keyNode || result.valueNode;

    // Create a location pointing to the found property key
    const startPos = this.offsetToPosition(text, targetNode.offset);
    const endPos = this.offsetToPosition(text, targetNode.offset + targetNode.length);
    return new vscode.Location(document.uri, new vscode.Range(startPos, endPos));
  }

  /**
   * Navigates through the JSON tree following the dot-notation path.
   * Returns an object with the key node (property name) and value node, or undefined if not found.
   */
  private findPropertyInTree(
    root: Node,
    pathParts: string[]
  ): { keyNode: Node; valueNode: Node } | undefined {
    let current: Node | undefined = root;
    let lastKeyNode: Node | undefined;

    for (const part of pathParts) {
      if (!current) {
        return undefined;
      }

      // Navigate to the next level
      if (current.type === 'object' && current.children) {
        // Find the property with the matching key
        const propertyNode = current.children.find(
          (child) =>
            child.type === 'property' &&
            child.children?.[0]?.type === 'string' &&
            child.children[0].value === part
        );

        if (!propertyNode || !propertyNode.children || propertyNode.children.length < 2) {
          return undefined;
        }

        // Store the key node for the last part (so we can return the property name)
        lastKeyNode = propertyNode.children[0];
        // Move to the value node
        current = propertyNode.children[1];
      } else if (current.type === 'array' && current.children) {
        // Handle array indices
        const index = parseInt(part, 10);
        if (isNaN(index) || index < 0 || index >= current.children.length) {
          return undefined;
        }
        current = current.children[index];
        lastKeyNode = undefined; // Arrays don't have key nodes
      } else {
        return undefined;
      }
    }

    // Return the key node if available (for the property name), otherwise the value node
    if (lastKeyNode) {
      return { keyNode: lastKeyNode, valueNode: current };
    }

    // If we ended on an array item or root, return the value node
    return { keyNode: current, valueNode: current };
  }

  /**
   * Converts a character offset to a Position in the document.
   */
  private offsetToPosition(text: string, offset: number): vscode.Position {
    let line = 0;
    let character = 0;

    for (let i = 0; i < offset && i < text.length; i++) {
      if (text[i] === '\n') {
        line++;
        character = 0;
      } else {
        character++;
      }
    }

    return new vscode.Position(line, character);
  }
}
