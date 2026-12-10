import * as vscode from 'vscode';
import { JsonPropertySymbolProvider } from './JsonPropertySymbolProvider';
import { jsonParseCache } from './lib/jsonParseCache';

describe('JsonPropertySymbolProvider', () => {
  let provider: JsonPropertySymbolProvider;

  beforeEach(() => {
    provider = new JsonPropertySymbolProvider();
  });

  afterEach(() => {
    jsonParseCache.clearAll();
  });

  it('returns symbols with dotted path names like cells.regular', async () => {
    const content = JSON.stringify(
      {
        cells: {
          regular: { height: 100 },
          focused: { height: 110 },
        },
      },
      null,
      2
    );

    const doc = await vscode.workspace.openTextDocument({ content, language: 'json' });
    await jsonParseCache.getOrParseAsync(doc);

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    expect(Array.isArray(symbols)).toBe(true);
    const names = symbols.map((s) => s.name);
    expect(names).toContain('cells');
    expect(names).toContain('cells.regular');
    expect(names).toContain('cells.focused');
  });

  it('returns symbols for controls.button.default style paths', async () => {
    const content = JSON.stringify(
      {
        controls: {
          button: {
            default: { color: '#fff' },
            primary: { color: '#000' },
          },
        },
      },
      null,
      2
    );

    const doc = await vscode.workspace.openTextDocument({ content, language: 'json' });
    await jsonParseCache.getOrParseAsync(doc);

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    const names = symbols.map((s) => s.name);
    expect(names).toContain('controls');
    expect(names).toContain('controls.button');
    expect(names).toContain('controls.button.default');
    expect(names).toContain('controls.button.primary');
  });

  it('returns symbols when cache is cold (uses getOrParseAsync fallback)', async () => {
    const content = JSON.stringify(
      {
        rows: { regular: {}, header: {} },
      },
      null,
      2
    );

    const doc = await vscode.workspace.openTextDocument({ content, language: 'json' });
    // Do NOT pre-warm cache - simulate "Go to Symbol" on freshly opened file
    jsonParseCache.clearAll();

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    expect(Array.isArray(symbols)).toBe(true);
    const names = symbols.map((s) => s.name);
    expect(names).toContain('rows');
    expect(names).toContain('rows.regular');
    expect(names).toContain('rows.header');
  });

  it('returns empty array for invalid JSON', async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: '{ invalid json',
      language: 'json',
    });

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    expect(symbols).toEqual([]);
  });

  it('returns symbols for jsonc documents', async () => {
    const content = `{
      "cells": {
        "regular": { "height": 100 }
      }
    }`;

    const doc = await vscode.workspace.openTextDocument({ content, language: 'jsonc' });
    await jsonParseCache.getOrParseAsync(doc);

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    const names = symbols.map((s) => s.name);
    expect(names).toContain('cells');
    expect(names).toContain('cells.regular');
  });

  it('returns a useful bounded list instead of no symbols when the symbol limit is exceeded', async () => {
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance');
    await config.update('maxSymbolsForDocumentSymbols', 3, vscode.ConfigurationTarget.Workspace);

    try {
      const doc = await vscode.workspace.openTextDocument({
        content: JSON.stringify({ theme: {}, app: {}, game: {}, rows: {}, cells: {} }, null, 2),
        language: 'json',
      });

      const symbols = await provider.provideDocumentSymbols(doc, {} as any);

      expect(symbols.map((symbol) => symbol.name)).toEqual(['theme', 'app', 'game']);
    } finally {
      await config.update('maxSymbolsForDocumentSymbols', undefined, vscode.ConfigurationTarget.Workspace);
    }
  });

  it('returns symbols for JSON documents with more than 10,000 lines', async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: `{\n${'\n'.repeat(10001)}  "theme": { "colors": {} }\n}`,
      language: 'json',
    });

    const symbols = await provider.provideDocumentSymbols(doc, {} as any);

    expect(symbols.map((symbol) => symbol.name)).toContain('theme');
  });
});
