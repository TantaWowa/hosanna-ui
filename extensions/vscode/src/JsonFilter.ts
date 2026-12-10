import * as vscode from 'vscode';
import { parseTree, Node } from 'jsonc-parser';

interface PathMatch {
  path: string;
  exact: boolean; // true for exact path match, false for prefix match
}

export class JsonFilter {
  private decorationType: vscode.TextEditorDecorationType | undefined;
  private activeEditor: vscode.TextEditor | undefined;
  private filterPaths: PathMatch[] = [];
  private isActive: boolean = false;

  constructor() {
    // Create decoration type to darken non-matching lines
    this.decorationType = vscode.window.createTextEditorDecorationType({
      opacity: '0.3',
      isWholeLine: true
    });
  }

  public async activate(editor?: vscode.TextEditor) {
    const targetEditor = editor || vscode.window.activeTextEditor;
    if (!targetEditor || (targetEditor.document.languageId !== 'json' && targetEditor.document.languageId !== 'jsonc')) {
      vscode.window.showErrorMessage('Please open a JSON or JSONC file first.');
      return;
    }

    this.activeEditor = targetEditor;

    // Prompt for filter keys
    const input = await vscode.window.showInputBox({
      prompt: 'Enter filter keys (comma-separated, supports dot notation like "cells.regular")',
      placeHolder: 'e.g., cells,rows or cells.regular',
      value: this.filterPaths.map(p => p.path).join(',')
    });

    if (input === undefined) {
      return; // User cancelled
    }

    if (input.trim() === '') {
      // Clear filter
      await this.deactivate();
      return;
    }

    // Parse filter paths
    this.filterPaths = input.split(',').map(path => {
      const trimmed = path.trim();
      return {
        path: trimmed,
        exact: trimmed.includes('.') // Dot notation means exact path match
      };
    });

    this.isActive = true;
    this.applyFilter();
  }

  public async deactivate() {
    this.isActive = false;
    this.filterPaths = [];
    if (this.activeEditor && this.decorationType) {
      this.activeEditor.setDecorations(this.decorationType, []);
    }

    // Unfold everything when deactivating
    if (this.activeEditor) {
      try {
        await vscode.commands.executeCommand('editor.unfoldAll');
      } catch (error) {
        // Ignore errors
      }
    }

    this.activeEditor = undefined;
  }

  private async applyFilter() {
    if (!this.activeEditor || !this.decorationType) {
      return;
    }

    const document = this.activeEditor.document;
    const text = document.getText();

    try {
      const root = parseTree(text);
      if (!root) {
        return;
      }

      // Step 1: Darken non-matching lines with decorations
      const lineMatches = new Map<number, boolean>();
      for (let i = 0; i < document.lineCount; i++) {
        lineMatches.set(i, false);
      }
      this.findMatchingNodes(root, text, [], lineMatches);

      const decorations: vscode.Range[] = [];
      for (let i = 0; i < document.lineCount; i++) {
        if (!lineMatches.get(i)) {
          const line = document.lineAt(i);
          decorations.push(line.range);
        }
      }
      this.activeEditor.setDecorations(this.decorationType, decorations);

      // Step 2: Collapse everything first
      await vscode.commands.executeCommand('editor.foldAll');
      await new Promise(resolve => setTimeout(resolve, 100));

      // Step 3: Find matching nodes and their parent paths
      interface MatchInfo {
        range: vscode.Range;
        parentRanges: vscode.Range[]; // Path from root to this match
      }
      const matches: MatchInfo[] = [];
      this.findMatchingRangesWithParents(root, text, [], matches, document, []);

      if (matches.length > 0) {
        // Save current selection and view state
        const originalSelection = this.activeEditor.selection;
        const originalVisibleRange = this.activeEditor.visibleRanges[0];

        // Step 4: Unfold recursively ONLY at matching keys (do not cascade)
        for (const match of matches) {
          // Set cursor to the matching range
          this.activeEditor.selection = new vscode.Selection(match.range.start, match.range.start);
          await new Promise(resolve => setTimeout(resolve, 10));

          // Unfold recursively ONCE at this match position
          try {
            await vscode.commands.executeCommand('editor.unfoldRecursively');
            await new Promise(resolve => setTimeout(resolve, 5));
          } catch (error) {
            // Ignore errors
          }
        }

        // Step 5: Walk up to root from each match and unfold parents (one level each)
        // Collect unique parent ranges to avoid duplicates
        const parentRangesMap = new Map<string, vscode.Range>();
        for (const match of matches) {
          for (const parentRange of match.parentRanges) {
            const key = `${parentRange.start.line}:${parentRange.start.character}`;
            if (!parentRangesMap.has(key)) {
              parentRangesMap.set(key, parentRange);
            }
          }
        }

        // Sort parents from root to leaf (top to bottom)
        const sortedParents = Array.from(parentRangesMap.values()).sort((a, b) => {
          if (a.start.line !== b.start.line) {
            return a.start.line - b.start.line;
          }
          return a.start.character - b.start.character;
        });

        // Unfold each parent one level (walk up to root)
        for (const parentRange of sortedParents) {
          this.activeEditor.selection = new vscode.Selection(parentRange.start, parentRange.start);
          await new Promise(resolve => setTimeout(resolve, 10));

          try {
            await vscode.commands.executeCommand('editor.unfold');
            await new Promise(resolve => setTimeout(resolve, 5));
          } catch (error) {
            // Ignore errors - might already be unfolded
          }
        }

        // Restore original selection and view
        this.activeEditor.selection = originalSelection;
        if (originalVisibleRange) {
          this.activeEditor.revealRange(originalVisibleRange, vscode.TextEditorRevealType.Default);
        }
      }
    } catch (error) {
      vscode.window.showErrorMessage(`Error parsing JSON: ${error}`);
    }
  }

  private findMatchingNodes(
    node: Node,
    text: string,
    currentPath: string[],
    lineMatches: Map<number, boolean>
  ) {
    const nodePath = currentPath.join('.');

    // Check if this path matches any filter
    const matches = this.filterPaths.some(filter => {
      if (filter.exact) {
        return nodePath === filter.path || nodePath.startsWith(filter.path + '.');
      } else {
        return nodePath === filter.path || nodePath.startsWith(filter.path + '.');
      }
    });

    if (matches) {
      // Mark all lines in this node's range as matching
      const startOffset = node.offset;
      const endOffset = node.offset + node.length;
      const startPos = this.offsetToPosition(text, startOffset);
      const endPos = this.offsetToPosition(text, endOffset);

      for (let line = startPos.line; line <= endPos.line; line++) {
        lineMatches.set(line, true);
      }
    }

    // Recursively process children
    if (node.children) {
      if (node.type === 'object') {
        for (const propertyNode of node.children) {
          if (propertyNode.type === 'property' && propertyNode.children && propertyNode.children.length >= 2) {
            const keyNode = propertyNode.children[0];
            const valueNode = propertyNode.children[1];

            if (keyNode && keyNode.type === 'string' && keyNode.value) {
              const keyText = keyNode.value as string;
              const newPath = [...currentPath, keyText];
              this.findMatchingNodes(valueNode, text, newPath, lineMatches);
            }
          }
        }
      } else if (node.type === 'array') {
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i];
          const newPath = [...currentPath, i.toString()];
          this.findMatchingNodes(child, text, newPath, lineMatches);
        }
      }
    }
  }

  private findMatchingRangesWithParents(
    node: Node,
    text: string,
    currentPath: string[],
    matches: Array<{ range: vscode.Range; parentRanges: vscode.Range[] }>,
    document: vscode.TextDocument,
    parentRanges: vscode.Range[]
  ) {
    const nodePath = currentPath.join('.');

    // Check if this path matches any filter
    const nodeMatches = this.filterPaths.some(filter => {
      if (filter.exact) {
        return nodePath === filter.path || nodePath.startsWith(filter.path + '.');
      } else {
        return nodePath === filter.path || nodePath.startsWith(filter.path + '.');
      }
    });

    // Create range for this node if it's a container
    const startPos = this.offsetToPosition(text, node.offset);
    const endPos = this.offsetToPosition(text, node.offset + node.length);
    const nodeRange = new vscode.Range(startPos, endPos);
    const isContainer = node.type === 'object' || node.type === 'array';
    const isFoldable = startPos.line < endPos.line && isContainer;

    if (nodeMatches && isFoldable) {
      // This node matches - add it with its parent path
      matches.push({
        range: nodeRange,
        parentRanges: [...parentRanges] // Copy parent ranges
      });
    }

    // Build parent ranges for children (include this node if it's a container)
    const newParentRanges = isFoldable
      ? [...parentRanges, nodeRange]
      : parentRanges;

    // Recursively process children
    if (node.children) {
      if (node.type === 'object') {
        for (const propertyNode of node.children) {
          if (propertyNode.type === 'property' && propertyNode.children && propertyNode.children.length >= 2) {
            const keyNode = propertyNode.children[0];
            const valueNode = propertyNode.children[1];

            if (keyNode && keyNode.type === 'string' && keyNode.value) {
              const keyText = keyNode.value as string;
              const newPath = [...currentPath, keyText];
              this.findMatchingRangesWithParents(valueNode, text, newPath, matches, document, newParentRanges);
            }
          }
        }
      } else if (node.type === 'array') {
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i];
          const newPath = [...currentPath, i.toString()];
          this.findMatchingRangesWithParents(child, text, newPath, matches, document, newParentRanges);
        }
      }
    }
  }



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

  public dispose() {
    this.deactivate();
    this.decorationType?.dispose();
  }
}
