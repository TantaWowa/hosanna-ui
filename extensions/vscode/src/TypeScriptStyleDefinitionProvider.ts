import * as vscode from 'vscode';
import { StyleSupport } from './styleSupport';
import { extractStringLiteralsFromExpression, findStringLiteralAtPosition } from './lib/expressionStringExtractor';

export class TypeScriptStyleDefinitionProvider implements vscode.DefinitionProvider {
	private styleSupport: StyleSupport;

	constructor(styleSupport: StyleSupport) {
		this.styleSupport = styleSupport;
	}

	private getTextInRange(document: vscode.TextDocument, range: vscode.Range): string {
		const full = document.getText();
		const start = document.offsetAt(range.start);
		const end = document.offsetAt((range as any).end ?? range.start);
		return full.slice(start, end);
	}

	public provideDefinition(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): vscode.ProviderResult<vscode.Definition> {
		const line = document.lineAt(position.line).text;

		// Pattern 1: Function or method calls like styleKey("path"), xxxStyleKey("path"), or .styleKey("path") or template literals
		const funcRange = document.getWordRangeAtPosition(position, /(?:\.\s*)?(\w*StyleKey|styleKey)\s*\(\s*([`"'"])([^`"'"]*)\2\s*\)/);
		if (funcRange) {
			const text = this.getTextInRange(document, funcRange);
			const match = text.match(/(?:\.\s*)?(\w*StyleKey|styleKey)\s*\(\s*([`"'"])([^`"'"]*)\2\s*\)/);
			if (match && match[3]) { // match[3] is the argument, match[1] is the function name, match[2] is quote type
				let path = match[3];
				const quoteType = match[2];

				// Handle template literals: extract static prefix before ${...} if present
				if (quoteType === '`') {
					const firstInterpolation = path.indexOf('${');
					if (firstInterpolation >= 0) {
						path = path.substring(0, firstInterpolation);
					}
				}

				const location = this.styleSupport.getDefinitionLocation(document.uri, path);
				if (location) {
					return location;
				}
			}
			return undefined;
		}

		// Pattern 1b: getStyle(<'generic'>?) ("path") calls or template literals
		const getStyleRange = document.getWordRangeAtPosition(position, /(?:\.\s*)?getStyle\s*(?:<[^>]*>)?\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
		if (getStyleRange) {
			const text = this.getTextInRange(document, getStyleRange);
			const match = text.match(/(?:\.\s*)?getStyle\s*(?:<[^>]*>)?\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
			let path = match?.[2];
			const quoteType = match?.[1];
			if (path) {
				// Handle template literals: extract static prefix before ${...} if present
				if (quoteType === '`') {
					const firstInterpolation = path.indexOf('${');
					if (firstInterpolation >= 0) {
						path = path.substring(0, firstInterpolation);
					}
				}
				const location = this.styleSupport.getDefinitionLocation(document.uri, path);
				if (location) { return location; }
			}
			return undefined;
		}

		// Pattern 1c: translate/getTranslation("key.path") or this.translate('{{locale.key.path}}') or this.translate('{{key.path}}') or template literals
		// Handle both regular strings and template literals, and {{key}} patterns anywhere in the string
		const trRange = document.getWordRangeAtPosition(position, /(?:this\.|\.\s*)?(translate|getTranslation)\s*\(\s*([`"'"])([^`"'"]*)\2\s*\)/);
		if (trRange) {
			const text = this.getTextInRange(document, trRange);
			const match = text.match(/(?:this\.|\.\s*)?(translate|getTranslation)\s*\(\s*([`"'"])([^`"'"]*)\2\s*\)/);
			const arg = match?.[3];
			const quoteType = match?.[2];
			if (arg) {
				// Find the {{...}} pattern containing the cursor position
				const matchStart = text.indexOf(match?.[0] ?? '');
				const argStartInMatch = (match?.[0] ?? '').indexOf(arg);
				const argStartOffset = document.offsetAt(trRange.start) + matchStart + argStartInMatch;
				const cursorOffsetInArg = document.offsetAt(position) - argStartOffset;

				// Helper to find {{...}} pattern
				const findBracePattern = (text: string, cursorOffset: number): { start: number; end: number; key: string; isComplete: boolean } | null => {
					let braceStart = -1;
					for (let i = Math.min(cursorOffset, text.length - 1); i >= 1; i--) {
						if (text[i - 1] === '{' && text[i] === '{') {
							braceStart = i - 1;
							break;
						}
					}
					if (braceStart === -1) {
						return null;
					}

					let braceEnd = -1;
					for (let i = Math.max(cursorOffset, braceStart + 2); i < text.length - 1; i++) {
						if (text[i] === '}' && text[i + 1] === '}') {
							braceEnd = i + 2;
							break;
						}
					}

					// Extract key: if }} found, extract full key; otherwise extract up to cursor
					let key: string;
					const isComplete = braceEnd !== -1;
					if (isComplete) {
						// Complete pattern: extract full key
						key = text.substring(braceStart + 2, braceEnd - 2);
					} else {
						// Incomplete pattern: extract up to cursor
						braceEnd = Math.min(cursorOffset, text.length);
						key = text.substring(braceStart + 2, cursorOffset);
					}
					return { start: braceStart, end: braceEnd, key, isComplete };
				};

				// Check if cursor is inside a {{...}} pattern anywhere in the string
				// For template literals, we need to handle ${...} interpolations
				let searchText = arg;
				let searchCursorOffset = cursorOffsetInArg;

				if (quoteType === '`') {
					const firstInterpolation = arg.indexOf('${');
					if (firstInterpolation >= 0) {
						// Always stop at ${ for template literals - extract only static part
						searchText = arg.substring(0, firstInterpolation);
						// Use cursor position if before ${, otherwise use end of static part
						searchCursorOffset = cursorOffsetInArg < firstInterpolation ? cursorOffsetInArg : searchText.length;
					}
					// If no ${, search in full arg
				}

				const bracePattern = findBracePattern(searchText, searchCursorOffset);
				if (bracePattern) {
					let localeKey = bracePattern.key;
					if (!bracePattern.isComplete) {
						localeKey = localeKey.replace(/\.$/, ''); // Remove trailing dot only if incomplete
					}
					if (localeKey.startsWith('locale.')) {
						localeKey = localeKey.substring('locale.'.length);
					}
					const path = `translations.en.${localeKey}`;
					const location = this.styleSupport.getDefinitionLocation(document.uri, path);
					if (location) { return location; }
				} else {
					// Regular translate pattern (no {{}})
					const path = `translations.en.${arg}`;
					const location = this.styleSupport.getDefinitionLocation(document.uri, path);
					if (location) { return location; }
				}
			}
			return undefined;
		}

		// Pattern 1c2: appConfig.translate("key.path") or this.appConfig.translate('{{locale.key.path}}') or template literals
		const appConfigTrRange = document.getWordRangeAtPosition(position, /(?:this\.|\.\s*)?appConfig\s*\.\s*translate\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
		if (appConfigTrRange) {
			const text = this.getTextInRange(document, appConfigTrRange);
			const match = text.match(/(?:this\.|\.\s*)?appConfig\s*\.\s*translate\s*\(\s*([`"'"])([^`"'"]*)\1\s*\)/);
			const arg = match?.[2];
			const quoteType = match?.[1];
			if (arg) {
				// Handle template literals: extract static prefix before ${...}
				if (quoteType === '`') {
					const firstInterpolation = arg.indexOf('${');
					let staticPart = arg;
					if (firstInterpolation >= 0) {
						staticPart = arg.substring(0, firstInterpolation);
					}

					// Remove closing }} if present
					staticPart = staticPart.replace(/}}$/, '');
					// Remove trailing dot if present (common in template literals like `{{locale.X.${var}}}`)
					staticPart = staticPart.replace(/\.$/, '');

					if (staticPart.startsWith('{{locale.')) {
						const localeKey = staticPart.substring('{{locale.'.length);
						const path = `translations.en.${localeKey}`;
						const location = this.styleSupport.getDefinitionLocation(document.uri, path);
						if (location) { return location; }
					} else if (staticPart.startsWith('{{')) {
						const localeKey = staticPart.substring('{{'.length);
						const path = `translations.en.${localeKey}`;
						const location = this.styleSupport.getDefinitionLocation(document.uri, path);
						if (location) { return location; }
					}
				} else {
					// Check if it's the {{...}} pattern (regular strings)
					if (arg.startsWith('{{') && arg.endsWith('}}')) {
						let localeKey: string;
						if (arg.startsWith('{{locale.')) {
							// Pattern: {{locale.X}}
							localeKey = arg.substring('{{locale.'.length, arg.length - 2);
						} else {
							// Pattern: {{X}}
							localeKey = arg.substring('{{'.length, arg.length - 2);
						}
						const path = `translations.en.${localeKey}`;
						const location = this.styleSupport.getDefinitionLocation(document.uri, path);
						if (location) { return location; }
					} else {
						// Regular translate pattern
						const path = `translations.en.${arg}`;
						const location = this.styleSupport.getDefinitionLocation(document.uri, path);
						if (location) { return location; }
					}
				}
			}
			return undefined;
		}

		// Pattern 1d: this.appConfig.get('key.path') or this.appConfig.get<string>('key.path') or template literals
		// Use same approach as translate - check if we're inside a quoted string and if text before matches pattern
		const appConfigGetQuoteRange = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/);
		if (appConfigGetQuoteRange) {
			const line = document.lineAt(position.line).text;
			const before = line.substring(0, appConfigGetQuoteRange.start.character);
			const text = this.getTextInRange(document, appConfigGetQuoteRange);
			const quoteType = text.charAt(0);
			let arg = text.substring(1, text.length - 1); // Remove quotes

			// Check if this is appConfig.get(...)
			if (/(?:this\.|\.\s*)?appConfig\s*\.\s*get\s*(?:<[^>]*>)?\s*\(\s*/.test(before)) {
				// Handle template literals: extract static prefix before ${...} if present
				if (quoteType === '`') {
					const firstInterpolation = arg.indexOf('${');
					if (firstInterpolation >= 0) {
						arg = arg.substring(0, firstInterpolation);
					}
				}

				// Find the {{...}} pattern containing the cursor position
				const argStartOffset = document.offsetAt(appConfigGetQuoteRange.start) + 1;
				const cursorOffsetInArg = document.offsetAt(position) - argStartOffset;

				// Helper to find {{...}} pattern (same as translate)
				const findBracePattern = (text: string, cursorOffset: number): { start: number; end: number; key: string; isComplete: boolean } | null => {
					let braceStart = -1;
					for (let i = Math.min(cursorOffset, text.length - 1); i >= 1; i--) {
						if (text[i - 1] === '{' && text[i] === '{') {
							braceStart = i - 1;
							break;
						}
					}
					if (braceStart === -1) {
						return null;
					}

					let braceEnd = -1;
					for (let i = Math.max(cursorOffset, braceStart + 2); i < text.length - 1; i++) {
						if (text[i] === '}' && text[i + 1] === '}') {
							braceEnd = i + 2;
							break;
						}
					}

					let key: string;
					const isComplete = braceEnd !== -1;
					if (isComplete) {
						key = text.substring(braceStart + 2, braceEnd - 2);
					} else {
						braceEnd = Math.min(cursorOffset, text.length);
						key = text.substring(braceStart + 2, cursorOffset);
					}
					return { start: braceStart, end: braceEnd, key, isComplete };
				};

				// Check if cursor is inside a {{...}} pattern anywhere in the string
				const bracePattern = findBracePattern(arg, cursorOffsetInArg);
				if (bracePattern) {
					// Extract key from {{...}} pattern
					let configKey = bracePattern.key;
					if (!bracePattern.isComplete) {
						configKey = configKey.replace(/\.$/, ''); // Remove trailing dot only if incomplete
					}
					// Remove locale. prefix if present (though appConfig.get shouldn't use locale)
					if (configKey.startsWith('locale.')) {
						configKey = configKey.substring('locale.'.length);
					}
					const location = this.styleSupport.getDefinitionLocation(document.uri, configKey);
					if (location) { return location; }
				} else {
					// Regular appConfig.get pattern (no {{}}) - check for locale.* special pattern
					if (arg.startsWith('locale.')) {
						// locale.* is a special keyword that translates to translations.{currentLocale}.*
						// For now, we use 'en' as the current locale (matching translate() behavior)
						const translationPath = `translations.en.${arg.substring('locale.'.length)}`;
						const location = this.styleSupport.getDefinitionLocation(document.uri, translationPath);
						if (location) { return location; }
					}
					// Try multiple prefixes for regular config keys
					let location = this.styleSupport.getDefinitionLocation(document.uri, arg);
					if (!location) {
						location = this.styleSupport.getDefinitionLocation(document.uri, `config.${arg}`);
					}
					if (!location) {
						location = this.styleSupport.getDefinitionLocation(document.uri, `app.${arg}`);
					}
					if (location) { return location; }
				}
			}
		}

		// Pattern 2: String literal or template literal after recognized properties or with ~ prefix in recognized properties
		// First check if we're in a ternary/||/?? expression
		const exprLiteral = findStringLiteralAtPosition(document, position);
		if (exprLiteral) {
			// We're in an expression, try to resolve the string literal
			const value = exprLiteral.value;
			const hasTilde = value.startsWith('~');
			const path = hasTilde ? value.substring(1) : value;
			const location = this.styleSupport.getDefinitionLocation(document.uri, path);
			if (location) {
				return location;
			}
		}

		const wordRange = document.getWordRangeAtPosition(position, /([`"'"])([^`"'"]*)\1/);
		if (wordRange) {
			const text = this.getTextInRange(document, wordRange);
			const quoteType = text.charAt(0);
			let value: string;

			// Handle template literals: extract static prefix before ${...} if present
			if (quoteType === '`') {
				value = text.substring(1, text.length - 1); // remove backticks
				const firstInterpolation = value.indexOf('${');
				if (firstInterpolation >= 0) {
					value = value.substring(0, firstInterpolation);
				}
			} else {
				value = text.substring(1, text.length - 1); // remove quotes
			}

			const preText = line.substring(0, wordRange.start.character);

			// Recognized property names that can hold style paths (heuristic)
			const isRecognizedPropValue = /\b([A-Za-z_]\w*(?:StyleKey|FontKey)|styleKey|fontKey|color|[A-Za-z_]\w*Color)\s*:\s*$/.test(preText.trim());
			const isStyleKeyValue = /\b(\w*StyleKey|styleKey|fontKey|\w*FontKey)\s*:\s*$/.test(preText.trim());
			const hasTilde = value.startsWith('~');

			if (isStyleKeyValue || (hasTilde && isRecognizedPropValue)) {
				const path = hasTilde ? value.substring(1) : value;
				const location = this.styleSupport.getDefinitionLocation(document.uri, path);
				if (location) {
					return location;
				}
			}
			return undefined;
		}

		return undefined;
	}
}