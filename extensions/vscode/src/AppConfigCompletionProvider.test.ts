import * as vscode from 'vscode';
import { expect } from 'vitest';
import * as path from 'path';
import { AppConfigCompletionProvider } from './AppConfigCompletionProvider';
import {
  getAppConfigContext,
  isInRowsContext,
  isInCellsContext,
  isInViewsBaseContext,
  isInStateOverrideContext,
  getJsonPathToNode,
} from './lib/appConfigContext';
import { jsonParseCache } from './lib/jsonParseCache';

describe('AppConfigCompletionProvider', () => {
  let provider: AppConfigCompletionProvider;

  beforeEach(() => {
    provider = new AppConfigCompletionProvider();
    // Clear cache before each test to ensure clean state
    jsonParseCache.clearAll();
  });

  // Helper function to pre-warm cache before calling provider
  async function preWarmCache(doc: vscode.TextDocument, token?: vscode.CancellationToken): Promise<void> {
    await jsonParseCache.getOrParseAsync(doc, token);
  }

  describe('Context Detection', () => {
    it('detects rows context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            height: 100,
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('height');
      const node = findNodeAtOffset(root, offset);

      expect(isInRowsContext(node, root)).toBe(true);
      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('rows');
    });

    it('detects cells context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        cells: {
          regular: {
            height: 100,
          },
        },
      });
      const root = parseTree(content);
      const offset = content.indexOf('regular');
      const node = findNodeAtOffset(root, offset);

      expect(isInCellsContext(node, root)).toBe(true);
      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('cells');
    });

    it('detects views.base context in rows', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            views: {
              base: [
                {
                  id: 'poster',
                  subType: 'Poster',
                },
              ],
            },
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('subType');
      const node = findNodeAtOffset(root, offset);

      expect(isInViewsBaseContext(node, root)).toBe(true);
      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('views.base');
    });

    it('detects state override context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            views: {
              base: [{ id: 'poster', subType: 'Poster' }],
              focused: {
                poster: {
                  opacity: 1.0,
                },
              },
            },
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('opacity');
      const node = findNodeAtOffset(root, offset);

      const stateContext = isInStateOverrideContext(node, root);
      expect(stateContext).toBeTruthy();
      expect(stateContext?.state).toBe('focused');
      expect(stateContext?.viewId).toBe('poster');

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('stateOverride');
    });

    it('detects row.focusSettings context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            focusSettings: {
              horizAnimSettings: 'floating',
            },
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('horizAnimSettings');
      const node = findNodeAtOffset(root, offset);

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.focusSettings');
    });

    it('detects row.headerSettings context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            headerSettings: {
              headerAppearance: 'onTop',
            },
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('headerAppearance');
      const node = findNodeAtOffset(root, offset);

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.headerSettings');
    });

    it('detects cell.views.base context', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        cells: {
          regular: {
            views: {
              base: [
                {
                  id: 'poster',
                  subType: 'Poster',
                },
              ],
            },
          },
        },
      });
      const root = parseTree(content);
      const offset = content.indexOf('subType');
      const node = findNodeAtOffset(root, offset);

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('cell.views.base');
    });

    it('detects cell.stateOverride context for focused', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        cells: {
          regular: {
            views: {
              base: [{ id: 'poster', subType: 'Poster' }],
              focused: {
                poster: {
                  opacity: 1.0,
                },
              },
            },
          },
        },
      });
      const root = parseTree(content);
      const offset = content.indexOf('opacity');
      const node = findNodeAtOffset(root, offset);

      const stateContext = isInStateOverrideContext(node, root);
      expect(stateContext).toBeTruthy();
      expect(stateContext?.state).toBe('focused');
      expect(stateContext?.viewId).toBe('poster');

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('cell.stateOverride');
    });

    it('detects cell.stateOverride context for selected', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        cells: {
          regular: {
            views: {
              base: [{ id: 'poster', subType: 'Poster' }],
              selected: {
                poster: {
                  opacity: 0.8,
                },
              },
            },
          },
        },
      });
      const root = parseTree(content);
      const offset = content.indexOf('opacity');
      const node = findNodeAtOffset(root, offset);

      const stateContext = isInStateOverrideContext(node, root);
      expect(stateContext).toBeTruthy();
      expect(stateContext?.state).toBe('selected');
      expect(stateContext?.viewId).toBe('poster');

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('cell.stateOverride');
    });

    it('detects row.focusSettings context when completing property key in empty object', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = `{
        "rows": {
          "tabsContentMain": {
            "focusSettings": {}
          }
        }
      }`;
      const root = parseTree(content);
      // Find position inside the empty focusSettings object
      const focusSettingsOffset = content.indexOf('focusSettings');
      const braceOffset = content.indexOf('{', focusSettingsOffset);
      const node = findNodeAtOffset(root, braceOffset + 1); // Inside the object

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.focusSettings');
    });

    it('detects row.headerSettings context when completing property key in empty object', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = `{
        "rows": {
          "tabsContentMain": {
            "headerSettings": {}
          }
        }
      }`;
      const root = parseTree(content);
      // Find position inside the empty headerSettings object
      const headerSettingsOffset = content.indexOf('headerSettings');
      const braceOffset = content.indexOf('{', headerSettingsOffset);
      const node = findNodeAtOffset(root, braceOffset + 1); // Inside the object

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.headerSettings');
    });

    it('detects rows context when completing property key directly in row object', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = `{
        "rows": {
          "tabsContentMain": {}
        }
      }`;
      const root = parseTree(content);
      // Find position inside the empty row object
      const tabsContentMainOffset = content.indexOf('tabsContentMain');
      const braceOffset = content.indexOf('{', tabsContentMainOffset);
      const node = findNodeAtOffset(root, braceOffset + 1); // Inside the object

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('rows');
    });

    it('detects row.focusSettings context when inside focusSettings with properties', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = `{
        "rows": {
          "tabsContentMain": {
            "focusSettings": {
              "indicatorImageUri": "pkg:/assets/images/input-focusrect.9.png"
            }
          }
        }
      }`;
      const root = parseTree(content);
      // Find position inside focusSettings object (at indicatorImageUri)
      const offset = content.indexOf('indicatorImageUri');
      const node = findNodeAtOffset(root, offset);

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.focusSettings');
    });

    it('detects row.headerSettings context when inside headerSettings with properties', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = `{
        "rows": {
          "tabsContentMain": {
            "headerSettings": {
              "headerAppearance": "none"
            }
          }
        }
      }`;
      const root = parseTree(content);
      // Find position inside headerSettings object (at headerAppearance)
      const offset = content.indexOf('headerAppearance');
      const node = findNodeAtOffset(root, offset);

      const context = getAppConfigContext(node, root);
      expect(context).toBeTruthy();
      expect(context?.type).toBe('row.headerSettings');
    });
  });

  describe('JSON Path Building', () => {
    it('builds correct path for nested properties', async () => {
      const { parseTree, findNodeAtOffset } = require('jsonc-parser');
      const content = JSON.stringify({
        rows: [
          {
            focusSettings: {
              horizAnimSettings: 'floating',
            },
          },
        ],
      });
      const root = parseTree(content);
      const offset = content.indexOf('horizAnimSettings');
      const node = findNodeAtOffset(root, offset);

      const path = getJsonPathToNode(node, root);
      expect(path).toEqual(['rows', '0', 'focusSettings', 'horizAnimSettings']);
    });
  });

  describe('Completion Generation', () => {
    it('provides row settings completions', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return; // Skip if no workspace
      }

      // Mock app.config.json path - use raw path string for config (provider will normalize it)
      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);

      // Use raw resolved path - provider will create Uri from this and normalize it
      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      // Use empty row object to test completion - cursor positioned right after opening brace
      const content = `{
  "rows": [
    {}
  ]
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty row object (line 2 = "    {}", column 5 = right after {)
        const position = new vscode.Position(2, 5);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        // Should provide row settings fields
        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('rowType');
          expect(fieldNames).toContain('height');
          expect(fieldNames).toContain('focusSettings');
          expect(fieldNames).toContain('headerSettings');
        }
      } finally {
        // Restore original path
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides focus settings completions', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "rows": [
    {
      "focusSettings": {}
    }
  ]
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty focusSettings object
        // Line 3: '      "focusSettings": {}' - cursor at column 24 (inside the {})
        const position = new vscode.Position(3, 24);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('horizAnimSettings');
          expect(fieldNames).toContain('canLongPress');
          expect(fieldNames).toContain('indicatorImageUri');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides SceneGraph node completions for views.base', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "rows": [
    {
      "views": {
        "base": [{}]
      }
    }
  ]
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Position inside empty object in base array
        // Line 4: '        "base": [{}]' - cursor at column 18 (inside the {})
        const position = new vscode.Position(4, 18);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('subType');
          expect(fieldNames).toContain('id');
          expect(fieldNames).toContain('opacity');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides enum value completions for subType', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "rows": [
    {
      "views": {
        "base": [
          {
            "id": "test",
            "subType": ""
          }
        ]
      }
    }
  ]
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty subType value string
        // Line 7: '            "subType": ""' - cursor at column 24 (inside the "")
        const position = new vscode.Position(7, 24);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const values = completions.map((c) => c.label);
          expect(values).toContain('Poster');
          expect(values).toContain('Label');
          expect(values).toContain('Rectangle');
          expect(values).toContain('Group');
          expect(values).toContain('MaskGroup');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides completions for cells in views.base', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "cells": {
    "regular": {
      "views": {
        "base": [{}]
      }
    }
  }
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty object in base array
        // Line 4: '        "base": [{}]' - cursor at column 18 (inside the {})
        const position = new vscode.Position(4, 18);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('subType');
          expect(fieldNames).toContain('id');
          expect(fieldNames).toContain('opacity');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides completions for cells in focused state override', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "cells": {
    "regular": {
      "views": {
        "base": [{"id": "poster", "subType": "Poster"}],
        "focused": {
          "poster": {}
        }
      }
    }
  }
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty poster object in focused state
        // Line 6: '          "poster": {}' - cursor at column 21 (inside the {})
        const position = new vscode.Position(6, 21);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          // Should provide SceneGraph fields based on subType 'Poster'
          expect(fieldNames.length).toBeGreaterThan(0);
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides completions for cells in selected state override', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "cells": {
    "regular": {
      "views": {
        "base": [{"id": "poster", "subType": "Poster"}],
        "selected": {
          "poster": {}
        }
      }
    }
  }
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty poster object in selected state
        // Line 6: '          "poster": {}' - cursor at column 21 (inside the {})
        const position = new vscode.Position(6, 21);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          // Should provide SceneGraph fields based on subType 'Poster'
          expect(fieldNames.length).toBeGreaterThan(0);
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides row settings completions when completing property key in empty row object', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
        "rows": {
          "tabsContentMain": {}
        }
      }`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty row object (after opening brace of tabsContentMain)
        // Line 3 (0-indexed) = "    \"tabsContentMain\": {}"
        // Need to be inside the {} - around column 24
        const position = new vscode.Position(2, 24);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('rowType');
          expect(fieldNames).toContain('height');
          expect(fieldNames).toContain('focusSettings');
          expect(fieldNames).toContain('headerSettings');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides focusSettings completions when completing property key in empty focusSettings object', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
        "rows": {
          "tabsContentMain": {
            "focusSettings": {}
          }
        }
      }`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty focusSettings object
        // Content: "            \"focusSettings\": {}"
        // Need to be inside the {} - find the position after opening brace
        const focusSettingsLine = content.split('\n').findIndex(line => line.includes('focusSettings'));
        const lineContent = content.split('\n')[focusSettingsLine];
        const bracePos = lineContent.indexOf('{}') + 1;
        const position = new vscode.Position(focusSettingsLine, bracePos);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('horizAnimSettings');
          expect(fieldNames).toContain('canLongPress');
          expect(fieldNames).toContain('indicatorImageUri');
          expect(fieldNames).toContain('feedbackOffsets');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides headerSettings completions when completing property key in empty headerSettings object', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
        "rows": {
          "tabsContentMain": {
            "headerSettings": {}
          }
        }
      }`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty headerSettings object
        const headerSettingsLine = content.split('\n').findIndex(line => line.includes('headerSettings') && line.includes('{}'));
        const lineContent = content.split('\n')[headerSettingsLine];
        const bracePos = lineContent.indexOf('{}') + 1;
        const position = new vscode.Position(headerSettingsLine, bracePos);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('headerClass');
          expect(fieldNames).toContain('headerAppearance');
          expect(fieldNames).toContain('positionOffset');
          expect(fieldNames).toContain('height');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides focusSettings completions using the full JSON structure', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      // Use a JSON structure with empty focusSettings to test completion
      const content = `{
  "rows": {
    "tabsContentMain": {
      "rowType": "GridRow",
      "parentSectionName": "extras",
      "focusSettings": {}
    }
  }
}`;
      // Write file to disk first
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty focusSettings object
        // Line 5: '      "focusSettings": {}' - cursor at column 24 (inside the {})
        const position = new vscode.Position(5, 24);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          // Should provide focusSettings fields, not row fields
          expect(fieldNames).toContain('horizAnimSettings');
          expect(fieldNames).toContain('canLongPress');
          // Should not include row fields
          expect(fieldNames).not.toContain('rowType');
          expect(fieldNames).not.toContain('height');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides row completions when completing property key directly in row object (full JSON)', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      // Use the exact JSON structure - empty row object
      const content = `{
  "rows": {
    "tabsContentMain": {}
  }
}`;
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        // Position inside empty tabsContentMain object
        const tabsContentMainLine = content.split('\n').findIndex(line => line.includes('tabsContentMain') && line.includes('{}'));
        const lineContent = content.split('\n')[tabsContentMainLine];
        const bracePos = lineContent.indexOf('{}') + 1;
        const position = new vscode.Position(tabsContentMainLine, bracePos);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('rowType');
          expect(fieldNames).toContain('height');
          expect(fieldNames).toContain('focusSettings');
          expect(fieldNames).toContain('headerSettings');
          expect(fieldNames).toContain('cellSettingsKey');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides headerSettings completions when completing property key in empty headerSettings (full JSON)', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');

      const testPath = path.resolve(folder.uri.fsPath, 'tmp', 'app.config.json');
      await vscode.workspace.fs.createDirectory(path.resolve(folder.uri.fsPath, 'tmp') as any);
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      const content = `{
  "rows": {
    "tabsContentMain": {
      "headerSettings": {}
    }
  }
}`;
      await vscode.workspace.fs.writeFile(vscode.Uri.file(testPath), Buffer.from(content, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testPath));

      try {
        // Position inside empty headerSettings object
        const headerSettingsLine = content.split('\n').findIndex(line => line.includes('headerSettings') && line.includes('{}'));
        const lineContent = content.split('\n')[headerSettingsLine];
        const bracePos = lineContent.indexOf('{}') + 1;
        const position = new vscode.Position(headerSettingsLine, bracePos);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        expect(completions).toBeTruthy();
        if (Array.isArray(completions)) {
          const fieldNames = completions.map((c) => c.label);
          expect(fieldNames).toContain('headerClass');
          expect(fieldNames).toContain('headerAppearance');
          expect(fieldNames).toContain('positionOffset');
          expect(fieldNames).toContain('height');
          expect(fieldNames).toContain('labelOffset');
          expect(fieldNames).toContain('textColor');
          expect(fieldNames).toContain('fontKey');
          // Should not include row fields
          expect(fieldNames).not.toContain('rowType');
        }
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('does not provide completions for non-app.config.json files', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }

      const config = vscode.workspace.getConfiguration('vsc-hosanna-ui', folder);
      const originalPath = config.get('jsonFilePath');
      const testPath = `${folder.uri.fsPath}/tmp/other.json`;
      await config.update('jsonFilePath', testPath, vscode.ConfigurationTarget.Workspace);

      try {
        const content = `{
  "rows": [{}]
}`;
        const doc = await vscode.workspace.openTextDocument({
          uri: vscode.Uri.file(testPath),
          language: 'json',
          content,
        });

        // Pre-warm cache before calling provider
        await preWarmCache(doc);
        
        const position = new vscode.Position(2, 2);
        const completions = await provider.provideCompletionItems(
          doc,
          position,
          {} as any,
          {} as any
        );

        // Should return null for non-app.config.json files
        expect(completions).toBeNull();
      } finally {
        if (originalPath) {
          await config.update('jsonFilePath', originalPath, vscode.ConfigurationTarget.Workspace);
        }
      }
    });

    it('provides completions for app.config variant files under assets/meta', async () => {
      const provider = new AppConfigCompletionProvider();
      const folder = vscode.workspace.workspaceFolders![0];
      const filePath = path.resolve(folder.uri.fsPath, 'assets', 'meta', 'app.config.simulator.json');
      await vscode.workspace.fs.createDirectory(path.dirname(filePath) as any);
      await vscode.workspace.fs.writeFile(vscode.Uri.file(filePath), Buffer.from(`{
        "rows": {
          "hero": {
            ""
          }
        }
      }`, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
      const pos = doc.positionAt(doc.getText().indexOf('""') + 1);

      const completions = await provider.provideCompletionItems(
        doc,
        pos,
        {} as vscode.CancellationToken,
        {} as vscode.CompletionContext
      );

      expect(completions).toBeTruthy();
    });

    it('provides completions for a base app.config.json with more than 10,000 lines', async () => {
      const provider = new AppConfigCompletionProvider();
      const folder = vscode.workspace.workspaceFolders![0];
      const filePath = path.resolve(folder.uri.fsPath, 'assets', 'meta', 'app.config.json');
      const content = `{
${'\n'.repeat(10001)}  "rows": {
    "hero": {
      ""
    }
  }
}`;
      const doc = await vscode.workspace.openTextDocument({
        uri: vscode.Uri.file(filePath),
        language: 'json',
        content,
      });
      const pos = doc.positionAt(doc.getText().indexOf('""') + 1);

      const completions = await provider.provideCompletionItems(
        doc,
        pos,
        {} as vscode.CancellationToken,
        {} as vscode.CompletionContext
      );

      expect(completions).toBeTruthy();
      expect(Array.isArray(completions) && completions.length).toBeGreaterThan(0);
    });
  });
});
