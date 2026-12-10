import { expect } from 'vitest';
import * as vscode from 'vscode';
import { StyleSupport } from './styleSupport';

describe('StyleSupport', () => {
  it('getDefinitionLocation maps text.* to translations.en.* when present', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;

    const styleSupport = new StyleSupport();
    const map = new Map<string, vscode.Location>();
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));
    map.set('translations.en.foo', loc);
    // do NOT set text.foo to ensure fallback is used

    // inject map for folder
    (styleSupport as unknown as { styleMaps: Map<vscode.WorkspaceFolder, Map<string, vscode.Location>>; }).styleMaps.set(folder, map);

    const doc = await vscode.workspace.openTextDocument({ content: '{}', language: 'json' });
    // Use a URI inside the workspace to resolve folder
    const docUri = vscode.Uri.joinPath(folder.uri, 'tmp/dummy.json');
    const result = styleSupport.getDefinitionLocation(docUri, 'text.foo');
    expect(result).toBeTruthy();
    expect(result?.uri.toString()).toBe(loc.uri.toString());
  });

  it('getDefinitionLocation returns direct mapping', () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;

    const styleSupport = new StyleSupport();
    const map = new Map<string, vscode.Location>();
    const targetUri = vscode.Uri.joinPath(folder.uri, 'assets/meta/style.config.json');
    const loc = new vscode.Location(targetUri, new vscode.Range(0, 0, 0, 1));
    map.set('foo.bar', loc);
    (styleSupport as unknown as { styleMaps: Map<vscode.WorkspaceFolder, Map<string, vscode.Location>>; }).styleMaps.set(folder, map);

    const docUri = vscode.Uri.joinPath(folder.uri, 'tmp/dummy.json');
    const result = styleSupport.getDefinitionLocation(docUri, 'foo.bar');
    expect(result).toBeTruthy();
    expect(result?.uri.toString()).toBe(loc.uri.toString());
  });

  it('loads style map from configured jsonFilePath and caches raw JSON text', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    // Write a temporary style JSON under a custom path and point config at it
    const customPath = `${folder.uri.fsPath}/tmp/custom-style.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from('{"translations": {"en": {"hello": "world"}}, "text": {"explicit": 1}}', 'utf8');
    await vscode.workspace.fs.writeFile(customPath as any, jsonContent);

    // Update configuration
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', customPath);

    await styleSupport.initializeStyleMap(folder);

    const map = styleSupport.getStyleMapForWorkspace(folder)!;
    expect(map.has('translations.en.hello')).toBe(true);
    // alias to text.hello should be added
    expect(map.has('text.hello')).toBe(true);
    // explicit text should also be present
    expect(map.has('text.explicit')).toBe(true);

    const cached = styleSupport.getStyleJsonTextForWorkspace(folder);
    expect(cached).toContain('"hello"');
  });

  it('loads inherited app config values and maps definitions to declaring files', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const metaDir = `${folder.uri.fsPath}/tmp/config-variants`;
    await vscode.workspace.fs.createDirectory(metaDir as any);
    const basePath = `${metaDir}/app.config.json`;
    const simulatorPath = `${metaDir}/app.config.simulator.json`;
    await vscode.workspace.fs.writeFile(basePath as any, Buffer.from('{"theme":{"colors":{"base":"#fff"}}}', 'utf8'));
    await vscode.workspace.fs.writeFile(simulatorPath as any, Buffer.from('{"$extendFile":"./app.config.json","theme":{"colors":{"simulator":"#eee"}}}', 'utf8'));

    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', simulatorPath);
    await styleSupport.initializeStyleMap(folder);

    const map = styleSupport.getStyleMapForWorkspace(folder)!;
    expect(map.has('theme.colors.base')).toBe(true);
    expect(map.has('theme.colors.simulator')).toBe(true);
    expect(map.get('theme.colors.base')?.uri.fsPath).toBe(basePath);
    expect(map.get('theme.colors.simulator')?.uri.fsPath).toBe(simulatorPath);
    expect(styleSupport.getStyleJsonTextForWorkspace(folder)).toContain('"base"');
  });

  it('parses JSONC app config files', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const configPath = `${folder.uri.fsPath}/tmp/jsonc-app-config/app.config.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp/jsonc-app-config` as any);
    await vscode.workspace.fs.writeFile(configPath as any, Buffer.from(`{
      // comments are valid in editor config files
      "theme": {
        "colors": {
          "white": "#fff",
        },
      },
    }`, 'utf8'));

    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', configPath);
    await styleSupport.initializeStyleMap(folder);

    expect(styleSupport.getStyleMapForWorkspace(folder)!.has('theme.colors.white')).toBe(true);
  });

  it('does not expose parent descendants removed by a child scalar override', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const metaDir = `${folder.uri.fsPath}/tmp/config-variant-scalar-override`;
    await vscode.workspace.fs.createDirectory(metaDir as any);
    const basePath = `${metaDir}/app.config.json`;
    const simulatorPath = `${metaDir}/app.config.simulator.json`;
    await vscode.workspace.fs.writeFile(basePath as any, Buffer.from('{"theme":{"colors":{"white":"#fff"}}}', 'utf8'));
    await vscode.workspace.fs.writeFile(simulatorPath as any, Buffer.from('{"$extendFile":"./app.config.json","theme":{"colors":"disabled"}}', 'utf8'));

    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', simulatorPath);
    await styleSupport.initializeStyleMap(folder);

    const map = styleSupport.getStyleMapForWorkspace(folder)!;
    expect(map.has('theme.colors')).toBe(true);
    expect(map.has('theme.colors.white')).toBe(false);
  });

  it('rebuilds child config map when an inherited parent changes', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const metaDir = `${folder.uri.fsPath}/tmp/config-variant-watch`;
    await vscode.workspace.fs.createDirectory(metaDir as any);
    const basePath = `${metaDir}/app.config.json`;
    const simulatorPath = `${metaDir}/app.config.simulator.json`;
    await vscode.workspace.fs.writeFile(basePath as any, Buffer.from('{"theme":{"colors":{"base":"#fff"}}}', 'utf8'));
    await vscode.workspace.fs.writeFile(simulatorPath as any, Buffer.from('{"$extendFile":"./app.config.json"}', 'utf8'));

    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', simulatorPath);
    await styleSupport.initializeStyleMap(folder);
    expect(styleSupport.getStyleMapForWorkspace(folder)!.has('theme.colors.updated')).toBe(false);

    await vscode.workspace.fs.writeFile(basePath as any, Buffer.from('{"theme":{"colors":{"updated":"#000"}}}', 'utf8'));
    (vscode.workspace as any).__fireFsEvent('change', vscode.Uri.file(basePath).fsPath);

    const deadline = Date.now() + 500;
    let updated = false;
    while (Date.now() < deadline) {
      if (styleSupport.getStyleMapForWorkspace(folder)!.has('theme.colors.updated')) {
        updated = true;
        break;
      }
      await new Promise(r => setTimeout(r, 10));
    }
    expect(updated).toBe(true);
  });

  it('loads config when a missing configured file is created later', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const configPath = `${folder.uri.fsPath}/tmp/missing-then-created/app.config.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp/missing-then-created` as any);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', configPath);

    await styleSupport.initializeStyleMap(folder);
    expect(styleSupport.getStyleMapForWorkspace(folder)!.has('theme.colors.created')).toBe(false);

    await vscode.workspace.fs.writeFile(configPath as any, Buffer.from('{"theme":{"colors":{"created":"#fff"}}}', 'utf8'));
    (vscode.workspace as any).__fireFsEvent('create', vscode.Uri.file(configPath).fsPath);

    const deadline = Date.now() + 500;
    let updated = false;
    while (Date.now() < deadline) {
      if (styleSupport.getStyleMapForWorkspace(folder)!.has('theme.colors.created')) {
        updated = true;
        break;
      }
      await new Promise(r => setTimeout(r, 10));
    }
    expect(updated).toBe(true);
  });

  it('rebuilds map on file change events (watcher)', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const path = `${folder.uri.fsPath}/tmp/watch-style.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    await vscode.workspace.fs.writeFile(path as any, Buffer.from('{"a": {"b": 1}}', 'utf8'));

    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);
    await styleSupport.initializeStyleMap(folder);

    let map = styleSupport.getStyleMapForWorkspace(folder)!;
    expect(map.has('a.b')).toBe(true);

    // Modify file and fire change
    await vscode.workspace.fs.writeFile(path as any, Buffer.from('{"x": {"y": 2}}', 'utf8'));
    (vscode.workspace as any).__fireFsEvent('change', path);

    // Wait for async reload to complete
    const deadline = Date.now() + 500;
    let updated = false;
    while (Date.now() < deadline) {
      map = styleSupport.getStyleMapForWorkspace(folder)!;
      if (map.has('x.y')) { updated = true; break; }
      await new Promise(r => setTimeout(r, 10));
    }

    expect(updated).toBe(true);
    expect(map.has('a.b')).toBe(false);
  });
});
