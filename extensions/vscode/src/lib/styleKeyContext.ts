import * as vscode from 'vscode';
import { findStringLiteralAtPosition } from './expressionStringExtractor';
import { jsonParseCache } from './jsonParseCache';

export type StyleKeyContext = {
  prefix: string; // path prefix without leading ~, e.g. "controls.Button."
  hasTilde: boolean;
  replaceRange: vscode.Range; // replace only the segment after the last dot
};

export function isStyleKeyContext(
  document: vscode.TextDocument,
  position: vscode.Position,
  options?: { forCompletion?: boolean; parsedTree?: any; text?: string }
): StyleKeyContext | undefined {
  const lineText = document.lineAt(position.line).text;

  if (document.languageId === 'json' || document.languageId === 'jsonc') {
    try {
      const { findNodeAtOffset } = require('jsonc-parser');
      // Use provided parsed tree/text if available, otherwise use cache or parse
      let text: string;
      let root: any;
      if (options?.parsedTree && options?.text) {
        // Reuse provided parsed data - no need to parse again!
        root = options.parsedTree;
        text = options.text;
      } else {
        // Try sync cache first (fast path if already parsed)
        const cachedSync = jsonParseCache.getOrParse(document);
        if (cachedSync) {
          root = cachedSync.tree;
          text = cachedSync.text;
        } else {
          // Cache miss - return undefined (caller should handle async parsing if needed)
          return undefined;
        }
      }
      if (!root) { return undefined; }
      const offset = document.offsetAt(position);
      const node = findNodeAtOffset(root, offset);
      if (!node || node.type !== 'string') { return undefined; }

      const parent = node.parent;
      let value: string = node.value ?? '';
      const hasTilde = typeof value === 'string' && value.startsWith('~');
      const rawPrefix = hasTilde ? value.slice(1) : value;

      // If value starts with ~, treat as style context anywhere in JSON strings
      if (hasTilde) {
        const valueStart = node.offset + 1 + 1; // after opening quote and ~
        const cursorOffset = offset;
        const rawBeforeCursor = text.slice(valueStart, cursorOffset);
        const lastDot = rawBeforeCursor.lastIndexOf('.');
        if (options?.forCompletion) {
          const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
          const segRange = new vscode.Range(document.positionAt(segStart), position);
          return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
        } else {
          const strRange = new vscode.Range(document.positionAt(node.offset + 1), document.positionAt(node.offset + node.length - 1));
          return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
        }
      }

      // Only treat as style context when in styleKey/fontKey/xxxStyleKey/$extends property
      if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
        const keyNode = parent.children[0];
        if (keyNode.type === 'string' && (keyNode.value === 'styleKey' || keyNode.value === 'fontKey' || /\w*[sS]tyleKey$/.test(keyNode.value) || /\w*[fF]ontKey$/.test(keyNode.value) || keyNode.value === '$extends')) {
          // compute replace range for current segment (allow before first dot)
          const valueStart = node.offset + 1 + (hasTilde ? 1 : 0); // after opening quote and optional ~
          const cursorOffset = offset;
          const rawBeforeCursor = text.slice(valueStart, cursorOffset);
          const lastDot = rawBeforeCursor.lastIndexOf('.');
          if (options?.forCompletion) {
            const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
            const segRange = new vscode.Range(document.positionAt(segStart), position);
            return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
          } else {
            // Hover context: allow anywhere within the string
            const strRange = new vscode.Range(document.positionAt(node.offset + 1), document.positionAt(node.offset + node.length - 1));
            return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
          }
        }
      }

      // Heuristic: if we are inside the configured style JSON file, allow dotted strings to get segment completions
      try {
        const folder = vscode.workspace.getWorkspaceFolder(document.uri);
        const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
        const configuredPath = (config.get('jsonFilePath') as string) || './assets/meta/app.config.json';
        const isAbsolute = configuredPath.startsWith('/') || configuredPath.startsWith('file://') || /^[a-zA-Z]:\\/.test(configuredPath);
        let resolved: vscode.Uri | undefined;
        if (isAbsolute) {
          resolved = configuredPath.startsWith('file://') ? vscode.Uri.parse(configuredPath) : vscode.Uri.file(configuredPath);
        } else if (folder) {
          resolved = vscode.Uri.joinPath(folder.uri, configuredPath);
        }
        if (resolved && resolved.fsPath === document.uri.fsPath) {
          if (typeof value === 'string' && (hasTilde || value.includes('.'))) {
            const valueStart = node.offset + 1 + (hasTilde ? 1 : 0);
            const cursorOffset = offset;
            const rawBeforeCursor = text.slice(valueStart, cursorOffset);
            const lastDot = rawBeforeCursor.lastIndexOf('.');
            if (options?.forCompletion) {
              const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
              const segRange = new vscode.Range(document.positionAt(segStart), position);
              return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
            } else {
              const strRange = new vscode.Range(document.positionAt(node.offset + 1), document.positionAt(node.offset + node.length - 1));
              return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
            }
          }
        }
      } catch { /* ignore */ }
    } catch {
      // ignore
    }
    return undefined;
  }

  if (document.languageId === 'typescript' || document.languageId === 'typescriptreact' || document.languageId === 'javascript' || document.languageId === 'javascriptreact') {
    // First, check if we're in a string literal that's part of a ternary/||/?? expression
    const exprLiteral = findStringLiteralAtPosition(document, position);
    if (exprLiteral) {
      // We're in an expression, use the extracted string literal info
      const hasTilde = exprLiteral.value.startsWith('~');
      const rawPrefix = hasTilde ? exprLiteral.value.slice(1) : exprLiteral.value;

      // For completions, we need to find the segment being typed
      if (options?.forCompletion) {
        const cursorOffset = document.offsetAt(position);
        const literalStartOffset = document.offsetAt(exprLiteral.range.start);
        const valueStart = literalStartOffset + 1 + (hasTilde ? 1 : 0); // after quote and optional ~
        const rawBeforeCursor = document.getText(new vscode.Range(document.positionAt(valueStart), position));
        const lastDot = rawBeforeCursor.lastIndexOf('.');
        const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
        const segRange = new vscode.Range(document.positionAt(segStart), position);
        return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
      } else {
        // Hover context: use the string literal range (without quotes)
        const strRange = new vscode.Range(
          document.positionAt(document.offsetAt(exprLiteral.range.start) + 1),
          document.positionAt(document.offsetAt(exprLiteral.range.end) - 1)
        );
        return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
      }
    }

    // Detect string literal contexts for style completions (fallback to original logic)
    const quoteRange = document.getWordRangeAtPosition(position, /["'`][^"'`]*/);
    if (!quoteRange) { return undefined; }
    const before = lineText.substring(0, quoteRange.start.character);
    const raw = document.getText(quoteRange);
    const isTemplateLiteral = raw.startsWith('`');
    const hasTilde = /^["'`]~/.test(raw);
    let value = raw.replace(/^["'`]~?/, ''); // remove opening quote/backtick and optional ~

    // Handle template literals: extract static prefix before ${...} if present
    if (isTemplateLiteral) {
      const firstInterpolation = value.indexOf('${');
      if (firstInterpolation >= 0) {
        value = value.substring(0, firstInterpolation);
      }
    }

    const rawPrefix = value;

    // Case 1: tilde-prefixed string → style context anywhere
    if (hasTilde) {
      const valueStart = document.offsetAt(quoteRange.start) + 1 + 1; // after quote and ~
      const rawBeforeCursor = document.getText(new vscode.Range(document.positionAt(valueStart), position));
      const lastDot = rawBeforeCursor.lastIndexOf('.');
      if (options?.forCompletion) {
        const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
        const segRange = new vscode.Range(document.positionAt(segStart), position);
        return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
      } else {
        const strRange = new vscode.Range(
          document.positionAt(document.offsetAt(quoteRange.start) + 1),
          document.positionAt(document.offsetAt(quoteRange.end))
        );
        return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
      }
    }

    // Case 2: looks like styleKey/fontKey argument or property value (including assignments)
    const looksLikeStyleOrFontKey = /\b\w*(?:[sS]tyleKey|[fF]ontKey)\s*(?:[:(=])\s*$/.test(before);
    if (!looksLikeStyleOrFontKey) { return undefined; }

    // compute replace range for current segment (within the quotes)
    const valueStart = document.offsetAt(quoteRange.start) + 1 + (hasTilde ? 1 : 0);
    const rawBeforeCursor = document.getText(new vscode.Range(document.positionAt(valueStart), position));
    const lastDot = rawBeforeCursor.lastIndexOf('.');
    if (options?.forCompletion) {
      const segStart = lastDot >= 0 ? valueStart + lastDot + 1 : valueStart;
      const segRange = new vscode.Range(document.positionAt(segStart), position);
      return { prefix: rawPrefix, hasTilde, replaceRange: segRange };
    } else {
      // Hover context: use the full quote range without quotes
      const strRange = new vscode.Range(
        document.positionAt(document.offsetAt(quoteRange.start) + 1),
        document.positionAt(document.offsetAt(quoteRange.end))
      );
      return { prefix: rawPrefix, hasTilde, replaceRange: strRange };
    }
  }

  return undefined;
}

export function computeNextSegments(allKeys: string[], prefix: string): string[] {
  const results = new Set<string>();

  // If prefix is empty, return top-level segments
  if (!prefix) {
    for (const key of allKeys) {
      const firstSegment = key.split('.')[0];
      if (firstSegment) {
        results.add(firstSegment);
      }
    }
    return Array.from(results).sort();
  }

  // Check if we have a complete prefix (ends with a dot or has complete segments)
  const searchPrefix = prefix.endsWith('.') ? prefix : prefix + '.';

  for (const key of allKeys) {
    if (key.startsWith(searchPrefix)) {
      const remaining = key.substring(searchPrefix.length);
      const nextSegment = remaining.split('.')[0];
      if (nextSegment) {
        results.add(nextSegment);
      }
    }
  }

  // If no exact matches found and prefix doesn't end with dot, try fuzzy matching
  if (results.size === 0 && !prefix.endsWith('.')) {
    const lastDotIndex = prefix.lastIndexOf('.');
    const basePrefix = lastDotIndex >= 0 ? prefix.substring(0, lastDotIndex + 1) : '';
    const partialSegment = lastDotIndex >= 0 ? prefix.substring(lastDotIndex + 1) : prefix;

    for (const key of allKeys) {
      if (basePrefix && key.startsWith(basePrefix)) {
        const rest = key.substring(basePrefix.length);
        const nextSegment = rest.split('.')[0];
        if (nextSegment && nextSegment.startsWith(partialSegment)) {
          results.add(nextSegment);
        }
      } else if (!basePrefix && key.startsWith(partialSegment)) {
        results.add(key.split('.')[0]);
      }
    }
  }

  return Array.from(results).sort();
}


