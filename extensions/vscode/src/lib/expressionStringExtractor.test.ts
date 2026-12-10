import * as vscode from 'vscode';
import { describe, it, expect } from 'vitest';
import { extractStringLiteralsFromExpression, findStringLiteralAtPosition } from './expressionStringExtractor';

describe('expressionStringExtractor', () => {
	describe('extractStringLiteralsFromExpression', () => {
		it('extracts string literals from ternary expression', async () => {
			const content = `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.checkbox',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			// Position in first string
			const idx1 = content.indexOf("'controls.Label.checkbox2'");
			const pos1 = doc.positionAt(idx1 + 10);
			const literals1 = extractStringLiteralsFromExpression(doc, pos1);

			expect(literals1).toBeDefined();
			expect(literals1!.length).toBe(2);
			expect(literals1!.some(l => l.value === 'controls.Label.checkbox2')).toBe(true);
			expect(literals1!.some(l => l.value === 'controls.Label.checkbox')).toBe(true);

			// Position in second string
			const idx2 = content.indexOf("'controls.Label.checkbox'");
			const pos2 = doc.positionAt(idx2 + 10);
			const literals2 = extractStringLiteralsFromExpression(doc, pos2);

			expect(literals2).toBeDefined();
			expect(literals2!.length).toBe(2);
		});

		it('extracts string literals from logical OR expression', async () => {
			const content = `labelStyleKey: someValue || 'fallbackStyleKey',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'fallbackStyleKey'");
			const pos = doc.positionAt(idx + 5);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(1);
			expect(literals![0].value).toBe('fallbackStyleKey');
		});

		it('extracts string literals from nullish coalescing expression', async () => {
			const content = `labelStyleKey: someValue ?? 'defaultStyleKey',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'defaultStyleKey'");
			const pos = doc.positionAt(idx + 5);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(1);
			expect(literals![0].value).toBe('defaultStyleKey');
		});

		it('extracts string literals from nested ternary expression', async () => {
			const content = `labelStyleKey: a ? (b ? 'key1' : 'key2') : 'key3',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'key1'");
			const pos = doc.positionAt(idx + 2);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(3);
			expect(literals!.some(l => l.value === 'key1')).toBe(true);
			expect(literals!.some(l => l.value === 'key2')).toBe(true);
			expect(literals!.some(l => l.value === 'key3')).toBe(true);
		});

		it('extracts string literals from multiple operators', async () => {
			const content = `labelStyleKey: a || b ?? 'fallback',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'fallback'");
			const pos = doc.positionAt(idx + 3);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(1);
			expect(literals![0].value).toBe('fallback');
		});

		it('handles double quotes', async () => {
			const content = `labelStyleKey: condition ? "key1" : "key2",`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf('"key1"');
			const pos = doc.positionAt(idx + 2);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(2);
			expect(literals!.some(l => l.value === 'key1' && l.quoteType === '"')).toBe(true);
			expect(literals!.some(l => l.value === 'key2' && l.quoteType === '"')).toBe(true);
		});

		it('handles template literals', async () => {
			const content = `labelStyleKey: condition ? \`key1\` : \`key2\`,`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf('`key1`');
			const pos = doc.positionAt(idx + 2);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(2);
			expect(literals!.some(l => l.value === 'key1' && l.quoteType === '`')).toBe(true);
			expect(literals!.some(l => l.value === 'key2' && l.quoteType === '`')).toBe(true);
		});

		it('handles template literals with interpolations', async () => {
			const content = `labelStyleKey: condition ? \`key1.\${var}\` : 'key2',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf('`key1.');
			const pos = doc.positionAt(idx + 3);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeDefined();
			expect(literals!.length).toBe(2);
			const templateLiteral = literals!.find(l => l.quoteType === '`');
			expect(templateLiteral).toBeDefined();
			expect(templateLiteral!.value).toBe('key1.'); // Only static part before ${
		});

		it('returns undefined for simple string literal (not in expression)', async () => {
			const content = `labelStyleKey: 'controls.Label.checkbox',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'controls.Label.checkbox'");
			const pos = doc.positionAt(idx + 10);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeUndefined();
		});

		it('returns undefined when not in styleKey context', async () => {
			const content = `someOtherProp: condition ? 'value1' : 'value2',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'value1'");
			const pos = doc.positionAt(idx + 3);
			const literals = extractStringLiteralsFromExpression(doc, pos);

			expect(literals).toBeUndefined();
		});
	});

	describe('findStringLiteralAtPosition', () => {
		it('finds the string literal containing the cursor in ternary', async () => {
			const content = `labelStyleKey: condition ? 'key1' : 'key2',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			// Position in first string
			const idx1 = content.indexOf("'key1'");
			const pos1 = doc.positionAt(idx1 + 3);
			const literal1 = findStringLiteralAtPosition(doc, pos1);

			expect(literal1).toBeDefined();
			expect(literal1!.value).toBe('key1');

			// Position in second string
			const idx2 = content.indexOf("'key2'");
			const pos2 = doc.positionAt(idx2 + 3);
			const literal2 = findStringLiteralAtPosition(doc, pos2);

			expect(literal2).toBeDefined();
			expect(literal2!.value).toBe('key2');
		});

		it('returns undefined when not in expression', async () => {
			const content = `labelStyleKey: 'simple',`;
			const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });

			const idx = content.indexOf("'simple'");
			const pos = doc.positionAt(idx + 3);
			const literal = findStringLiteralAtPosition(doc, pos);

			expect(literal).toBeUndefined();
		});
	});
});

