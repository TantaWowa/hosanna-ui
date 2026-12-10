import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { Node } from 'jsonc-parser';
import { sharedStyleDefinitionProvider } from './StyleDefinitionProvider';
import { isStyleKeyContext } from './lib/styleKeyContext';
import { findStringLiteralAtPosition } from './lib/expressionStringExtractor';
import { getAppConfigContext, getSubTypeFromBaseView } from './lib/appConfigContext';
import {
  CollectionViewRowSettingsFields,
  CollectionViewFocusSettingsFields,
  CollectionViewHeaderSettingsFields,
  getFieldsForSubType,
  SceneGraphGroupFields,
  FieldDefinition,
} from './lib/appConfigSchema';

// Function to parse color information from a value string
function parseColorValue(value: string): { hexColor: string; normalizedHex: string } | null {
  // Extract hex color - look for hex pattern anywhere in the value
  const hexMatch = value.match(/#[0-9a-fA-F]{3,8}/);
  if (!hexMatch) {
    return null;
  }

  const hexColor = hexMatch[0]; // Use [0] since no capture group
  // Normalize 3-digit hex to 6-digit for display
  let normalizedHex = hexColor;
  if (hexColor.length === 4) { // #RGB -> #RRGGBB
    normalizedHex = '#' + hexColor[1] + hexColor[1] + hexColor[2] + hexColor[2] + hexColor[3] + hexColor[3];
  }

  return { hexColor, normalizedHex };
}

// Function to convert hex color to RGB
function hexToRgb(hex: string): { r: number; g: number; b: number; a?: number } | null {
  // Remove # if present
  const cleanHex = hex.replace('#', '');

  if (cleanHex.length === 3) {
    // Convert 3-digit hex to 6-digit
    const r = parseInt(cleanHex[0] + cleanHex[0], 16);
    const g = parseInt(cleanHex[1] + cleanHex[1], 16);
    const b = parseInt(cleanHex[2] + cleanHex[2], 16);
    return { r, g, b };
  } else if (cleanHex.length === 6) {
    const r = parseInt(cleanHex.substring(0, 2), 16);
    const g = parseInt(cleanHex.substring(2, 4), 16);
    const b = parseInt(cleanHex.substring(4, 6), 16);
    return { r, g, b };
  } else if (cleanHex.length === 8) {
    const r = parseInt(cleanHex.substring(0, 2), 16);
    const g = parseInt(cleanHex.substring(2, 4), 16);
    const b = parseInt(cleanHex.substring(4, 6), 16);
    const a = parseInt(cleanHex.substring(6, 8), 16) / 255;
    return { r, g, b, a };
  }

  return null;
}

// Function to create color hover markdown with graphical preview
function createColorHoverMarkdown(hexColor: string, normalizedHex: string): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  markdown.isTrusted = true;

  const rgb = hexToRgb(normalizedHex);

  // Create a colored square using SVG data URL (works in VS Code hovers)
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="${normalizedHex}" stroke="#ccc" stroke-width="1" rx="2"/></svg>`).toString('base64')}`;
  markdown.appendMarkdown(`![Color](${svgDataUrl}) `);

  markdown.appendMarkdown(`**${normalizedHex}**\n\n`);

  if (rgb) {
    if (rgb.a !== undefined) {
      markdown.appendMarkdown(`**RGB:** \`rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(rgb.a).toFixed(2)})\`\n\n`);
    } else {
      markdown.appendMarkdown(`**RGB:** \`rgb(${rgb.r}, ${rgb.g}, ${rgb.b})\`\n\n`);
    }
  }

  markdown.appendMarkdown(`**Hex:** \`${hexColor}\``);
  if (normalizedHex !== hexColor) {
    markdown.appendMarkdown(`\n\n**Normalized:** \`${normalizedHex}\``);
  }

  return markdown;
}

function isAppConfigFile(document: vscode.TextDocument): boolean {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (!folder) {
    return false;
  }

  const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
  const configuredPath = (config.get('jsonFilePath') as string) || './assets/meta/app.config.json';

  const fileName = path.basename(document.uri.fsPath);
  if (fileName === 'app.config.json') {
    const configuredFileName = path.basename(configuredPath);
    if (configuredFileName === 'app.config.json') {
      const isAbsolute = configuredPath.startsWith('/') || configuredPath.startsWith('file://') || /^[a-zA-Z]:\\/.test(configuredPath);

      if (isAbsolute) {
        let resolved: vscode.Uri | undefined;
        if (configuredPath.startsWith('file://')) {
          resolved = vscode.Uri.parse(configuredPath);
        } else {
          resolved = vscode.Uri.file(configuredPath);
        }

        if (resolved) {
          try {
            const resolvedPath = path.resolve(resolved.fsPath);
            const documentPath = path.resolve(document.uri.fsPath);
            if (resolvedPath === documentPath) {
              return true;
            }
            const resolvedNormalized = resolved.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            const documentNormalized = document.uri.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            return resolvedNormalized === documentNormalized;
          } catch {
            const resolvedNormalized = resolved.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            const documentNormalized = document.uri.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
            return resolvedNormalized === documentNormalized;
          }
        }
      } else {
        const resolved = vscode.Uri.joinPath(folder.uri, configuredPath);
        try {
          const resolvedPath = path.resolve(resolved.fsPath);
          const documentPath = path.resolve(document.uri.fsPath);
          if (resolvedPath === documentPath) {
            return true;
          }
          const resolvedNormalized = resolved.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
          const documentNormalized = document.uri.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
          return resolvedNormalized === documentNormalized;
        } catch {
          const resolvedNormalized = resolved.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
          const documentNormalized = document.uri.fsPath.replace(/\/$/, '').replace(/\/+/g, '/');
          return resolvedNormalized === documentNormalized;
        }
      }
    }
  }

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

  try {
    const resolvedPath = path.resolve(resolved.fsPath);
    const documentPath = path.resolve(document.uri.fsPath);
    return resolvedPath === documentPath;
  } catch {
    const resolvedPath = resolved.fsPath.replace(/\/$/, '');
    const documentPath = document.uri.fsPath.replace(/\/$/, '');
    return resolvedPath === documentPath;
  }
}

function createFieldHoverMarkdown(field: FieldDefinition, subType?: string): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  markdown.isTrusted = true;

  markdown.appendMarkdown(`**${field.name}**\n\n`);
  markdown.appendMarkdown(`${field.description}\n\n`);
  markdown.appendMarkdown(`**Type:** \`${field.type}\`\n`);

  if (field.required) {
    markdown.appendMarkdown(`**Required:** Yes\n`);
  }

  if (field.enumValues && field.enumValues.length > 0) {
    markdown.appendMarkdown(`\n**Valid values:**\n`);
    field.enumValues.forEach((value) => {
      markdown.appendMarkdown(`- \`${value}\`\n`);
    });
  }

  if (subType && field.name === 'subType') {
    markdown.appendMarkdown(`\n**SceneGraph Node Types:**\n`);
    markdown.appendMarkdown(`- \`Poster\` - Image display node\n`);
    markdown.appendMarkdown(`- \`Rectangle\` - Colored rectangle node\n`);
    markdown.appendMarkdown(`- \`Group\` - Container for child nodes\n`);
    markdown.appendMarkdown(`- \`Label\` - Text display node\n`);
    markdown.appendMarkdown(`- \`MaskGroup\` - Masked group node\n`);
  }

  return markdown;
}

export function registerHoverProvider(context: vscode.ExtensionContext) {
  const hoverProvider = vscode.languages.registerHoverProvider(
    ['typescript', 'typescriptreact', 'javascript', 'javascriptreact', 'json', 'jsonc'],
    {
      async provideHover(document, position, token) {
        // Check if this is app.config.json and we're hovering over a key
        if (isAppConfigFile(document) && (document.languageId === 'json' || document.languageId === 'jsonc')) {
          try {
            const { parseTree, findNodeAtOffset } = require('jsonc-parser');
            const text = document.getText();
            const offset = document.offsetAt(position);
            const root = parseTree(text);

            if (root) {
              const node = findNodeAtOffset(root, offset);
              if (node && node.type === 'string') {
                // Check if this string is a property key (not a value)
                const parent = node.parent;
                if (parent && parent.type === 'property' && parent.children && parent.children[0] === node) {
                  const keyName = node.value as string;

                  // Special handling for views, base, normal, focused, disabled, selected (check first)
                  if (keyName === 'views') {
                    const markdown = new vscode.MarkdownString();
                    markdown.isTrusted = true;
                    markdown.appendMarkdown(`**views**\n\n`);
                    markdown.appendMarkdown(`Container for view definitions. Contains:\n`);
                    markdown.appendMarkdown(`- \`base\` - Base view definitions (array of SceneGraph nodes)\n`);
                    markdown.appendMarkdown(`- \`normal\` - Normal state overrides (object with viewId keys)\n`);
                    markdown.appendMarkdown(`- \`focused\` - Focused state overrides (object with viewId keys)\n`);
                    markdown.appendMarkdown(`- \`disabled\` - Disabled state overrides (object with viewId keys)\n`);
                    markdown.appendMarkdown(`- \`selected\` - Selected state overrides (object with viewId keys)\n`);
                    const range = new vscode.Range(
                      document.positionAt(node.offset),
                      document.positionAt(node.offset + node.length)
                    );
                    return new vscode.Hover(markdown, range);
                  }

                  if (keyName === 'base') {
                    const markdown = new vscode.MarkdownString();
                    markdown.isTrusted = true;
                    markdown.appendMarkdown(`**base**\n\n`);
                    markdown.appendMarkdown(`Array of base SceneGraph node definitions. Each node must have:\n`);
                    markdown.appendMarkdown(`- \`id\` (required) - Unique identifier for the node\n`);
                    markdown.appendMarkdown(`- \`subType\` (required) - Node type: \`Poster\`, \`Rectangle\`, \`Group\`, \`Label\`, or \`MaskGroup\`\n`);
                    markdown.appendMarkdown(`- Additional properties based on the \`subType\`\n`);
                    const range = new vscode.Range(
                      document.positionAt(node.offset),
                      document.positionAt(node.offset + node.length)
                    );
                    return new vscode.Hover(markdown, range);
                  }

                  if (['normal', 'focused', 'disabled', 'selected'].includes(keyName)) {
                    const markdown = new vscode.MarkdownString();
                    markdown.isTrusted = true;
                    markdown.appendMarkdown(`**${keyName}**\n\n`);
                    markdown.appendMarkdown(`State override for \`${keyName}\` state. Object keys are viewIds from \`base\`, and values are property overrides for that view.\n\n`);
                    markdown.appendMarkdown(`Example:\n`);
                    markdown.appendMarkdown(`\`\`\`json\n"${keyName}": {\n  "poster": {\n    "opacity": 1.0\n  }\n}\n\`\`\`\n`);
                    const range = new vscode.Range(
                      document.positionAt(node.offset),
                      document.positionAt(node.offset + node.length)
                    );
                    return new vscode.Hover(markdown, range);
                  }

                  const appContext = getAppConfigContext(node, root);

                  if (appContext) {
                    let fields: FieldDefinition[] = [];
                    let subType: string | null = null;

                    // Determine which fields to show based on context
                    switch (appContext.type) {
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
                        // For views.base, try to get subType
                        const baseIndex = appContext.index ?? 0;
                        subType = getSubTypeFromBaseView(node, root, baseIndex);
                        if (subType) {
                          fields = getFieldsForSubType(subType);
                        } else {
                          fields = SceneGraphGroupFields;
                        }
                        break;
                      }
                      case 'stateOverride':
                      case 'cell.stateOverride': {
                        // For state overrides, find subType from viewId
                        if (appContext.viewId) {
                          // Try to find subType from views.base
                          const { parseTree: parseTree2 } = require('jsonc-parser');
                          const root2 = parseTree2(text);
                          // Find views.base and look for the viewId
                          if (root2.type === 'object' && root2.children) {
                            const viewsProp = root2.children.find(
                              (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'views'
                            );
                            if (viewsProp && viewsProp.children?.[1]?.type === 'object' && viewsProp.children[1].children) {
                              const viewsObj = viewsProp.children[1];
                              const baseProp = viewsObj.children?.find(
                                (child) => child.type === 'property' && child.children?.[0]?.type === 'string' && child.children[0].value === 'base'
                              );
                              if (baseProp && baseProp.children?.[1]?.type === 'array' && baseProp.children[1].children) {
                                const baseArray = baseProp.children[1];
                                for (const item of baseArray.children!) {
                                  if (item.type === 'object' && item.children) {
                                    const idProp = item.children.find(
                                      (child) =>
                                        child.type === 'property' &&
                                        child.children?.[0]?.type === 'string' &&
                                        child.children[0].value === 'id' &&
                                        child.children?.[1]?.type === 'string' &&
                                        child.children[1].value === appContext.viewId
                                    );
                                    if (idProp) {
                                      const subTypeProp = item.children.find(
                                        (child) =>
                                          child.type === 'property' &&
                                          child.children?.[0]?.type === 'string' &&
                                          child.children[0].value === 'subType' &&
                                          child.children?.[1]?.type === 'string'
                                      );
                                      if (subTypeProp) {
                                        subType = subTypeProp.children![1].value as string;
                                        break;
                                      }
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                        if (subType) {
                          fields = getFieldsForSubType(subType);
                        } else {
                          fields = SceneGraphGroupFields;
                        }
                        break;
                      }
                    }

                    // Find the field definition for this key
                    const field = fields.find((f) => f.name === keyName);
                    if (field) {
                      const markdown = createFieldHoverMarkdown(field, subType || undefined);
                      const range = new vscode.Range(
                        document.positionAt(node.offset),
                        document.positionAt(node.offset + node.length)
                      );
                      return new vscode.Hover(markdown, range);
                    }
                  }
                }
              }
            }
          } catch (error) {
            // Silently fail if JSON parsing fails
          }
        }

        // Continue with existing hover logic...
        // Try JSON-based definition first
        const jsonDef = await sharedStyleDefinitionProvider.provideDefinition(document, position, token) as vscode.Location | undefined;
        if (jsonDef) {
          const anchor = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/) ?? jsonDef.range;
          let text = '';
          try {
            const targetDoc = jsonDef.uri.toString() === document.uri.toString()
              ? document
              : await vscode.workspace.openTextDocument(jsonDef.uri);
            text = targetDoc.getText(jsonDef.range);
          } catch {
            // best-effort: leave text empty
          }

          // Check if the resolved value is a color
          const colorInfo = parseColorValue(text.trim());
          if (colorInfo) {
            const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
            return new vscode.Hover(markdown, anchor);
          }

          const markdown = new vscode.MarkdownString();
          markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
          markdown.isTrusted = true;
          return new vscode.Hover(markdown, anchor);
        }

        // Try TS function/method calls using the shared style cache
        // 1) .styleKey('path') / xxxStyleKey('path') or template literals
        const tsFuncRange = document.getWordRangeAtPosition(position, /(?:\.\s*)?(\w*StyleKey|styleKey)\s*\(\s*([`"'"])([^`"'"]*)\2\s*\)/);
        // 2) .getStyle<'generic'?>('path') or template literals
        const getStyleRange = tsFuncRange || document.getWordRangeAtPosition(position, /(?:\.\s*)?getStyle\s*(?:<[^>]*>)?\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
        if (getStyleRange) {
          const tsFuncText = document.getText(getStyleRange);
          const tsMatch = tsFuncText.match(/(?:\.\s*)?(?:\w*StyleKey|styleKey|getStyle)\s*(?:<[^>]*>)?\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
          let stylePath = tsMatch?.[2];
          const quoteType = tsMatch?.[1];
          if (stylePath) {
            // Handle template literals: extract static prefix before ${...} if present
            if (quoteType === '`') {
              const firstInterpolation = stylePath.indexOf('${');
              if (firstInterpolation >= 0) {
                stylePath = stylePath.substring(0, firstInterpolation);
              }
            }
            const location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, stylePath);
            if (location) {
              const anchor = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/) ?? getStyleRange;
              let text = '';
              try {
                const targetDoc = location.uri.toString() === document.uri.toString()
                  ? document
                  : await vscode.workspace.openTextDocument(location.uri);
                text = targetDoc.getText(location.range);
              } catch {
                text = stylePath;
              }

              // Check if the resolved value is a color
              const colorInfo = parseColorValue(text.trim());
              if (colorInfo) {
                const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                return new vscode.Hover(markdown, anchor);
              }

              const markdown = new vscode.MarkdownString();
              markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
              markdown.isTrusted = true;
              return new vscode.Hover(markdown, anchor);
            }
          }
        }

        // Asset hover preview/info for pkg:/assets paths inside quotes
        const quoteRange = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/);
        if (quoteRange) {
          const raw = document.getText(quoteRange);
          let val = raw.slice(1, -1);
          // Handle trailing comma-separated params (e.g., font size): '.../file.ttf, 36'
          val = val.split(',')[0].trim();
          if (/^(pkg:\/\/|pkg:\/)?assets\//.test(val)) {
            const folder = vscode.workspace.getWorkspaceFolder(document.uri);
            if (folder) {
              // Substitute @res -> -fhd for preview
              val = val.replace(/@res/g, '-fhd');
              const normalized = val.replace(/^pkg:\/\//, 'pkg:/').replace(/^pkg:\//, 'pkg:/');
              const afterPkg = normalized.startsWith('pkg:/') ? normalized.substring('pkg:/'.length) : normalized;
              const relPath = afterPkg.startsWith('assets/') ? afterPkg : `assets/${afterPkg}`;
              const fileUri = vscode.Uri.joinPath(folder.uri, relPath);
              const ext = relPath.toLowerCase();
              const isImage = ext.endsWith('.png') || ext.endsWith('.jpg') || ext.endsWith('.jpeg') || ext.endsWith('.gif') || ext.endsWith('.webp');
              try {
                const stat = await vscode.workspace.fs.stat(fileUri);
                if (isImage) {
                  const markdown = new vscode.MarkdownString();
                  markdown.isTrusted = true;
                  // Show small preview using markdown image. VS Code supports file URIs.
                  markdown.appendMarkdown(`![asset](${fileUri.toString()}|height=100)`);
                  return new vscode.Hover(markdown, quoteRange);
                } else {
                  const size = stat.size ?? 0;
                  const kb = Math.max(1, Math.round(size / 1024));
                  const modified = (stat.mtime ? new Date(stat.mtime) : new Date());
                  const markdown = new vscode.MarkdownString();
                  markdown.isTrusted = true;
                  markdown.appendMarkdown(`**Asset**: ${relPath}\n\n`);
                  markdown.appendMarkdown(`- Size: ${kb} KB\n`);
                  markdown.appendMarkdown(`- Modified: ${modified.toLocaleString()}\n`);
                  markdown.appendMarkdown(`- Path: \`${fileUri.fsPath}\``);
                  return new vscode.Hover(markdown, quoteRange);
                }
              } catch {
                const markdown = new vscode.MarkdownString();
                markdown.isTrusted = true;
                markdown.appendMarkdown(`⚠️ **Missing asset**: \`${relPath}\`\n\n`);
                markdown.appendMarkdown(`The file could not be found in the workspace.`);
                return new vscode.Hover(markdown, quoteRange);
              }
            }
          }
        }

        // 3) translate('...') / getTranslation('...') → map to translations.en
        const trRange = document.getWordRangeAtPosition(position, /(?:\.\s*)?(translate|getTranslation)\s*\(\s*["']([^"']+)["']\s*\)/);
        if (trRange) {
          const trText = document.getText(trRange);
          const trMatch = trText.match(/(?:\.\s*)?(translate|getTranslation)\s*\(\s*["']([^"']+)["']\s*\)/);
          const arg = trMatch?.[2];
          if (arg) {
            const stylePath = `translations.en.${arg}`;
            const location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, stylePath);
            if (location) {
              const anchor = document.getWordRangeAtPosition(position, /["']([^"']+)["']/) ?? trRange;
              let text = '';
              try {
                const targetDoc = location.uri.toString() === document.uri.toString()
                  ? document
                  : await vscode.workspace.openTextDocument(location.uri);
                text = targetDoc.getText(location.range);
              } catch {
                text = stylePath;
              }

              // Check if the resolved value is a color
              const colorInfo = parseColorValue(text.trim());
              if (colorInfo) {
                const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                return new vscode.Hover(markdown, anchor);
              }

              const markdown = new vscode.MarkdownString();
              markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
              markdown.isTrusted = true;
              return new vscode.Hover(markdown, anchor);
            }
          }
        }

        // 3b) appConfig.get('...') → direct config lookup
        const appGetRange = document.getWordRangeAtPosition(position, /(?:this\.|\.\s*)?appConfig\s*\.\s*get\s*(?:<[^>]*>)?\s*\(\s*["']([^"']+)["']\s*\)/);
        if (appGetRange) {
          const appGetText = document.getText(appGetRange);
          const appGetMatch = appGetText.match(/(?:this\.|\.\s*)?appConfig\s*\.\s*get\s*(?:<[^>]*>)?\s*\(\s*["']([^"']+)["']\s*\)/);
          const arg = appGetMatch?.[2];
          if (arg) {
            const location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, arg);
            if (location) {
              const anchor = document.getWordRangeAtPosition(position, /["']([^"']+)["']/) ?? appGetRange;
              let text = '';
              try {
                const targetDoc = location.uri.toString() === document.uri.toString()
                  ? document
                  : await vscode.workspace.openTextDocument(location.uri);
                text = targetDoc.getText(location.range);
              } catch {
                text = arg;
              }

              // Check if the resolved value is a color
              const colorInfo = parseColorValue(text.trim());
              if (colorInfo) {
                const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                return new vscode.Hover(markdown, anchor);
              }

              const markdown = new vscode.MarkdownString();
              markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
              markdown.isTrusted = true;
              return new vscode.Hover(markdown, anchor);
            }
          }
        }

        // 4) appConfig quote range block remains unchanged
        const appConfigQuoteRange = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/);
        if (appConfigQuoteRange) {
          const line = document.lineAt(position.line).text;
          const before = line.substring(0, appConfigQuoteRange.start.character);
          const raw = document.getText(appConfigQuoteRange);
          const quoteType = raw.charAt(0);
          let arg = raw.slice(1, -1); // Remove quotes

          // Handle template literals: extract static prefix before ${...} if present
          if (quoteType === '`') {
            const firstInterpolation = arg.indexOf('${');
            if (firstInterpolation >= 0) {
              arg = arg.substring(0, firstInterpolation);
            }
          }

          // FIXED REGEXES - end with \s*$ to match when before ends with (
          if (/\bappConfig\.get\s*(?:<[^>]*>\s*)?\(\s*$/.test(before)) {
            // Handle {{...}} pattern if present
            let configKey = arg;

            // Check for locale.* special pattern
            if (configKey.startsWith('locale.')) {
              // locale.* is a special keyword that translates to translations.{currentLocale}.*
              // For now, we use 'en' as the current locale (matching translate() behavior)
              const translationPath = `translations.en.${configKey.substring('locale.'.length)}`;
              let location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, translationPath);
              if (location) {
                const anchor = appConfigQuoteRange;
                let text = '';
                try {
                  const targetDoc = location.uri.toString() === document.uri.toString()
                    ? document
                    : await vscode.workspace.openTextDocument(location.uri);
                  text = targetDoc.getText(location.range);
                } catch {
                  text = configKey;
                }
                // Check if the resolved value is a color
                const colorInfo = parseColorValue(text.trim());
                if (colorInfo) {
                  const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                  return new vscode.Hover(markdown, anchor);
                }

                const markdown = new vscode.MarkdownString();
                markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
                markdown.isTrusted = true;
                return new vscode.Hover(markdown, anchor);
              }
            }

            // Try multiple prefixes for config keys
            let location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, configKey);
            if (!location) {
              location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, `config.${configKey}`);
            }
            if (!location) {
              location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, `app.${configKey}`);
            }
            if (location) {
              const anchor = appConfigQuoteRange;
              let text = '';
              try {
                const targetDoc = location.uri.toString() === document.uri.toString()
                  ? document
                  : await vscode.workspace.openTextDocument(location.uri);
                text = targetDoc.getText(location.range);
              } catch {
                text = configKey;
              }
              // Check if the resolved value is a color
              const colorInfo = parseColorValue(text.trim());
              if (colorInfo) {
                const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                return new vscode.Hover(markdown, anchor);
              }

              const markdown = new vscode.MarkdownString();
              markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
              markdown.isTrusted = true;
              return new vscode.Hover(markdown, anchor);
            } else {
            }
          }
          if (/\bappConfig\.translate\s*\(\s*$/.test(before)) {
            // Handle {{...}} pattern if present
            let translationKey = arg;
            if (arg.startsWith('{{locale.')) {
              translationKey = arg.substring('{{locale.'.length);
            } else if (arg.startsWith('{{')) {
              translationKey = arg.substring('{{'.length);
            }
            translationKey = translationKey.replace(/}}$/, '');
            const stylePath = `translations.en.${translationKey}`;
            let location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, stylePath);
            if (!location) {
              location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, translationKey);
            }
            if (location) {
              const anchor = appConfigQuoteRange;
              let text = '';
              try {
                const targetDoc = location.uri.toString() === document.uri.toString()
                  ? document
                  : await vscode.workspace.openTextDocument(location.uri);
                text = targetDoc.getText(location.range);
              } catch {
                text = stylePath;
              }

              // Check if the resolved value is a color
              const colorInfo = parseColorValue(text.trim());
              if (colorInfo) {
                const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
                return new vscode.Hover(markdown, anchor);
              }

              const markdown = new vscode.MarkdownString();
              markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
              markdown.isTrusted = true;
              return new vscode.Hover(markdown, anchor);
            }
          }
        } else {
        }

        // Check for hex color values - prefer quoted strings, fallback to unquoted
        let colorRange = document.getWordRangeAtPosition(position, /["']#[0-9a-fA-F]{3,8}["']/);
        let colorText = '';
        if (colorRange) {
          colorText = document.getText(colorRange);
        } else {
          // Fallback to unquoted hex colors
          colorRange = document.getWordRangeAtPosition(position, /#[0-9a-fA-F]{3,8}/);
          if (colorRange) {
            colorText = document.getText(colorRange);
          }
        }

        if (colorRange && colorText) {
          const colorInfo = parseColorValue(colorText);
          if (colorInfo) {
            const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
            return new vscode.Hover(markdown, colorRange);
          }
        }

        // If no definition, detect style-like value and attempt resolution via shared cache; otherwise surface error
        // First check if we're in a ternary/||/?? expression
        const exprLiteral = findStringLiteralAtPosition(document, position);
        if (exprLiteral) {
          const value = exprLiteral.value;
          const hasTilde = value.startsWith('~');
          const path = hasTilde ? value.substring(1) : value;
          const location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, path);
          if (location) {
            const anchor = exprLiteral.range;
            let text = '';
            try {
              const targetDoc = location.uri.toString() === document.uri.toString()
                ? document
                : await vscode.workspace.openTextDocument(location.uri);
              text = targetDoc.getText(location.range);
            } catch {
              text = path;
            }

            // Check if the resolved value is a color
            const colorInfo = parseColorValue(text.trim());
            if (colorInfo) {
              const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
              return new vscode.Hover(markdown, anchor);
            }

            const markdown = new vscode.MarkdownString();
            markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
            markdown.isTrusted = true;
            return new vscode.Hover(markdown, anchor);
          } else {
            const markdown = new vscode.MarkdownString();
            markdown.appendMarkdown(`style ${path} is not defined`);
            markdown.isTrusted = true;
            return new vscode.Hover(markdown, exprLiteral.range);
          }
        }

        const styleCtx = isStyleKeyContext(document, position, { forCompletion: false });
        if (styleCtx) {
          const path = styleCtx.prefix;
          const location = sharedStyleDefinitionProvider.styleSupport.getDefinitionLocation(document.uri, path);
          if (location) {
            const anchor = document.getWordRangeAtPosition(position, /["']([^"']+)["']/) ?? styleCtx.replaceRange;
            let text = '';
            try {
              const targetDoc = location.uri.toString() === document.uri.toString()
                ? document
                : await vscode.workspace.openTextDocument(location.uri);
              text = targetDoc.getText(location.range);
            } catch {
              text = path;
            }

            // Check if the resolved value is a color
            const colorInfo = parseColorValue(text.trim());
            if (colorInfo) {
              const markdown = createColorHoverMarkdown(colorInfo.hexColor, colorInfo.normalizedHex);
              return new vscode.Hover(markdown, anchor);
            }

            const markdown = new vscode.MarkdownString();
            markdown.appendMarkdown(`\`\`\`json\n${text}\n\`\`\``);
            markdown.isTrusted = true;
            return new vscode.Hover(markdown, anchor);
          } else {
            const markdown = new vscode.MarkdownString();
            markdown.appendMarkdown(`style ${styleCtx.prefix} is not defined`);
            markdown.isTrusted = true;
            const quoteRange = document.getWordRangeAtPosition(position, /["'][^"']*["']/);
            const hoverRange = quoteRange || styleCtx.replaceRange;
            return new vscode.Hover(markdown, hoverRange);
          }
        }
        //providers
        const range = document.getWordRangeAtPosition(position, getPropRegex());
        if (!range) {
          return;
        }

        const propText = document.getText(range);
        const match = propText.match(getPropRegex());
        if (!match) {
          return;
        }

        const value = extractStringValue(match[0]);
        if (!value) {
          return;
        }

        const rangeData = {
          start: { line: range.start.line, character: range.start.character },
          end: { line: range.end.line, character: range.end.character }
        };

        const markdown = new vscode.MarkdownString();
        markdown.appendMarkdown(`[Do you want to change "${value}" with a key?](command:vsc-hosanna-ui.replaceWithKey?${encodeURIComponent(JSON.stringify({ range: rangeData, value }))} "Replace with key")`);
        markdown.isTrusted = true;

        return new vscode.Hover(markdown, range);
      }
    }
  );

  const replaceCommand = vscode.commands.registerCommand('vsc-hosanna-ui.replaceWithKey', async (args: { range: { start: { line: number; character: number }; end: { line: number; character: number } }; value: string }) => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return;
    }

    const documentText = editor.document.getText();
    const viewMatch = documentText.match(/@view\('([^']+)'\)/);
    let componentName = viewMatch ? `${viewMatch[1]}.` : '';
    if (componentName) {
      componentName = componentName.replace(/(screen|page)/gi, '');
      componentName = componentName.charAt(0).toLowerCase() + componentName.slice(1);
    }

    let key: string | undefined;
    do {
      key = await vscode.window.showInputBox({
        prompt: 'Enter the key (e.g., key1.key2)',
        value: componentName,
        validateInput: (input) => isValidKey(input) ? null : 'Invalid key format'
      });
    } while (key && !isValidKey(key));

    if (!key) {
      return;
    }

    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui');
    const prefix = config.get('keyPrefix', '{{');
    const suffix = config.get('keySuffix', '}}');
    const formattedKey = `${prefix}${key}${suffix}`;

    const range = new vscode.Range(
      new vscode.Position(args.range.start.line, args.range.start.character),
      new vscode.Position(args.range.end.line, args.range.end.character)
    );

    const propMatch = editor.document.getText(range).match(getPropRegex());
    if (propMatch) {
      const originalSymbol = propMatch[0].includes('=') ? '= ' : ': ';
      const newText = `${propMatch[1]}${originalSymbol}${formattedKey}`;
      await editor.edit(editBuilder => {
        editBuilder.replace(range, newText);
      });

      updateJsonFile(key, args.value);
    }
  });

  if (hoverProvider) { context.subscriptions.push(hoverProvider); }
  if (replaceCommand) { context.subscriptions.push(replaceCommand); }
}

function getPropRegex(): RegExp {
  const config = vscode.workspace.getConfiguration('vsc-hosanna-ui');
  return new RegExp(config.get('propRegex', '(title|text|name)\\s*[:=]\\s*("[^"]*"|\'[^\']*\'|\\`[^\\`]*\\`)'));
}

function extractStringValue(value: string): string | undefined {
  return value?.match(/["'`][^"'`]+["'`]/)?.[0].slice(1, -1);
}

async function updateJsonFile(key: string, value: string) {
  const config = vscode.workspace.getConfiguration('vsc-hosanna-ui');
  const workspaceFolder = vscode.workspace.workspaceFolders ? vscode.workspace.workspaceFolders[0].uri.fsPath : '.';
  const filePath = path.resolve(workspaceFolder, config.get('jsonFilePath', './lang/translation.json'));
  const sectionPath = config.get('jsonSection', 'ui').split('.');

  let jsonData: any = {};
  if (fs.existsSync(filePath)) {
    jsonData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }

  let current = jsonData;
  for (const section of sectionPath) {
    if (!current[section]) {
      current[section] = {};
    }
    current = current[section];
  }

  const parts = key.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (!current[parts[i]]) {
      current[parts[i]] = {};
    }
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;

  const jsonString = JSON.stringify(jsonData, null, 2);

  if (config.get('switchToJsonFile', true)) {
    const document = await vscode.workspace.openTextDocument(filePath);
    const editor = await vscode.window.showTextDocument(document);

    await editor.edit(editBuilder => {
      const start = new vscode.Position(0, 0);
      const end = new vscode.Position(document.lineCount, 0);
      const range = new vscode.Range(start, end);
      editBuilder.replace(range, jsonString);
    });
  } else {
    fs.writeFileSync(filePath, jsonString, 'utf8');
  }

  vscode.window.showInformationMessage(`Updated "${key}" in ${filePath}`);
}

function isValidKey(key: string): boolean {
  const keyRegex = /^[a-zA-Z0-9]+(\.[a-zA-Z0-9]+)*$/;
  return keyRegex.test(key);
}