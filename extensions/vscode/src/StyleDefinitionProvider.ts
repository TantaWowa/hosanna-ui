import * as vscode from 'vscode';
import { StyleSupport } from './styleSupport';
import { DefinitionProvider } from 'vscode';
import { jsonParseCache } from './lib/jsonParseCache';


export let sharedStyleDefinitionProvider!: StyleDefinitionProvider;

export class StyleDefinitionProvider implements DefinitionProvider {
  styleSupport: StyleSupport;

  constructor(styleSupport: StyleSupport) {
    this.styleSupport = styleSupport;
    sharedStyleDefinitionProvider = this;
  }

  public async provideDefinition(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.Definition | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance', workspaceFolder);
    const enableOptimizations = config.get<boolean>('enableLargeFileOptimizations', true);
    
    // Early exit for very large files
    if (enableOptimizations && (document.languageId === 'json' || document.languageId === 'jsonc')) {
      const maxLines = config.get<number>('maxLinesForCompletions', 50000);
      if (maxLines > 0 && document.lineCount > maxLines) {
        return undefined;
      }
    }

    // Check sync cache first (non-blocking)
    const cachedSync = jsonParseCache.getOrParse(document);
    let root: any;
    let text: string;
    
    if (cachedSync) {
      root = cachedSync.tree;
      text = cachedSync.text;
    } else {
      // For JSON files, use async cache (non-blocking)
      if (document.languageId === 'json' || document.languageId === 'jsonc') {
        // Return undefined immediately to avoid blocking - definition requests can wait
        // Background parse will update cache
        return undefined;
      }
      
      // For non-JSON files, fall back to sync parsing (should be fast)
      text = document.getText();
      const { parseTree } = require('jsonc-parser');
      root = parseTree(text);
      if (!root) {
        return undefined;
      }
    }

    const offset = document.offsetAt(position);
    const { findNodeAtOffset } = require('jsonc-parser');
    
    if (!root) {
      return undefined;
    }

    const node = findNodeAtOffset(root, offset);
    if (!node || node.type !== 'string') {
      return undefined;
    }

    const nodeValue = node.value as string;
    let path: string | undefined;

    const parent = node.parent;
    if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
      const keyNode = parent.children[0];
      if (keyNode.type === 'string' && keyNode.value === '$extendFile') {
        return this.styleSupport.getExtendFileLocation(document.uri, nodeValue);
      }
    }

    if (nodeValue.startsWith('~')) {
      path = nodeValue.substring(1);
    } else {
      if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
        const keyNode = parent.children[0];
        if (keyNode.type === 'string' && (keyNode.value === 'styleKey' || keyNode.value === 'fontKey' || /\w*[sS]tyleKey$/.test(keyNode.value) || /\w*[fF]ontKey$/.test(keyNode.value) || keyNode.value === '$extends')) {
          path = nodeValue;
        }
      }
    }

    if (path) {
      const location = this.styleSupport.getDefinitionLocation(document.uri, path);
      if (location) {
        return location;
      }
    }
    return undefined;
  }
}
