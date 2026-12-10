import { describe, it, expect } from 'vitest';
import * as vscode from 'vscode';
import { GeneratedStructDefinitionProvider } from './GeneratedStructDefinitionProvider';

describe('GeneratedStructDefinitionProvider', () => {
  let provider: GeneratedStructDefinitionProvider;

  beforeEach(() => {
    provider = new GeneratedStructDefinitionProvider();
  });

  describe('provideDefinition', () => {
    it('returns undefined for any input', async () => {
      const document = {} as vscode.TextDocument;
      const position = new vscode.Position(0, 0);
      const token = {} as vscode.CancellationToken;

      const result = await provider.provideDefinition(document, position, token);

      expect(result).toBeUndefined();
    });

    it('always returns undefined regardless of parameters', async () => {
      const document = {
        languageId: 'typescript',
        getText: () => 'some code',
        fileName: '/test.ts'
      } as any;
      const position = new vscode.Position(10, 5);
      const token = { isCancellationRequested: false } as vscode.CancellationToken;

      const result = await provider.provideDefinition(document, position, token);

      expect(result).toBeUndefined();
    });
  });
});
