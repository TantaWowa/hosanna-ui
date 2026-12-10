import { describe, it, expect } from 'vitest';
import * as vscode from 'vscode';
import { registerHoverProvider } from './hoverProvider';
import { StyleDefinitionProvider, sharedStyleDefinitionProvider } from './StyleDefinitionProvider';
import { StyleSupport } from './styleSupport';
import { jsonParseCache } from './lib/jsonParseCache';

class FakeStyleSupport implements Partial<StyleSupport> {
  private map = new Map<string, vscode.Location>();
  set(path: string, loc: vscode.Location) { this.map.set(path, loc); }
  getDefinitionLocation(_uri: vscode.Uri, path: string): vscode.Location | undefined {
    return this.map.get(path);
  }
  getStyleMapForWorkspace(_folder: vscode.WorkspaceFolder) {
    return this.map;
  }

  setLocationToReturn(loc: vscode.Location) {
    this.locationToReturn = loc;
  }

  private locationToReturn: vscode.Location | undefined;

  setTextToReturn(text: string) {
    this.textToReturn = text;
  }

  private textToReturn: string = '';
}

// Wire shared provider with fake support so hover code can use it
function initSharedProvider(fake: FakeStyleSupport) {
  const provider = new StyleDefinitionProvider(fake as unknown as StyleSupport);
  // The constructor automatically sets sharedStyleDefinitionProvider, but we ensure it's set
  // Import sharedStyleDefinitionProvider and it will be updated by the constructor
  return provider;
}

describe('hoverProvider - error when missing style', () => {
  beforeEach(() => {
    // Clear cache before each test
    jsonParseCache.clearAll();
  });

  it('shows ERROR hover when styleKey is missing (JSON)', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    // ensure non-empty map (but not the tested key)
    fake.set('existing.key', loc);

    initSharedProvider(fake);

    // Register hover provider (no-op context)
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: '{"styleKey": "foo.bar"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('foo.bar'));

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).toContain('style foo.bar is not defined');
  });

  it('shows ERROR hover when ~path is missing (JSON)', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    // ensure non-empty map (but not the tested key)
    fake.set('existing.key', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: '{"styleKey": "~missing.path"}', language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const pos = doc.positionAt(doc.getText().indexOf('missing.path'));

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('style missing.path is not defined');
  });
});

describe('hoverProvider - TS chaining styleKey', () => {
  it('shows hover for chained .styleKey("controls.Button.fontButton")', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    // Fake style support map contains the requested key
    const fake = new FakeStyleSupport();
    fake.set('controls.Button.fontButton', loc);

    // Wire provider and register hover
    const provider = initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = [
      "Button({ id: 'button2', text: 'Bold' })",
      "  .styleKey('controls.Button.fontButton')",
      '  .onFocus(() => { /* noop */ })'
    ].join('\n');

    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    const idx = doc.getText().indexOf('controls.Button.fontButton');
    const pos = doc.positionAt(idx + 5);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    // When definition exists, hover should show JSON block (definition text) or at least not the missing-style message
    expect(md.value).not.toContain('is not defined');
  });
});

describe('hoverProvider - translate/getTranslation and getStyle', () => {
  it('shows hover for translate("app.home.title") mapping to translations.en', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('translations.en.app.home.title', loc);
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `this.translate('app.home.title')`, language: 'typescript' });
    const idx = doc.getText().indexOf('app.home.title');
    const pos = doc.positionAt(idx + 3);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
  });

  it('shows hover for getTranslation("app.home.title") mapping to translations.en', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('translations.en.app.home.title', loc);
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `some.getTranslation('app.home.title')`, language: 'typescript' });
    const idx = doc.getText().indexOf('app.home.title');
    const pos = doc.positionAt(idx + 3);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
  });

  it('shows hover for getStyle generic calls getStyle<boolean>("theme.colors.white")', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('theme.colors.white', loc);
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `x.getStyle<boolean>('theme.colors.white')`, language: 'typescript' });
    const idx = doc.getText().indexOf('theme.colors.white');
    const pos = doc.positionAt(idx + 3);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
  });
});

describe('hoverProvider - asset image preview', () => {
  it('shows image preview for pkg:/assets path', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const imgPath = `${folder.uri.fsPath}/assets/preview.png` as any;
    await (vscode.workspace.fs as any).createDirectory(`${folder.uri.fsPath}/assets` as any);
    await (vscode.workspace.fs as any).writeFile(imgPath, Buffer.from('x'));

    // Wire provider
    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `const p = 'pkg:/assets/preview.png'`, language: 'typescript' });
    const idx = doc.getText().indexOf('pkg:/assets/preview.png');
    const pos = doc.positionAt(idx + 5);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('![asset]');
  });
});

describe('hoverProvider - asset non-image info and missing warnings', () => {
  it('shows file information for non-image assets', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(`${folder.uri.fsPath}/assets` as any);
    await (vscode.workspace.fs as any).writeFile(`${folder.uri.fsPath}/assets/readme.txt` as any, Buffer.from('hello'));

    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `const p = 'pkg:/assets/readme.txt'`, language: 'typescript' });
    const idx = doc.getText().indexOf('pkg:/assets/readme.txt');
    const pos = doc.positionAt(idx + 5);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('**Asset**: assets/readme.txt');
    expect(md.value).toContain('Size:');
  });

  it('handles comma-parameter assets (fonts) without breaking', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(`${folder.uri.fsPath}/assets/fonts` as any);
    await (vscode.workspace.fs as any).writeFile(`${folder.uri.fsPath}/assets/fonts/Poppins-SemiBold.ttf` as any, Buffer.from('x'));

    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `{"heading-36": "pkg:/assets/fonts/Poppins-SemiBold.ttf, 36"}`, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('pkg:/assets/fonts/Poppins-SemiBold.ttf, 36');
    const pos = doc.positionAt(idx + 10);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    // Should show non-image info or at least not missing warning
    expect(md.value).not.toContain('Missing asset');
  });

  it('shows clear warning when asset is missing', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(`${folder.uri.fsPath}/assets` as any);

    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `const p = 'pkg:/assets/nope.txt'`, language: 'typescript' });
    const idx = doc.getText().indexOf('pkg:/assets/nope.txt');
    const pos = doc.positionAt(idx + 5);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('Missing asset');
  });
});

describe('hoverProvider - hex color values', () => {
  beforeEach(() => {
    // Clear cache before each test
    jsonParseCache.clearAll();
  });

  it('shows color preview and hex value for 6-digit hex colors', async () => {
    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `const color = '#ff0000'`, language: 'typescript' });
    const idx = doc.getText().indexOf('#ff0000');
    const pos = doc.positionAt(idx + 3); // position inside the hex string
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('#ff0000');
    expect(md.value).toContain('**#ff0000**');
    expect(md.value).toContain('![Color](data:image/svg+xml;base64,');
    // The SVG is base64 encoded, so check that it's a valid base64 string with correct color
    const svgMatch = md.value.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/);
    expect(svgMatch).toBeTruthy();
    if (svgMatch) {
      const decodedSvg = Buffer.from(svgMatch[1], 'base64').toString();
      expect(decodedSvg).toContain('fill="#ff0000"');
    }
    expect(md.value).toContain('**RGB:** `rgb(255, 0, 0)`');
    expect(md.value).toContain('**Hex:** `#ff0000`');
  });

  it('shows color preview and normalized value for 3-digit hex colors', async () => {
    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `color: '#f00'`, language: 'typescript' });
    const idx = doc.getText().indexOf('#f00');
    const pos = doc.positionAt(idx + 2); // position inside the hex string
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('#ff0000');
    expect(md.value).toContain('**#ff0000**');
    expect(md.value).toContain('![Color](data:image/svg+xml;base64,');
    // The SVG is base64 encoded, so check that it's a valid base64 string with correct color
    const svgMatch = md.value.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/);
    expect(svgMatch).toBeTruthy();
    if (svgMatch) {
      const decodedSvg = Buffer.from(svgMatch[1], 'base64').toString();
      expect(decodedSvg).toContain('fill="#ff0000"');
    }
    expect(md.value).toContain('**RGB:** `rgb(255, 0, 0)`');
    expect(md.value).toContain('**Hex:** `#f00`');
    expect(md.value).toContain('**Normalized:** `#ff0000`');
  });

  it('shows color preview for 8-digit hex colors with alpha', async () => {
    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `backgroundColor: '#ff000080'`, language: 'typescript' });
    const idx = doc.getText().indexOf('#ff000080');
    const pos = doc.positionAt(idx + 5); // position inside the hex string
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('#ff000080');
    expect(md.value).toContain('**#ff000080**');
    expect(md.value).toContain('![Color](data:image/svg+xml;base64,');
    // The SVG is base64 encoded, so check that it's a valid base64 string with correct color
    const svgMatch = md.value.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/);
    expect(svgMatch).toBeTruthy();
    if (svgMatch) {
      const decodedSvg = Buffer.from(svgMatch[1], 'base64').toString();
      expect(decodedSvg).toContain('fill="#ff000080"');
    }
    expect(md.value).toContain('**RGB:** `rgba(255, 0, 0, 0.50)`');
    expect(md.value).toContain('**Hex:** `#ff000080`');
  });

  it('does not show hover for invalid hex strings', async () => {
    const fake = new FakeStyleSupport();
    initSharedProvider(fake as any);
    registerHoverProvider({ subscriptions: [] } as any);

    const doc = await vscode.workspace.openTextDocument({ content: `const color = '#xyz123'`, language: 'typescript' });
    const idx = doc.getText().indexOf('#xyz123');
    const pos = doc.positionAt(idx + 3); // position inside the invalid hex string
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeUndefined();
  });

  it('shows color preview for resolved style values that are hex colors', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('theme.colors.primary', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    // Mock the resolved text to be a hex color
    const originalOpenTextDocument = vscode.workspace.openTextDocument;
    (vscode.workspace as any).openTextDocument = async (uri: vscode.Uri) => {
      if (uri.toString() === targetUri.toString()) {
        return { getText: () => '"#3366ff"' } as any;
      }
      return originalOpenTextDocument(uri);
    };

    const doc = await vscode.workspace.openTextDocument({ content: `{"styleKey": "theme.colors.primary"}`, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('theme.colors.primary');
    const pos = doc.positionAt(idx + 5);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('#3366ff');
    expect(md.value).toContain('**#3366ff**');
    expect(md.value).toContain('![Color](data:image/svg+xml;base64,');
    // The SVG is base64 encoded, so check that it's a valid base64 string with correct color
    const svgMatch = md.value.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/);
    expect(svgMatch).toBeTruthy();
    if (svgMatch) {
      const decodedSvg = Buffer.from(svgMatch[1], 'base64').toString();
      expect(decodedSvg).toContain('fill="#3366ff"');
    }
    expect(md.value).toContain('**RGB:** `rgb(51, 102, 255)`');
    expect(md.value).toContain('**Hex:** `#3366ff`');
    expect(md.value).not.toContain('```json');
  });

  it('shows JSON for resolved style values that are not colors', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('theme.fonts.main', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    // Mock the resolved text to be a non-color value
    const originalOpenTextDocument = vscode.workspace.openTextDocument;
    (vscode.workspace as any).openTextDocument = async (uri: vscode.Uri) => {
      if (uri.toString() === targetUri.toString()) {
        return { getText: () => '"Arial, sans-serif"' } as any;
      }
      return originalOpenTextDocument(uri);
    };

    const doc = await vscode.workspace.openTextDocument({ content: `{"styleKey": "theme.fonts.main"}`, language: 'json' });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('theme.fonts.main');
    const pos = doc.positionAt(idx + 5);
    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    const md = hover?.contents?.[0] as vscode.MarkdownString;
    expect(md.value).toContain('```json');
    expect(md.value).toContain('Arial, sans-serif');
  });
});

// TODO: Add integration test for appConfig.get hover using real VS Code workspace
// The logic is covered by the permissive regex and styleSupport lookups, but full end-to-end hover testing requires more setup

describe('hoverProvider - expression hover (ternary, ||, ??)', () => {
  it('shows hover for styleKey in ternary expression - first branch', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('controls.Label.checkbox2', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.checkbox',`;
    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    const idx = doc.getText().indexOf('controls.Label.checkbox2');
    const pos = doc.positionAt(idx + 10);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).not.toContain('is not defined');
  });

  it('shows hover for styleKey in ternary expression - second branch', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('controls.Label.checkbox', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.checkbox',`;
    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    // Use lastIndexOf to find the second occurrence (after the colon)
    const idx = doc.getText().lastIndexOf("'controls.Label.checkbox'");
    const pos = doc.positionAt(idx + 10);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).not.toContain('is not defined');
  });

  it('shows hover for styleKey in logical OR expression', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('fallbackStyleKey', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = `labelStyleKey: someValue || 'fallbackStyleKey',`;
    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    const idx = doc.getText().indexOf('fallbackStyleKey');
    const pos = doc.positionAt(idx + 5);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).not.toContain('is not defined');
  });

  it('shows hover for styleKey in nullish coalescing expression', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('defaultStyleKey', loc);
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = `labelStyleKey: someValue ?? 'defaultStyleKey',`;
    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    const idx = doc.getText().indexOf('defaultStyleKey');
    const pos = doc.positionAt(idx + 5);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).not.toContain('is not defined');
  });

  it('shows error hover when styleKey in expression is missing', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));

    const fake = new FakeStyleSupport();
    fake.set('existing.key', loc); // Different key
    initSharedProvider(fake);
    registerHoverProvider({ subscriptions: [] } as any);

    const content = `labelStyleKey: condition ? 'missing.key' : 'controls.Label.checkbox',`;
    const doc = await vscode.workspace.openTextDocument({ content, language: 'typescript' });
    const idx = doc.getText().indexOf("'missing.key'");
    const pos = doc.positionAt(idx + 5);

    const hover = await (vscode.languages as any)._hoverProvider.provideHover(doc, pos, {});
    expect(hover).toBeTruthy();
    const md = hover.contents[0] as vscode.MarkdownString;
    expect(md.value).toContain('style missing.key is not defined');
  });
});


