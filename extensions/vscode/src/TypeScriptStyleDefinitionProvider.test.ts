import * as vscode from 'vscode';
import { TypeScriptStyleDefinitionProvider } from './TypeScriptStyleDefinitionProvider';
import { StyleSupport } from './styleSupport';

class FakeStyleSupport implements Partial<StyleSupport> {
	public lastArgs: { uri: vscode.Uri; path: string } | undefined;
	private locationToReturn: vscode.Location | undefined;

	setLocationToReturn(location: vscode.Location | undefined) {
		this.locationToReturn = location;
	}

	getDefinitionLocation(documentUri: vscode.Uri, path: string): vscode.Location | undefined {
		this.lastArgs = { uri: documentUri, path };
		return this.locationToReturn;
	}
}

describe('TypeScriptStyleDefinitionProvider', () => {
	it('resolves styleKey property in TS object literal', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'Button({',
			"  id: 'button2',",
			"  styleKey: 'controls.Button.testButton',",
			'});',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('controls.Button.testButton');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('controls.Button.testButton');
	});

	it('resolves fontStyleKey property in TS object literal', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'Label({',
			"  text: 'fontStyleKey 1',",
			"  fontStyleKey: 'theme.fonts.text-regular-24',",
			'});',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('theme.fonts.text-regular-24');
		const pos = doc.positionAt(idx + 3);

		fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('theme.fonts.text-regular-24');
	});

	it('resolves tilde references within recognized properties', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'const buttonStyle = {',
			'  normal: {',
			"    color: '~theme.colors.white',",
			"    titleFontKey: '~theme.fonts.text-bold-20',",
			'  },',
			'};',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf("~theme.colors.white");
		const pos = doc.positionAt(idx + 2);

		fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('theme.colors.white');
	});

	it('does not resolve non-style strings or unrecognized properties', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'const label = {',
			"  foo: 'abc ~theme.colors.white',",
			'};'
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('~theme.colors.white');
		const pos = doc.positionAt(idx + 1);

		fake.setLocationToReturn(undefined);
		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeUndefined();
		expect(fake.lastArgs).toBeUndefined();
	});

	it('resolves appConfig.translate("{{locale.app.home.title}}")', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const t = this.appConfig.translate('{{locale.app.home.title}}')`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('{{locale.app.home.title}}');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('translations.en.app.home.title');
	});

	it('resolves appConfig.translate("{{app.home.title}}")', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const t = appConfig.translate('{{app.home.title}}')`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('{{app.home.title}}');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('translations.en.app.home.title');
	});

	it('resolves template literal this.translate(`{{locale.app.home.title}}`)', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const t = this.translate(\`{{locale.app.home.title}}\`)`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('{{locale.app.home.title}}');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('translations.en.app.home.title');
	});

	it('resolves template literal with interpolation this.translate(`{{locale.programSummary.watchNow.${medium}}}`)', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const t = this.translate(\`{{locale.programSummary.watchNow.\${medium}}}\`)`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('{{locale.programSummary.watchNow.');
		const pos = doc.positionAt(idx + '{{locale.programSummary.watchNow.'.length);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('translations.en.programSummary.watchNow');
	});

	it('resolves template literal appConfig.translate(`{{programSummary.watchNow.${medium}}}`)', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const t = this.appConfig.translate(\`{{programSummary.watchNow.\${medium}}}\`)`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('{{programSummary.watchNow.');
		const pos = doc.positionAt(idx + '{{programSummary.watchNow.'.length);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('translations.en.programSummary.watchNow');
	});

	it('resolves template literal styleKey property', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'Button({',
			"  id: 'button1',",
			"  styleKey: `theme.fonts.bitter-medium-18`,",
			'});',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('theme.fonts.bitter-medium-18');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('theme.fonts.bitter-medium-18');
	});

	it('resolves template literal fontKey property', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = [
			'Label({',
			"  text: 'Hello',",
			"  fontKey: `theme.fonts.bitter-medium-16`,",
			'});',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('theme.fonts.bitter-medium-16');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('theme.fonts.bitter-medium-16');
	});

	it('resolves appConfig.get<string>(\"home.settings.title\")', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const c = this.appConfig.get<string>('home.settings.title')`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('home.settings.title');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('home.settings.title');
	});

	it('resolves appConfig.get(\"home.settings.title\")', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const d = this.appConfig.get('home.settings.title')`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('home.settings.title');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('home.settings.title');
	});

	it('resolves appConfig.get(\"locale.common.languageComboBoxItems_iso\") to translations.en.common.languageComboBoxItems_iso', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `const items = appConfig.get<IComboBoxItem[]>('locale.common.languageComboBoxItems_iso')`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('locale.common.languageComboBoxItems_iso');
		const pos = doc.positionAt(idx + 10);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		// locale.* should resolve to translations.{currentLocale}.* where currentLocale is 'en'
		expect(fake.lastArgs?.path).toBe('translations.en.common.languageComboBoxItems_iso');
	});

	it('resolves styleKey in ternary expression - first branch', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.checkbox',`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('controls.Label.checkbox2');
		const pos = doc.positionAt(idx + 10);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('controls.Label.checkbox2');
	});

	it('resolves styleKey in ternary expression - second branch', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.checkbox',`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		// Use lastIndexOf to find the second occurrence (after the colon)
		const idx = doc.getText().lastIndexOf("'controls.Label.checkbox'");
		const pos = doc.positionAt(idx + 10);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('controls.Label.checkbox');
	});

	it('resolves styleKey in logical OR expression', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `labelStyleKey: someValue || 'fallbackStyleKey',`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('fallbackStyleKey');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('fallbackStyleKey');
	});

	it('resolves styleKey in nullish coalescing expression', async () => {
		const fake = new FakeStyleSupport();
		const provider = new TypeScriptStyleDefinitionProvider(fake as unknown as StyleSupport);

		const content = `labelStyleKey: someValue ?? 'defaultStyleKey',`;
		const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
		const idx = doc.getText().indexOf('defaultStyleKey');
		const pos = doc.positionAt(idx + 5);

		const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
		fake.setLocationToReturn(expected);

		const result = await provider.provideDefinition(doc, pos, {} as any);
		expect(result).toBeTruthy();
		expect(fake.lastArgs?.path).toBe('defaultStyleKey');
	});
});