import * as vscode from 'vscode';
import { resolveAppConfigFromFile, resolveExtendFilePath } from './lib/appConfigResolver';

export class StyleSupport {
  private styleMaps: Map<vscode.WorkspaceFolder, Map<string, vscode.Location>> = new Map();
  private watchers: Map<vscode.WorkspaceFolder, vscode.FileSystemWatcher[]> = new Map();
  private styleJsonTexts: Map<vscode.WorkspaceFolder, string> = new Map();

  constructor() {
  }

  public async  loadStyleMaps() {
    const workspaceFolders = vscode.workspace.workspaceFolders || [];
    for (const folder of workspaceFolders) {
      await this.initializeStyleMap(folder);
    }
  }

  public async initializeStyleMap(folder: vscode.WorkspaceFolder) {
    const configUri = this.getConfiguredStyleConfigUri(folder);
    const styleMap = new Map<string, vscode.Location>();
    this.styleMaps.set(folder, styleMap);
    this.refreshWatchers(folder, configUri, [configUri.fsPath], styleMap);

    await this.loadStyleMap(folder, configUri, styleMap);

  }

  private getConfiguredStyleConfigUri(folder: vscode.WorkspaceFolder): vscode.Uri {
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui');
    const configuredPath = (config.get('jsonFilePath') as string) || './assets/meta/app.config.json';

    // If configuredPath looks absolute, use as-is. Otherwise, join relative to workspace folder
    const isAbsolute = configuredPath.startsWith('/') || configuredPath.startsWith('file://') || /^[a-zA-Z]:\\/.test(configuredPath);
    if (isAbsolute) {
      try {
        if (configuredPath.startsWith('file://')) {
          return vscode.Uri.parse(configuredPath);
        }
        return vscode.Uri.file(configuredPath);
      } catch {
        return vscode.Uri.joinPath(folder.uri, configuredPath);
      }
    }
    return vscode.Uri.joinPath(folder.uri, configuredPath);
  }

  private async loadStyleMap(folder: vscode.WorkspaceFolder, configUri: vscode.Uri, styleMap: Map<string, vscode.Location>) {
    try {
      const resolved = resolveAppConfigFromFile(configUri.fsPath);
      this.styleJsonTexts.set(folder, JSON.stringify(resolved.config, null, 2));
      styleMap.clear();
      const dependencyLocationMap = new Map<string, vscode.Location>();
      for (const dependencyFile of resolved.dependencyFiles) {
        const dependencyUri = vscode.Uri.file(dependencyFile);
        const fileContent = await vscode.workspace.fs.readFile(dependencyUri);
        const jsonString = Buffer.from(fileContent).toString('utf8');
        const { parseTree } = require('jsonc-parser');
        const root = parseTree(jsonString);
        if (root && root.type === 'object' && root.children) {
          this.buildStyleMapFromParseTree(root.children, [], dependencyUri, jsonString, dependencyLocationMap);
        }
      }
      this.buildStyleMapFromResolvedConfig(resolved.config, [], dependencyLocationMap, configUri, styleMap);
      this.refreshWatchers(folder, configUri, resolved.dependencyFiles, styleMap);
      // console.log(`Style Map Loaded for ${folder.name}:`, Array.from(styleMap.keys()));
    } catch (error) {
      // Silent ignore missing files; only log other errors
      // console.error is noisy in extension host; keep quiet unless it's a different error
      // console.error(`Error loading app.config.json for ${folder.name}:`, error);
    }
  }

  private buildStyleMapFromResolvedConfig(
    value: unknown,
    path: string[],
    dependencyLocationMap: Map<string, vscode.Location>,
    fallbackUri: vscode.Uri,
    styleMap: Map<string, vscode.Location>
  ) {
    if (!value || typeof value !== 'object') {
      return;
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        this.buildStyleMapFromResolvedConfig(value[i], [...path, String(i)], dependencyLocationMap, fallbackUri, styleMap);
      }
      return;
    }

    for (const key of Object.keys(value as Record<string, unknown>)) {
      const currentPath = [...path, key];
      const fullPath = currentPath.join('.');
      const location = dependencyLocationMap.get(fullPath) ?? new vscode.Location(fallbackUri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0)));
      styleMap.set(fullPath, location);

      if (fullPath.startsWith('translations.en.')) {
        const textPath = 'text' + fullPath.substring('translations.en'.length);
        if (!styleMap.has(textPath)) {
          styleMap.set(textPath, location);
        }
      }

      this.buildStyleMapFromResolvedConfig((value as Record<string, unknown>)[key], currentPath, dependencyLocationMap, fallbackUri, styleMap);
    }
  }

  private refreshWatchers(
    folder: vscode.WorkspaceFolder,
    configUri: vscode.Uri,
    filePaths: string[],
    styleMap: Map<string, vscode.Location>
  ) {
    const existing = this.watchers.get(folder);
    if (existing) {
      for (const watcher of existing) {
        watcher.dispose();
      }
    }

    const watchers = Array.from(new Set(filePaths)).map(filePath => {
      const watcher = vscode.workspace.createFileSystemWatcher(filePath);
      watcher.onDidChange(() => this.loadStyleMap(folder, configUri, styleMap));
      watcher.onDidCreate(() => this.loadStyleMap(folder, configUri, styleMap));
      watcher.onDidDelete(() => {
        styleMap.clear();
        this.styleJsonTexts.delete(folder);
      });
      return watcher;
    });
    this.watchers.set(folder, watchers);
  }

  private buildStyleMapFromParseTree(
    properties: any[],
    path: string[],
    configUri: vscode.Uri,
    jsonText: string,
    styleMap: Map<string, vscode.Location>
  ) {
    for (const prop of properties) {
      // jsonc-parser: property node -> children[0] = key, children[1] = value
      const keyNode = prop.children?.[0];
      const valueNode = prop.children?.[1];
      if (!keyNode) {
        continue;
      }

      const keyName: string = keyNode.value;
      const currentPath = [...path, keyName];
      const fullPath = currentPath.join('.');

      // Prefer value node range if available, otherwise key range
      const nodeForRange = valueNode ?? keyNode;
      const startPos = this.offsetToPosition(jsonText, nodeForRange.offset);
      const endPos = this.offsetToPosition(jsonText, nodeForRange.offset + nodeForRange.length);
      const location = new vscode.Location(configUri, new vscode.Range(startPos, endPos));
      styleMap.set(fullPath, location);

      // Special handling for translations.en -> text
      if (fullPath.startsWith('translations.en.')) {
        const textPath = 'text' + fullPath.substring('translations.en'.length);
        if (!styleMap.has(textPath)) {
          styleMap.set(textPath, location);
        }
      }

      // Recurse into objects
      if (valueNode && valueNode.type === 'object' && Array.isArray(valueNode.children)) {
        this.buildStyleMapFromParseTree(valueNode.children, currentPath, configUri, jsonText, styleMap);
      }
    }
  }

  private offsetToPosition(text: string, offset: number): vscode.Position {
    let line = 0;
    let lastLineBreak = -1;
    for (let i = 0; i < text.length && i < offset; i++) {
      const ch = text.charCodeAt(i);
      if (ch === 10 /* \n */) {
        line++;
        lastLineBreak = i;
      } else if (ch === 13 /* \r */) {
        // Handle CRLF by peeking next char
        if (i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
          i++;
        }
        line++;
        lastLineBreak = i;
      }
    }
    const character = Math.max(0, offset - (lastLineBreak + 1));
    return new vscode.Position(line, character);
  }

  cleanupStyleMap(folder: vscode.WorkspaceFolder) {
    const watcher = this.watchers.get(folder);
    if (watcher) {
      for (const item of watcher) {
        item.dispose();
      }
      this.watchers.delete(folder);
    }
    this.styleMaps.delete(folder);
    this.styleJsonTexts.delete(folder);
  }

  public getDefinitionLocation(documentUri: vscode.Uri, path: string): vscode.Location | undefined {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(documentUri);
    if (!workspaceFolder) {
      console.warn('No workspace folder found for', documentUri.fsPath);
      return undefined;
    }
    const styleMap = this.styleMaps.get(workspaceFolder);
    if (!styleMap) {
      console.warn(`No style map for workspace ${workspaceFolder.name}`);
      return undefined;
    }
    // If path starts with text., try the original translations.en. path first
    if (path.startsWith('text.')) {
      const transPath = 'translations.en' + path.substring('text'.length);
      const location = styleMap.get(transPath) || styleMap.get(path);
      return location;
    }
    const location = styleMap.get(path);
    return location;
  }

  public getStyleMapForWorkspace(folder: vscode.WorkspaceFolder): Map<string, vscode.Location> | undefined {
    return this.styleMaps.get(folder);
  }

  public getStyleJsonTextForWorkspace(folder: vscode.WorkspaceFolder): string | undefined {
    return this.styleJsonTexts.get(folder);
  }

  public getExtendFileLocation(documentUri: vscode.Uri, extendFile: string): vscode.Location | undefined {
    const resolvedPath = resolveExtendFilePath(extendFile, documentUri.fsPath);
    const uri = vscode.Uri.file(resolvedPath);
    return new vscode.Location(uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0)));
  }

  public reloadStyleMaps() {
    // Cancel existing watchers
    this.watchers.forEach((watchers, folder) => {
      for (const watcher of watchers) {
        watcher.dispose();
      }
      this.watchers.delete(folder);
    });

    // Clear existing style maps
    this.styleMaps.clear();
    this.styleJsonTexts.clear();

    // Reload style maps
    this.loadStyleMaps();
  }
}
