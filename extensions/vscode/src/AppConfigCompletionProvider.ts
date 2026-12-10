import * as vscode from 'vscode';
import { Node } from 'jsonc-parser';
import * as path from 'path';
import { jsonParseCache } from './lib/jsonParseCache';
import {
  getAppConfigContext,
  getSubTypeFromBaseView,
  getSubTypeFromCellBaseView,
  AppConfigContext,
} from './lib/appConfigContext';
import {
  CollectionViewRowSettingsFields,
  CollectionViewFocusSettingsFields,
  CollectionViewHeaderSettingsFields,
  getFieldsForSubType,
  SceneGraphGroupFields,
  FieldDefinition,
} from './lib/appConfigSchema';
import { isAppConfigFilePath } from './lib/appConfigResolver';

export class AppConfigCompletionProvider implements vscode.CompletionItemProvider {
  public async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
    context: vscode.CompletionContext
  ): Promise<vscode.CompletionItem[] | vscode.CompletionList | null | undefined> {
    // Check if this is app.config.json
    if (!this.isAppConfigFile(document)) {
      return null;
    }

    // Only provide completions for JSON/JSONC
    if (document.languageId !== 'json' && document.languageId !== 'jsonc') {
      return null;
    }

    // Check cancellation token early
    if (token.isCancellationRequested) {
      return null;
    }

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

    try {
      const { findNodeAtOffset } = require('jsonc-parser');
      // Use async cache with debouncing and cancellation support
      const cached = await jsonParseCache.getOrParseAsync(document, token);
      
      if (token.isCancellationRequested || !cached) {
        return null;
      }
      
      const { tree: root, text } = cached;
      
      // Double-check file size after loading (in case of very long lines)
      if (enableOptimizations) {
        const maxFileSizeMB = config.get<number>('maxFileSizeForCompletions', 10);
        if (maxFileSizeMB > 0) {
          const MAX_FILE_SIZE = maxFileSizeMB * 1024 * 1024;
          if (text.length > MAX_FILE_SIZE) {
            return null;
          }
        }
      }
      
      if (token.isCancellationRequested) {
        return null;
      }
      
      const offset = document.offsetAt(position);

      if (!root) {
        return null;
      }

      const node = findNodeAtOffset(root, offset);
      if (!node) {
        return null;
      }

      if (token.isCancellationRequested) {
        return null;
      }
      
      const appContext = getAppConfigContext(node, root);
      if (!appContext) {
        return null;
      }

      // Determine if we're completing a property key or value
      const isPropertyKey = this.isCompletingPropertyKey(node, position, document);
      const isPropertyValue = this.isCompletingPropertyValue(node, position, document);

      if (token.isCancellationRequested) {
        return null;
      }

      if (isPropertyKey && appContext) {
        return this.providePropertyKeyCompletions(appContext, node, root, document, position);
      } else if (isPropertyValue && appContext) {
        return this.providePropertyValueCompletions(appContext, node, root, document, position);
      }

      return null;
    } catch (error) {
      // Silently fail if JSON parsing fails
      return null;
    }
  }

  private isAppConfigFile(document: vscode.TextDocument): boolean {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder) {
      return false;
    }

    if (isAppConfigFilePath(document.uri.fsPath)) {
      return true;
    }

    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
    const configuredPath = (config.get('jsonFilePath') as string) || './assets/meta/app.config.json';

    // Check filename first - if it's app.config.json, verify it matches configured path
    const fileName = path.basename(document.uri.fsPath);
    if (fileName === 'app.config.json') {
      const configuredFileName = path.basename(configuredPath);
      if (configuredFileName === 'app.config.json') {
        // Both files are app.config.json, now check if paths match
        const isAbsolute = configuredPath.startsWith('/') || configuredPath.startsWith('file://') || /^[a-zA-Z]:\\/.test(configuredPath);

        if (isAbsolute) {
          // For absolute paths, normalize both paths the same way and compare
          // Remove file:// prefix if present
          let normalizedConfiguredPath = configuredPath;
          if (configuredPath.startsWith('file://')) {
            normalizedConfiguredPath = configuredPath.replace('file://', '');
          }
          
          // Get document path (already normalized by Uri)
          const documentFsPath = document.uri.fsPath;
          
          // Normalize function matching Uri.file() normalization
          // Uri.file() does: replace(/\/+/g, '/').replace(/\/$/, '')
          const normalizePath = (p: string) => p.replace(/\/+/g, '/').replace(/\/$/, '');
          
          // Strategy 1: Direct string comparison (try raw paths first)
          if (normalizedConfiguredPath === documentFsPath) {
            return true;
          }
          
          // Strategy 2: Normalize both paths the same way and compare directly
          const configuredNorm = normalizePath(normalizedConfiguredPath);
          const documentNorm = normalizePath(documentFsPath);
          if (configuredNorm === documentNorm) {
            return true;
          }
          
          // Strategy 3: Create Uri objects and compare fsPath (both normalized by Uri)
          let configuredUri: vscode.Uri;
          try {
            if (configuredPath.startsWith('file://')) {
              configuredUri = vscode.Uri.parse(configuredPath);
            } else {
              configuredUri = vscode.Uri.file(configuredPath);
            }
          } catch {
            return false;
          }
          
          const configuredFsPath = configuredUri.fsPath;
          if (configuredFsPath === documentFsPath) {
            return true;
          }
          
          // Strategy 4: Resolve both paths and compare (this is what the test uses)
          // path.resolve() normalizes paths and resolves to absolute paths
          // The test sets jsonFilePath to path.resolve(...) and creates document with Uri.file(path.resolve(...))
          // So both should resolve to the same absolute path
          const configuredResolved = path.resolve(normalizedConfiguredPath);
          const documentResolved = path.resolve(documentFsPath);
          
          // Direct comparison of resolved paths
          if (configuredResolved === documentResolved) {
            return true;
          }
          
          // Also normalize resolved paths and compare (handles any trailing slash differences)
          const configuredResolvedNorm = normalizePath(configuredResolved);
          const documentResolvedNorm = normalizePath(documentResolved);
          if (configuredResolvedNorm === documentResolvedNorm) {
            return true;
          }
          
          // Also try resolving the Uri-normalized configured path and compare
          const configuredFsPathResolved = path.resolve(configuredFsPath);
          if (configuredFsPathResolved === documentResolved) {
            return true;
          }
          // Normalize and compare
          const configuredFsPathResolvedNorm = normalizePath(configuredFsPathResolved);
          if (configuredFsPathResolvedNorm === documentResolvedNorm) {
            return true;
          }
          
          return false;
        } else {
          // For relative paths, resolve relative to workspace folder and compare
          const resolved = vscode.Uri.joinPath(folder.uri, configuredPath);
          try {
            const resolvedNormalized = path.resolve(resolved.fsPath).replace(/\/$/, '').replace(/\/+/g, '/');
            const documentNormalized = path.resolve(document.uri.fsPath).replace(/\/$/, '').replace(/\/+/g, '/');
            return resolvedNormalized === documentNormalized;
          } catch {
            const resolvedNormalized = resolved.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            const documentNormalized = document.uri.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            return resolvedNormalized === documentNormalized;
          }
        }
      }
      // Filename matches but configured filename doesn't, fall through to original logic
    }

    // Original logic for non-app.config.json files or when filename doesn't match
    const isAbsolute = configuredPath.startsWith('/') || configuredPath.startsWith('file://') || /^[a-zA-Z]:\\/.test(configuredPath);

    let resolved: vscode.Uri | undefined;
    if (isAbsolute) {
      resolved = configuredPath.startsWith('file://') ? vscode.Uri.parse(configuredPath) : vscode.Uri.file(configuredPath);
    } else if (folder) {
      resolved = vscode.Uri.joinPath(folder.uri, configuredPath);
    }

    if (!resolved) {
      return false;
    }

    // Normalize paths for comparison using path.resolve to handle different formats
    try {
      const resolvedPath = path.resolve(resolved.fsPath);
      const documentPath = path.resolve(document.uri.fsPath);
      return resolvedPath === documentPath;
    } catch {
      // Fallback to simple string comparison if path resolution fails
      const resolvedPath = resolved.fsPath.replace(/\/$/, '');
      const documentPath = document.uri.fsPath.replace(/\/$/, '');
      return resolvedPath === documentPath;
    }
  }

  private isCompletingPropertyKey(node: Node, position: vscode.Position, document: vscode.TextDocument): boolean {
    // Check if we're at the start of a property key or inside an object
    if (node.type === 'string') {
      const parent = node.parent;
      if (parent && parent.type === 'property' && parent.children && parent.children[0] === node) {
        return true;
      }
    }

    // Check if we're in an empty object or after a comma
    const lineText = document.lineAt(position.line).text;
    const beforeCursor = lineText.substring(0, position.character);
    const afterCursor = lineText.substring(position.character);

    // If we're in an object context and see " or { or , before cursor, likely completing a key
    if (node.type === 'object' || (node.parent && node.parent.type === 'object')) {
      if (beforeCursor.match(/[{,]\s*$/) || beforeCursor.match(/[{,]\s*"$/)) {
        return true;
      }
    }

    return false;
  }

  private isCompletingPropertyValue(node: Node, position: vscode.Position, document: vscode.TextDocument): boolean {
    // Check if we're in a property value
    if (node.type === 'string') {
      const parent = node.parent;
      if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
        return true;
      }
    }

    // Check if we're after a colon in a property (including empty strings)
    const lineText = document.lineAt(position.line).text;
    const beforeCursor = lineText.substring(0, position.character);
    const afterCursor = lineText.substring(position.character);

    // Match: "key": or "key": " or "key": "" (empty string)
    if (beforeCursor.match(/:\s*$/) || beforeCursor.match(/:\s*"$/) || beforeCursor.match(/:\s*""$/)) {
      return true;
    }

    // Check if we're inside an empty string value
    if (node.type === 'string' && node.value === '') {
      const parent = node.parent;
      if (parent && parent.type === 'property' && parent.children && parent.children[1] === node) {
        return true;
      }
    }

    return false;
  }

  private providePropertyKeyCompletions(
    context: NonNullable<AppConfigContext>,
    node: Node,
    root: Node,
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.CompletionItem[] {
    let fields: FieldDefinition[] = [];

    switch (context.type) {
      case 'rows':
        fields = CollectionViewRowSettingsFields;
        break;
      case 'row.focusSettings':
        fields = CollectionViewFocusSettingsFields;
        break;
      case 'row.headerSettings':
        fields = CollectionViewHeaderSettingsFields;
        break;
      case 'cells':
        // Cells have similar structure to rows, but may have views
        fields = CollectionViewRowSettingsFields;
        break;
      case 'views.base': {
        // For views.base, we need to check if subType is already set
        const baseIndex = context.index ?? 0;
        let subType: string | null = null;

        // Try to get subType from the current base item
        subType = this.getSubTypeFromNode(node, root, baseIndex);

        if (subType) {
          fields = getFieldsForSubType(subType);
        } else {
          // No subType set yet, provide common fields plus subType enum
          fields = [
            {
              name: 'subType',
              type: 'string',
              enumValues: ['Poster', 'Rectangle', 'Group', 'Label', 'MaskGroup'],
              required: true,
              description: 'SceneGraph node type',
            },
            ...SceneGraphGroupFields.filter((f) => f.name !== 'subType'),
          ];
        }
        break;
      }
      case 'cell.views.base': {
        // For cell.views.base, we need to check if subType is already set
        const baseIndex = context.index ?? 0;
        let subType: string | null = null;

        // Try to get subType from the current base item
        subType = this.getSubTypeFromNode(node, root, baseIndex);

        if (subType) {
          fields = getFieldsForSubType(subType);
        } else {
          // No subType set yet, provide common fields plus subType enum
          fields = [
            {
              name: 'subType',
              type: 'string',
              enumValues: ['Poster', 'Rectangle', 'Group', 'Label', 'MaskGroup'],
              required: true,
              description: 'SceneGraph node type',
            },
            ...SceneGraphGroupFields.filter((f) => f.name !== 'subType'),
          ];
        }
        break;
      }
      case 'stateOverride': {
        // For state overrides, use getSubTypeFromBaseView Strategy 2
        // which finds subType by traversing up to find the viewId and looking it up in base
        const baseIndex = 0; // Not used for Strategy 2, but required parameter
        let subType: string | null = null;

        // Try to get subType using Strategy 2 (finds viewId and looks up in base)
        subType = this.getSubTypeFromNode(node, root, baseIndex);

        if (subType) {
          fields = getFieldsForSubType(subType);
        } else {
          // Fallback to common fields
          fields = SceneGraphGroupFields;
        }
        break;
      }
      case 'cell.stateOverride': {
        // For state overrides, use getSubTypeFromBaseView Strategy 2
        // which finds subType by traversing up to find the viewId and looking it up in base
        const baseIndex = 0; // Not used for Strategy 2, but required parameter
        let subType: string | null = null;

        // Try to get subType using Strategy 2 (finds viewId and looks up in base)
        subType = this.getSubTypeFromNode(node, root, baseIndex);

        if (subType) {
          fields = getFieldsForSubType(subType);
        } else {
          // Fallback to common fields
          fields = SceneGraphGroupFields;
        }
        break;
      }
      default:
        return [];
    }

    // Filter out already existing properties
    const existingProperties = this.getExistingProperties(node);
    const availableFields = fields.filter((field) => !existingProperties.has(field.name));

    return availableFields.map((field) => {
      const item = new vscode.CompletionItem(field.name, vscode.CompletionItemKind.Property);
      item.detail = field.type;
      item.documentation = new vscode.MarkdownString(field.description);
      if (field.required) {
        item.documentation.appendMarkdown('\n\n**Required**');
      }
      return item;
    });
  }

  private providePropertyValueCompletions(
    context: NonNullable<AppConfigContext>,
    node: Node,
    root: Node,
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.CompletionItem[] | null {
    // Find the property key to determine what value to suggest
    let propertyNode: Node | undefined;
    let keyNode: Node | undefined;
    let propertyKey: string | undefined;

    // Case 1: We're in a string value node
    if (node.type === 'string' && node.parent && node.parent.type === 'property') {
      propertyNode = node.parent;
      keyNode = propertyNode.children?.[0];
      if (keyNode && keyNode.type === 'string') {
        propertyKey = keyNode.value as string;
      }
    }
    // Case 2: We're after a colon, node might be the property itself or a parent
    else {
      // Try to find the property node by traversing up
      let current: Node | undefined = node;
      while (current) {
        if (current.type === 'property' && current.children) {
          propertyNode = current;
          keyNode = current.children[0];
          if (keyNode && keyNode.type === 'string') {
            propertyKey = keyNode.value as string;
            break;
          }
        }
        current = current.parent;
      }
    }

    if (!propertyKey || !propertyNode) {
      return null;
    }
    let fields: FieldDefinition[] = [];

    switch (context.type) {
      case 'rows':
        fields = CollectionViewRowSettingsFields;
        break;
      case 'row.focusSettings':
        fields = CollectionViewFocusSettingsFields;
        break;
      case 'row.headerSettings':
        fields = CollectionViewHeaderSettingsFields;
        break;
      case 'cells':
        fields = CollectionViewRowSettingsFields;
        break;
      case 'views.base':
      case 'cell.views.base': {
        const baseIndex = (context.type === 'views.base' || context.type === 'cell.views.base') ? (context.index ?? 0) : 0;
        let subType: string | null = null;

        if (context.type === 'views.base') {
          subType = this.getSubTypeFromNode(node, root, baseIndex);
        } else if (context.type === 'cell.views.base') {
          // For cell.views.base, we need to get subType differently
          subType = this.getSubTypeFromNode(node, root, baseIndex);
        }

        if (subType) {
          fields = getFieldsForSubType(subType);
        } else {
          fields = SceneGraphGroupFields;
        }
        break;
      }
      case 'stateOverride':
      case 'cell.stateOverride': {
        const viewId = (context.type === 'stateOverride' || context.type === 'cell.stateOverride') ? context.viewId : undefined;
        if (viewId) {
          const subType = this.findSubTypeByViewId(root, viewId, context.type === 'cell.stateOverride');
          if (subType) {
            fields = getFieldsForSubType(subType);
          } else {
            fields = SceneGraphGroupFields;
          }
        } else {
          fields = SceneGraphGroupFields;
        }
        break;
      }
      default:
        return null;
    }

    const field = fields.find((f) => f.name === propertyKey);
    if (!field) {
      return null;
    }

    // Handle boolean fields
    if (field.type === 'boolean') {
      return ['true', 'false'].map((value) => {
        const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.Value);
        item.detail = 'boolean';
        item.documentation = field.description;
        return item;
      });
    }

    // Handle enum values
    if (field.enumValues && field.enumValues.length > 0) {
      return field.enumValues.map((value) => {
        const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.EnumMember);
        item.detail = field.type;
        item.documentation = field.description;
        return item;
      });
    }

    // Special handling for subType field - provide SceneGraph node types
    if (propertyKey === 'subType') {
      const subTypeValues = ['Poster', 'Rectangle', 'Group', 'Label', 'MaskGroup'];
      return subTypeValues.map((value) => {
        const item = new vscode.CompletionItem(value, vscode.CompletionItemKind.EnumMember);
        item.detail = 'string';
        item.documentation = `SceneGraph node type: ${value}`;
        return item;
      });
    }

    return null;
  }

  private getExistingProperties(node: Node): Set<string> {
    const properties = new Set<string>();

    // Navigate to the containing object
    let objNode: Node | undefined = node;
    if (node.type === 'property' && node.parent && node.parent.type === 'object') {
      objNode = node.parent;
    } else if (node.parent && node.parent.type === 'object') {
      objNode = node.parent;
    } else if (node.type === 'object') {
      objNode = node;
    }

    if (objNode && objNode.type === 'object' && objNode.children) {
      for (const child of objNode.children) {
        if (child.type === 'property' && child.children && child.children[0]?.type === 'string') {
          const key = child.children[0].value as string;
          properties.add(key);
        }
      }
    }

    return properties;
  }

  private getSubTypeFromNode(node: Node, root: Node, baseIndex: number): string | null {
    // Try to navigate to the base array item and find subType
    // This is a simplified version - in practice we'd traverse the tree more carefully
    try {
      return getSubTypeFromBaseView(node, root, baseIndex);
    } catch {
      return null;
    }
  }

  private findSubTypeByViewId(root: Node, viewId: string, isCellContext: boolean): string | null {
    // Navigate to views.base array and find the item with matching id
    if (root.type !== 'object' || !root.children) {
      return null;
    }

    // Find views property
    const viewsProp = root.children.find(
      (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'views'
    );

    if (!viewsProp || viewsProp.children?.[1]?.type !== 'object' || !viewsProp.children[1].children) {
      return null;
    }

    const viewsObj = viewsProp.children[1];
    if (!viewsObj.children) {
      return null;
    }
    const baseProp = viewsObj.children.find(
      (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'base'
    );

    if (!baseProp || baseProp.children?.[1]?.type !== 'array' || !baseProp.children[1].children) {
      return null;
    }

    const baseArray = baseProp.children[1];
    if (!baseArray.children) {
      return null;
    }
    for (const item of baseArray.children) {
      if (item.type === 'object' && item.children) {
        // Find id property
        const idProp = item.children.find(
          (child) =>
            child.type === 'property' &&
            child.children?.[0]?.type === 'string' &&
            child.children[0].value === 'id' &&
            child.children?.[1]?.type === 'string' &&
            child.children[1].value === viewId
        );

        if (idProp) {
          // Found matching id, now find subType
          const subTypeProp = item.children.find(
            (child) =>
              child.type === 'property' &&
              child.children?.[0]?.type === 'string' &&
              child.children[0].value === 'subType' &&
              child.children?.[1]?.type === 'string'
          );

          if (subTypeProp) {
            return subTypeProp.children![1].value as string;
          }
        }
      }
    }

    return null;
  }
}
