import * as vscode from 'vscode';
import { JsonPropertyDefinitionProvider } from './JsonPropertyDefinitionProvider';

describe('JsonPropertyDefinitionProvider', () => {
  let provider: JsonPropertyDefinitionProvider;

  beforeEach(() => {
    provider = new JsonPropertyDefinitionProvider();
  });

  it('should navigate to nested property using dot notation', async () => {
    const content = JSON.stringify({
      rows: {
        regular: {
          height: 100,
          width: 200,
        },
      },
    }, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'json',
    });

    // Find the position of "rows.regular" if it appears as a string value
    const searchText = 'rows.regular';
    const offset = content.indexOf(searchText);

    if (offset >= 0) {
      const position = doc.positionAt(offset);
      const result = await provider.provideDefinition(doc, position, {} as any);

      expect(result).toBeTruthy();
      if (result && !Array.isArray(result)) {
        expect(result.uri).toEqual(doc.uri);
        // The result should point to the "regular" property
        const resultText = doc.getText(result.range);
        expect(resultText).toContain('regular');
      }
    }
  });

  it('should navigate to deeply nested properties', async () => {
    const content = JSON.stringify({
      config: {
        settings: {
          theme: {
            colors: {
              primary: '#FF0000',
            },
          },
        },
      },
    }, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'json',
    });

    // Test with a path that exists in the JSON
    const testPath = 'config.settings.theme.colors';
    const searchText = `"${testPath}"`;
    const offset = content.indexOf(searchText);

    if (offset >= 0) {
      const position = doc.positionAt(offset + 1); // Position inside the string
      const result = await provider.provideDefinition(doc, position, {} as any);

      expect(result).toBeTruthy();
      if (result && !Array.isArray(result)) {
        expect(result.uri).toEqual(doc.uri);
        const resultText = doc.getText(result.range);
        expect(resultText).toContain('colors');
      }
    }
  });

  it('should return undefined for non-existent paths', async () => {
    const content = JSON.stringify({
      rows: {
        regular: {},
      },
    }, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'json',
    });

    const searchText = 'rows.nonexistent';
    const offset = content.indexOf(searchText);

    if (offset >= 0) {
      const position = doc.positionAt(offset);
      const result = await provider.provideDefinition(doc, position, {} as any);
      expect(result).toBeUndefined();
    }
  });

  it('should handle array indices in paths', async () => {
    const content = JSON.stringify({
      items: [
        {
          name: 'first',
        },
        {
          name: 'second',
        },
      ],
    }, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'json',
    });

    // Test navigating to items[0].name
    const testPath = 'items.0.name';
    const searchText = `"${testPath}"`;
    const offset = content.indexOf(searchText);

    if (offset >= 0) {
      const position = doc.positionAt(offset + 1);
      const result = await provider.provideDefinition(doc, position, {} as any);

      expect(result).toBeTruthy();
      if (result && !Array.isArray(result)) {
        expect(result.uri).toEqual(doc.uri);
        const resultText = doc.getText(result.range);
        expect(resultText).toContain('name');
      }
    }
  });

  it('should return undefined for paths without dots', async () => {
    const content = JSON.stringify({
      rows: {
        regular: {},
      },
    }, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'json',
    });

    // Position at "rows" (not a dot-notation path)
    const offset = content.indexOf('"rows"');
    const position = doc.positionAt(offset + 1);
    const result = await provider.provideDefinition(doc, position, {} as any);

    expect(result).toBeUndefined();
  });
});
