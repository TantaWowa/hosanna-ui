import * as vscode from 'vscode';
import { StyleSupport } from './styleSupport';
import { isStyleKeyContext, computeNextSegments } from './lib/styleKeyContext';
import { jsonParseCache } from './lib/jsonParseCache';

// Helper function to find the {{...}} pattern containing the cursor position
function findBracePatternInString(text: string, cursorOffset: number): { start: number; end: number; key: string } | null {
  // Find the last {{ before or at the cursor
  let braceStart = -1;
  for (let i = Math.min(cursorOffset, text.length - 1); i >= 1; i--) {
    if (text[i - 1] === '{' && text[i] === '{') {
      braceStart = i - 1;
      break;
    }
  }

  if (braceStart === -1) {
    return null;
  }

  // Find the matching }} after the cursor (or use end of string if not found)
  let braceEnd = -1;
  for (let i = Math.max(cursorOffset, braceStart + 2); i < text.length - 1; i++) {
    if (text[i] === '}' && text[i + 1] === '}') {
      braceEnd = i + 2;
      break;
    }
  }

  // If }} not found, use cursor position as end
  if (braceEnd === -1) {
    braceEnd = Math.min(cursorOffset, text.length);
  }

  // Extract the key part (between {{ and cursor/}})
  const keyStart = braceStart + 2;
  const keyEnd = Math.min(cursorOffset, braceEnd);
  const key = text.substring(keyStart, keyEnd);

  return { start: braceStart, end: braceEnd, key };
}

export class StyleCompletionProvider implements vscode.CompletionItemProvider {
  private styleSupport: StyleSupport;

  constructor(styleSupport: StyleSupport) {
    this.styleSupport = styleSupport;
  }

  public async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
    context: vscode.CompletionContext
  ): Promise<vscode.CompletionItem[] | vscode.CompletionList | null | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance', workspaceFolder);
    const enableOptimizations = config.get<boolean>('enableLargeFileOptimizations', true);
    
    // Early exit for very large files based on line count (cheaper check)
    if (enableOptimizations) {
      const maxLines = config.get<number>('maxLinesForCompletions', 50000);
      if (maxLines > 0 && document.lineCount > maxLines) {
        return null;
      }
    }
    
    const line = document.lineAt(position.line).text.substring(0, position.character);
    if (!workspaceFolder) {
      return null;
    }

    // Asset path completions: only when within a quoted string that starts with pkg:/assets/
    const anyQuoteRange = document.getWordRangeAtPosition(position, /["'`][^"'`]*/);
    if (anyQuoteRange) {
      const raw = document.getText(anyQuoteRange);
      const prefixText = raw.slice(1);
      // Gate strictly to pkg:/assets/ (or pkg://assets/) prefix. No completion otherwise.
      const isAssetsPrefix = /^pkg:(?:\/\/|\/)assets\//.test(prefixText);
      if (isAssetsPrefix) {
        return this.provideAssetCompletions(document, position, anyQuoteRange, prefixText);
      }
    }

    const styleMap = this.styleSupport.getStyleMapForWorkspace(workspaceFolder);
    if (!styleMap) {
      return null;
    }

    const allKeys = Array.from(styleMap.keys());
    // (assets handled earlier)
    const completions = allKeys.map(key => {
      const item = new vscode.CompletionItem(key, vscode.CompletionItemKind.Property);
      item.detail = 'Style reference';
      return item;
    });

    // JSON/JSONC-specific checks (handle special cases like $extends before segment logic)
    if (document.languageId === 'json' || document.languageId === 'jsonc') {
      // Check cancellation token early
      if (token.isCancellationRequested) {
        return null;
      }

      const { findNodeAtOffset } = require('jsonc-parser');
      
      // Use async cache - will await any in-progress parse or start one if needed
      const cached = await jsonParseCache.getOrParseAsync(document, token);
      
      if (token.isCancellationRequested || !cached) {
        return null;
      }
      
      const { tree: root, text } = cached;
      
      // Early exit for very large files to prevent timeouts
      if (enableOptimizations) {
        const maxFileSizeMB = config.get<number>('maxFileSizeForCompletions', 10);
        if (maxFileSizeMB > 0) {
          const MAX_FILE_SIZE = maxFileSizeMB * 1024 * 1024;
          if (text.length > MAX_FILE_SIZE) {
            return null;
          }
        }
      }

      const offset = document.offsetAt(position);
      if (token.isCancellationRequested) {
        return null;
      }
      
      if (!root) {
        return null;
      }

      const node = findNodeAtOffset(root, offset);
      if (!node || node.type !== 'string') {
        return null;
      }

      const parent = node.parent;
      // $extends: for empty value, return full-path completions; otherwise provide segment-based suggestions
      if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
        const keyNode = parent.children[0];
        if (keyNode.type === 'string' && keyNode.value === '$extends') {
          const nodeValue = (node.value ?? '') as string;
          if (!nodeValue) {
            return completions;
          }
          // Pass parsed tree/text to avoid re-parsing!
          const ctxForExtends = isStyleKeyContext(document, position, { forCompletion: true, parsedTree: root, text });
          if (ctxForExtends) {
            if (token.isCancellationRequested) {
              return null;
            }
            const next = computeNextSegments(allKeys, ctxForExtends.prefix);
            return next.map(seg => {
              const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
              item.detail = 'Style segment';
              item.insertText = new vscode.SnippetString(seg);
              item.range = ctxForExtends.replaceRange;
              return item;
            });
          }
          return completions;
        }
      }

      // After handling $extends, fall through to segment-based suggestions if in style context
      // Pass parsed tree/text to avoid re-parsing!
      const ctxEarlyJson = isStyleKeyContext(document, position, { forCompletion: true, parsedTree: root, text });
      if (ctxEarlyJson) {
        if (token.isCancellationRequested) {
          return null;
        }
        const next = computeNextSegments(allKeys, ctxEarlyJson.prefix);
        return next.map(seg => {
          const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
          item.detail = 'Style segment';
          item.insertText = new vscode.SnippetString(seg);
          item.range = ctxEarlyJson.replaceRange;
          return item;
        });
      }

      return null;
    }

    // Segment-based suggestions for TS/JS when in style key context
    const ctxEarly = isStyleKeyContext(document, position, { forCompletion: true });
    if (ctxEarly) {
      const next = computeNextSegments(allKeys, ctxEarly.prefix);
      return next.map(seg => {
        const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
        item.detail = 'Style segment';
        item.insertText = new vscode.SnippetString(seg);
        item.range = ctxEarly.replaceRange;
        return item;
      });
    }

    // TS/TSX/JS/JSX-specific checks
    if (document.languageId === 'typescript' || document.languageId === 'typescriptreact' || document.languageId === 'javascript' || document.languageId === 'javascriptreact') {
      // translate(...) segment completions inside string literal or template literal
      const quoteRange = document.getWordRangeAtPosition(position, /["'`][^"'`]*/);
      if (quoteRange) {
        const before = document.lineAt(position.line).text.substring(0, quoteRange.start.character);
        const raw = document.getText(quoteRange);
        const isTemplateLiteral = raw.startsWith('`');
        const typed = raw.slice(1); // remove opening quote/backtick

        // Pattern: this.translate('{{locale.X}}') or this.translate('{{X}}') or template literals
        if (/(?:this\.|\.\s*)?translate\s*\(\s*$/.test(before)) {
          const quoteStartOffset = document.offsetAt(quoteRange.start) + 1;
          const cursorOffsetInString = document.offsetAt(position) - quoteStartOffset;

          // Handle template literals: this.translate(`{{locale.X.${var}}}`)
          if (isTemplateLiteral && typed.includes('{{')) {
            // Find the {{ pattern before the cursor
            const templateContent = typed;
            const firstInterpolation = templateContent.indexOf('${');
            let staticPart = templateContent;
            if (firstInterpolation >= 0 && firstInterpolation < cursorOffsetInString) {
              staticPart = templateContent.substring(0, firstInterpolation);
            } else {
              staticPart = templateContent.substring(0, cursorOffsetInString);
            }

            const bracePattern = findBracePatternInString(staticPart, staticPart.length);
            if (bracePattern) {
              let keyWithoutBraces = bracePattern.key;
              let baseOffset = quoteStartOffset + bracePattern.start + 2;

              if (keyWithoutBraces.startsWith('locale.')) {
                keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
                baseOffset += 'locale.'.length;
              }

              const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
              const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
              const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
              const fullPrefix = `translations.en.${keyWithoutBraces}`;
              const nextSegs = computeNextSegments(allKeys, fullPrefix);
              return nextSegs.map(seg => {
                const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
                item.detail = 'Translation segment';
                item.insertText = new vscode.SnippetString(seg);
                item.range = segRange;
                return item;
              });
            }
          }

          // Check if we're inside a {{...}} pattern anywhere in the string
          const bracePattern = findBracePatternInString(typed, cursorOffsetInString);
          if (bracePattern) {
            let keyWithoutBraces = bracePattern.key;
            let baseOffset = quoteStartOffset + bracePattern.start + 2; // After {{

            // Handle {{locale.X}} vs {{X}}
            if (keyWithoutBraces.startsWith('locale.')) {
              keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
              baseOffset += 'locale.'.length;
            }

            const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
            const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
            const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
            const fullPrefix = `translations.en.${keyWithoutBraces}`;
            const nextSegs = computeNextSegments(allKeys, fullPrefix);
            return nextSegs.map(seg => {
              const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
              item.detail = 'Translation segment';
              item.insertText = new vscode.SnippetString(seg);
              item.range = segRange;
              return item;
            });
          }

          // Fallback to old behavior for non-brace patterns
          const argStartOffset = document.offsetAt(quoteRange.start) + 1;
          const lastDotIdx = typed.lastIndexOf('.');
          const segStartOffset = argStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
          const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
          const fullPrefix = `translations.en.${typed}`;
          const nextSegs = computeNextSegments(allKeys, fullPrefix);
          return nextSegs.map(seg => {
            const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
            item.detail = 'Translation segment';
            item.insertText = new vscode.SnippetString(seg);
            item.range = segRange;
            return item;
          });
        }

        if (/(?:\.\s*)?getTranslation\s*\(\s*$/.test(before)) {
          const argStartOffset = document.offsetAt(quoteRange.start) + 1;
          const lastDotIdx = typed.lastIndexOf('.');
          const segStartOffset = argStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
          const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
          const fullPrefix = `translations.en.${typed}`;
          const nextSegs = computeNextSegments(allKeys, fullPrefix);
          return nextSegs.map(seg => {
            const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
            item.detail = 'Translation segment';
            item.insertText = new vscode.SnippetString(seg);
            item.range = segRange;
            return item;
          });
        }

        // Pattern: appConfig.get('X') or this.appConfig.get<string>('X') or template literals - CHECK THIS FIRST before translate
        if (/\bappConfig\.get\s*(?:<[^>]*>\s*)?\(\s*/.test(before)) {
          const quoteStartOffset = document.offsetAt(quoteRange.start) + 1;
          const cursorOffsetInString = document.offsetAt(position) - quoteStartOffset;

          // Handle template literals: extract static prefix before ${...} if present
          if (isTemplateLiteral && typed.includes('{{')) {
            const templateContent = typed;
            const firstInterpolation = templateContent.indexOf('${');
            let staticPart = templateContent;
            if (firstInterpolation >= 0 && firstInterpolation < cursorOffsetInString) {
              staticPart = templateContent.substring(0, firstInterpolation);
            } else {
              staticPart = templateContent.substring(0, cursorOffsetInString);
            }

            const bracePattern = findBracePatternInString(staticPart, staticPart.length);
            if (bracePattern) {
              let keyWithoutBraces = bracePattern.key;
              let baseOffset = quoteStartOffset + bracePattern.start + 2;

              if (keyWithoutBraces.startsWith('locale.')) {
                keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
                baseOffset += 'locale.'.length;
              }

              const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
              const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
              const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
              const nextSegs = computeNextSegments(allKeys, keyWithoutBraces);
              return nextSegs.map(seg => {
                const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
                item.detail = 'Config segment';
                item.insertText = new vscode.SnippetString(seg);
                item.range = segRange;
                return item;
              });
            }
          }

          // Check if we're inside a {{...}} pattern anywhere in the string (regular strings)
          const bracePattern = findBracePatternInString(typed, cursorOffsetInString);
          if (bracePattern) {
            let keyWithoutBraces = bracePattern.key;
            let baseOffset = quoteStartOffset + bracePattern.start + 2; // After {{

            // Handle {{locale.X}} vs {{X}} (though appConfig.get shouldn't use locale)
            if (keyWithoutBraces.startsWith('locale.')) {
              keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
              baseOffset += 'locale.'.length;
            }

            const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
            const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
            const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
            const nextSegs = computeNextSegments(allKeys, keyWithoutBraces);
            return nextSegs.map(seg => {
              const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
              item.detail = 'Config segment';
              item.insertText = new vscode.SnippetString(seg);
              item.range = segRange;
              return item;
            });
          }

          // Regular appConfig.get pattern (no {{}})
          let typedClean = typed;
          if (isTemplateLiteral) {
            const firstInterpolation = typed.indexOf('${');
            if (firstInterpolation >= 0) {
              typedClean = typed.substring(0, firstInterpolation);
            }
          }

          // Remove any closing quote that might be included
          typedClean = typedClean.replace(/['"`]$/, '');

          // Check for locale.* special pattern
          if (typedClean.startsWith('locale.')) {
            // locale.* is a special keyword that translates to translations.{currentLocale}.*
            // For now, we use 'en' as the current locale (matching translate() behavior)
            const translationPath = `translations.en.${typedClean.substring('locale.'.length)}`;
            const lastDotIdx = typedClean.lastIndexOf('.');
            const segStartOffset = quoteStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
            const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
            const nextSegs = computeNextSegments(allKeys, translationPath);
            return nextSegs.map(seg => {
              const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
              item.detail = 'Translation segment';
              item.insertText = new vscode.SnippetString(seg);
              item.range = segRange;
              return item;
            });
          }

          // Keep trailing dot - computeNextSegments handles prefixes with or without dots
          // The dot is important for finding next segments after 'theme.'
          const lastDotIdx = typedClean.lastIndexOf('.');
          const segStartOffset = quoteStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
          const segRange = new vscode.Range(document.positionAt(segStartOffset), position);

          // Try multiple prefixes for config keys (root, config.*, app.*)
          // computeNextSegments will add trailing dot if needed (line 181 in styleKeyContext.ts)
          let nextSegs = computeNextSegments(allKeys, typedClean);
          if (nextSegs.length === 0) {
            nextSegs = computeNextSegments(allKeys, `config.${typedClean}`);
          }
          if (nextSegs.length === 0) {
            nextSegs = computeNextSegments(allKeys, `app.${typedClean}`);
          }

          return nextSegs.map(seg => {
            const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
            item.detail = 'Config segment';
            item.insertText = new vscode.SnippetString(seg);
            item.range = segRange;
            return item;
          });
        }

        // Pattern: appConfig.translate('{{locale.X}}') or appConfig.translate('{{X}}') or this.appConfig.translate(...) or template literals
        if (/\bappConfig\.translate\s*\(\s*/.test(before)) {
          const quoteStartOffset = document.offsetAt(quoteRange.start) + 1;
          const cursorOffsetInString = document.offsetAt(position) - quoteStartOffset;

          // Handle template literals: appConfig.translate(`{{locale.X.${var}}}`)
          if (isTemplateLiteral && typed.includes('{{')) {
            // Find the {{ pattern before the cursor
            const templateContent = typed;
            const firstInterpolation = templateContent.indexOf('${');
            let staticPart = templateContent;
            if (firstInterpolation >= 0 && firstInterpolation < cursorOffsetInString) {
              staticPart = templateContent.substring(0, firstInterpolation);
            } else {
              staticPart = templateContent.substring(0, cursorOffsetInString);
            }

            const bracePattern = findBracePatternInString(staticPart, staticPart.length);
            if (bracePattern) {
              let keyWithoutBraces = bracePattern.key;
              let baseOffset = quoteStartOffset + bracePattern.start + 2;

              if (keyWithoutBraces.startsWith('locale.')) {
                keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
                baseOffset += 'locale.'.length;
              }

              const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
              const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
              const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
              const fullPrefix = `translations.en.${keyWithoutBraces}`;
              const nextSegs = computeNextSegments(allKeys, fullPrefix);
              return nextSegs.map(seg => {
                const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
                item.detail = 'Translation segment';
                item.insertText = new vscode.SnippetString(seg);
                item.range = segRange;
                return item;
              });
            }
          }

          // Check if we're inside {{...}} pattern anywhere in the string (regular strings)
          const bracePattern = findBracePatternInString(typed, cursorOffsetInString);

          if (bracePattern) {
            let keyWithoutBraces = bracePattern.key;
            let baseOffset = quoteStartOffset + bracePattern.start + 2; // After {{

            // Handle {{locale.X}} vs {{X}}
            if (keyWithoutBraces.startsWith('locale.')) {
              keyWithoutBraces = keyWithoutBraces.substring('locale.'.length);
              baseOffset += 'locale.'.length;
            }

            const lastDotIdx = keyWithoutBraces.lastIndexOf('.');
            const segStartOffset = baseOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
            const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
            const fullPrefix = `translations.en.${keyWithoutBraces}`;
            const nextSegs = computeNextSegments(allKeys, fullPrefix);
            return nextSegs.map(seg => {
              const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
              item.detail = 'Translation segment';
              item.insertText = new vscode.SnippetString(seg);
              item.range = segRange;
              return item;
            });
          }
          // Fallback to old behavior for non-brace patterns
          const argStartOffset = document.offsetAt(quoteRange.start) + 1;
          const lastDotIdx = typed.lastIndexOf('.');
          const segStartOffset = argStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
          const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
          const fullPrefix = `translations.en.${typed}`;
          const nextSegs = computeNextSegments(allKeys, fullPrefix);
          return nextSegs.map(seg => {
            const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
            item.detail = 'Translation segment';
            item.insertText = new vscode.SnippetString(seg);
            item.range = segRange;
            return item;
          });
        }


        // getStyle<'generic'?>('path') segment completions
        if (/(?:\.\s*)?getStyle\s*(?:<[^>]*>)?\s*\(\s*$/.test(before)) {
          let typedClean = typed;
          // Handle template literals: extract static prefix before ${...} if present
          if (isTemplateLiteral) {
            const firstInterpolation = typed.indexOf('${');
            if (firstInterpolation >= 0) {
              typedClean = typed.substring(0, firstInterpolation);
            }
          } else {
            typedClean = typed.replace(/^['"]/, '');
          }
          const argStartOffset = document.offsetAt(quoteRange.start) + 1;
          const lastDotIdx = typedClean.lastIndexOf('.');
          const segStartOffset = argStartOffset + (lastDotIdx >= 0 ? lastDotIdx + 1 : 0);
          const segRange = new vscode.Range(document.positionAt(segStartOffset), position);
          const nextSegs = computeNextSegments(allKeys, typedClean);
          return nextSegs.map(seg => {
            const item = new vscode.CompletionItem(seg, vscode.CompletionItemKind.Property);
            item.detail = 'Style segment';
            item.insertText = new vscode.SnippetString(seg);
            item.range = segRange;
            return item;
          });
        }
      }

      // If we have a quoteRange but none of the specific patterns matched,
      // return null to allow other completion logic to handle it
      return null;
    }

    return null;
  }

  private async provideAssetCompletions(document: vscode.TextDocument, position: vscode.Position, range: vscode.Range, typed: string) {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder) { return null; }
    // Normalize prefix to workspace path under assets
    const normalized = typed.replace(/^pkg:\/\//, 'pkg:/').replace(/^pkg:\//, 'pkg:/');
    const afterPkg = normalized.startsWith('pkg:/') ? normalized.substring('pkg:/'.length) : normalized;
    let relPath: string;
    if (afterPkg.length === 0 || /^assets?\/?$/.test(afterPkg)) {
      relPath = 'assets/';
    } else {
      relPath = afterPkg.startsWith('assets') ? afterPkg : `assets/${afterPkg}`;
    }
    const lastSlash = relPath.lastIndexOf('/');
    const dirPart = lastSlash >= 0 ? relPath.substring(0, lastSlash) : 'assets';
    const baseDir = vscode.Uri.joinPath(folder.uri, dirPart);

    try {
      const entries = await vscode.workspace.fs.readDirectory(baseDir);
      // Compute replacement range to only replace the segment after the last slash
      const typedLastSlash = typed.lastIndexOf('/');
      const segStartOffset = document.offsetAt(range.start) + 1 + (typedLastSlash >= 0 ? typedLastSlash + 1 : 0);
      const segRange = new vscode.Range(document.positionAt(segStartOffset), position);

      const suggestions = entries.map(([name, type]) => {
        const isDir = type === (vscode as any).FileType?.Directory || type === 2;
        const label = name + (isDir ? '/' : '');
        const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Property);
        item.detail = isDir ? 'Folder' : 'File';
        // Insert without trailing slash for folders; force user to type '/' to retrigger
        item.insertText = new vscode.SnippetString(isDir ? name : label);
        item.range = segRange;
        return item;
      });
      return suggestions;
    } catch {
      return null;
    }
  }
}
