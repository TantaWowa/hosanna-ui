import * as vscode from 'vscode';

export type StringLiteralInfo = {
	range: vscode.Range;
	value: string;
	quoteType: string; // ' or " or `
};

/**
 * Extracts string literals from expressions containing ternary (? :), logical OR (||), or nullish coalescing (??) operators.
 * Returns information about all string literals found in the expression containing the cursor position.
 */
export function extractStringLiteralsFromExpression(
	document: vscode.TextDocument,
	position: vscode.Position
): StringLiteralInfo[] | undefined {
	const cursorOffset = document.offsetAt(position);
	const line = document.lineAt(position.line).text;

	// First, check if we're inside a string literal
	const quoteRange = document.getWordRangeAtPosition(position, /["'`][^"'`]*/);
	if (!quoteRange) {
		return undefined;
	}

	// Get the text before the quote to check for styleKey/fontKey patterns
	// Look backwards from the quote to find styleKey: even if there's other text in between
	const beforeQuote = line.substring(0, quoteRange.start.character);

	// Find the last occurrence of styleKey: or fontKey: before the quote
	// This handles cases like "styleKey: condition ? 'value'" where there's text between styleKey: and the quote
	let styleKeyMatch: RegExpMatchArray | null = null;
	let styleKeyIndex = -1;

	// Search backwards for styleKey/fontKey pattern
	const styleKeyPattern = /\b\w*(?:[sS]tyleKey|[fF]ontKey)\s*:\s*/g;
	let match;
	while ((match = styleKeyPattern.exec(beforeQuote)) !== null) {
		styleKeyMatch = match;
		styleKeyIndex = match.index;
	}

	if (!styleKeyMatch || styleKeyIndex === -1) {
		return undefined;
	}

	// Find where the expression starts (after "styleKey: ")
	const exprStartOffset = document.offsetAt(new vscode.Position(position.line, styleKeyIndex + styleKeyMatch[0].length));

	// Get text from expression start to end of line (or until comma/semicolon/closing brace)
	// We need to handle multi-line expressions, so we'll scan forward until we find the end
	const fullText = document.getText();
	const exprStart = exprStartOffset;

	// Find the end of the expression by looking for comma, semicolon, or closing brace/paren
	// But we need to be careful about nested structures
	let exprEnd = exprStart;
	let parenDepth = 0;
	let braceDepth = 0;
	let bracketDepth = 0;
	let inString = false;
	let stringChar = '';
	let exprIdx = exprStart;

	while (exprIdx < fullText.length) {
		const char = fullText[exprIdx];
		const nextChar = exprIdx + 1 < fullText.length ? fullText[exprIdx + 1] : '';

		if (!inString) {
			if (char === '"' || char === "'" || char === '`') {
				inString = true;
				stringChar = char;
			} else if (char === '(') {
				parenDepth++;
			} else if (char === ')') {
				parenDepth--;
			} else if (char === '{') {
				braceDepth++;
			} else if (char === '}') {
				braceDepth--;
			} else if (char === '[') {
				bracketDepth++;
			} else if (char === ']') {
				bracketDepth--;
			} else if ((char === ',' || char === ';' || char === '}') && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
				// End of expression
				exprEnd = exprIdx;
				break;
			}
		} else {
			// Inside string
			if (char === '\\' && nextChar === stringChar) {
				exprIdx++; // Skip escaped quote
			} else if (char === stringChar) {
				inString = false;
				stringChar = '';
			}
		}
		exprIdx++;
	}

	if (exprEnd === exprStart) {
		exprEnd = fullText.length; // Use end of document if no delimiter found
	}

	const exprText = fullText.substring(exprStart, exprEnd);

	// Check if this looks like a ternary/||/?? expression
	const hasTernary = /[?]\s*[^:]*[:]/.test(exprText);
	const hasLogicalOr = /\|\|/.test(exprText);
	const hasNullishCoalescing = /\?\?/.test(exprText);

	if (!hasTernary && !hasLogicalOr && !hasNullishCoalescing) {
		// Simple string literal, not an expression
		return undefined;
	}

	// Extract all string literals from the expression
	const stringLiterals: StringLiteralInfo[] = [];

	// Parse string literals manually to handle escaped quotes correctly
	let strIdx = 0;
	while (strIdx < exprText.length) {
		const char = exprText[strIdx];

		if (char === '"' || char === "'" || char === '`') {
			const quoteType = char;
			const startOffset = exprStart + strIdx;
			let j = strIdx + 1;
			let value = '';

			if (quoteType === '`') {
				// Template literal - find closing backtick
				while (j < exprText.length) {
					if (exprText[j] === '`') {
						// Found closing backtick
						value = exprText.substring(strIdx + 1, j);
						// Extract static part before ${...}
						const firstInterpolation = value.indexOf('${');
						if (firstInterpolation >= 0) {
							value = value.substring(0, firstInterpolation);
						}
						break;
					} else if (exprText[j] === '\\' && j + 1 < exprText.length) {
						j += 2; // Skip escaped character
					} else {
						j++;
					}
				}
			} else {
				// Regular string - find closing quote
				while (j < exprText.length) {
					if (exprText[j] === '\\' && j + 1 < exprText.length) {
						// Escaped character
						value += exprText.substring(j, j + 2);
						j += 2;
					} else if (exprText[j] === quoteType) {
						// Found closing quote
						break;
					} else {
						value += exprText[j];
						j++;
					}
				}
			}

			if (j < exprText.length) {
				// Successfully found a string literal
				const matchStart = strIdx;
				const matchEnd = j + 1; // Include closing quote

				const startPos = document.positionAt(exprStart + matchStart);
				const endPos = document.positionAt(exprStart + matchEnd);

				const stringStartOffset = exprStart + matchStart;
				const stringEndOffset = exprStart + matchEnd;

				// Avoid duplicates
				const alreadyAdded = stringLiterals.some(s =>
					s.range.start.line === startPos.line &&
					s.range.start.character === startPos.character &&
					s.range.end.line === endPos.line &&
					s.range.end.character === endPos.character
				);

				if (!alreadyAdded) {
					stringLiterals.push({
						range: new vscode.Range(startPos, endPos),
						value: value,
						quoteType: quoteType
					});
				}

				strIdx = j + 1; // Continue after the closing quote
			} else {
				// No closing quote found, skip this character
				strIdx++;
			}
		} else {
			strIdx++;
		}
	}

	return stringLiterals.length > 0 ? stringLiterals : undefined;
}

/**
 * Finds the string literal containing the cursor position from an expression.
 * Returns the string literal info if found, or undefined.
 */
export function findStringLiteralAtPosition(
	document: vscode.TextDocument,
	position: vscode.Position
): StringLiteralInfo | undefined {
	const literals = extractStringLiteralsFromExpression(document, position);
	if (!literals || literals.length === 0) {
		return undefined;
	}

	// Find the literal containing the cursor
	const cursorOffset = document.offsetAt(position);
	for (const literal of literals) {
		const startOffset = document.offsetAt(literal.range.start);
		const endOffset = document.offsetAt(literal.range.end);

		// Include the closing quote in the range check
		if (cursorOffset >= startOffset && cursorOffset <= endOffset) {
			return literal;
		}
	}

	// If cursor is not exactly in a literal, return the first one (fallback)
	return literals[0];
}

