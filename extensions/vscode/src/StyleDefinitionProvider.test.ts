import { expect } from 'vitest';
import * as vscode from 'vscode';
import { StyleDefinitionProvider } from './StyleDefinitionProvider';
import { StyleSupport } from './styleSupport';
import { jsonParseCache } from './lib/jsonParseCache';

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

  getExtendFileLocation(documentUri: vscode.Uri, extendFile: string): vscode.Location | undefined {
    this.lastArgs = { uri: documentUri, path: extendFile };
    return this.locationToReturn;
  }
}

describe('StyleDefinitionProvider', () => {
  beforeEach(() => {
    // Clear cache before each test
    jsonParseCache.clearAll();
  });

  it('returns definition for ~path strings', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"styleKey": "~foo.bar"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('foo.bar'));

    const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
    fake.setLocationToReturn(expected);

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);

    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('foo.bar');
    expect((result as vscode.Location).uri.toString()).toBe(expected.uri.toString());
  });

  it('returns definition for styleKey property strings', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"styleKey": "text.hello"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('text.hello'));

    const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
    fake.setLocationToReturn(expected);

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);

    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('text.hello');
  });

  it('supports xxxStyleKey property names', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"buttonStyleKey": "foo.bar"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('foo.bar'));

    fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('foo.bar');
  });

  it('supports fontKey property names', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"fontKey": "theme.fonts.text-regular-24"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('theme.fonts.text-regular-24'));

    fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('theme.fonts.text-regular-24');
  });

  it('supports xxxFontKey property names', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"titleFontKey": "theme.fonts.text-bold-20"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('theme.fonts.text-bold-20'));

    fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('theme.fonts.text-bold-20');
  });

  it('returns definition for $extendFile property strings', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"$extendFile": "./app.config.json"}', language: 'json' });
    const pos = doc.positionAt(doc.getText().indexOf('./app.config.json'));

    const expected = new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1));
    fake.setLocationToReturn(expected);
    await jsonParseCache.getOrParseAsync(doc);
    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);

    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('./app.config.json');
  });

  it('supports $extends property names', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"$extends": "foo.bar"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('foo.bar'));

    fake.setLocationToReturn(new vscode.Location(doc.uri, new vscode.Range(0, 0, 0, 1)));
    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('foo.bar');
  });

  it('returns undefined outside string nodes', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const doc = await vscode.workspace.openTextDocument({ content: '{"x": 1}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = new vscode.Position(0, 1);

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeUndefined();
  });

  it('returns definition for tilde on non-styleKey property (e.g., color)', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const json = '{"color": "~theme.colors.white"}';
    const doc = await vscode.workspace.openTextDocument({ content: json, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(json.indexOf('theme.colors.white'));

    const expected = new vscode.Location(doc.uri, new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)));
    fake.setLocationToReturn(expected);

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);

    expect(result).toBeTruthy();
    expect(fake.lastArgs?.path).toBe('theme.colors.white');
  });

  it('returns undefined when tilde appears mid-string', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const json = '{"note": "abc ~theme.colors.white"}';
    const doc = await vscode.workspace.openTextDocument({ content: json, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(json.indexOf('theme.colors.white'));

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeUndefined();
  });

  it('returns undefined for non-string $extends', async () => {
    const fake = new FakeStyleSupport();
    const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);

    const json = '{"$extends": true}';
    const doc = await vscode.workspace.openTextDocument({ content: json, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    // position on true
    const pos = doc.positionAt(json.indexOf('true') + 1);

    const result = await provider.provideDefinition(doc, pos, new (vscode as any).CancellationTokenSource().token);
    expect(result).toBeUndefined();
  });
});
