import { describe, it, expect } from 'vitest';
import * as vscode from 'vscode';
import { AssetDefinitionProvider } from './AssetDefinitionProvider';

describe('AssetDefinitionProvider', () => {
  it('navigates to files under pkg:/assets with @res substitution', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(vscode.Uri.joinPath(folder.uri, 'assets'));
    const file = vscode.Uri.joinPath(folder.uri, 'assets', 'logo-fhd.png');
    await (vscode.workspace.fs as any).writeFile(file as any, Buffer.from('x'));

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const p = 'pkg:/assets/logo@res.png'`
    });
    const idx = doc.getText().indexOf('pkg:/assets/logo@res.png');
    const pos = doc.positionAt(idx + 5);

    const provider = new AssetDefinitionProvider();
    const def = await provider.provideDefinition(doc, pos, {} as any);
    expect(def).toBeTruthy();
    const loc = def as vscode.Location;
    expect(loc.uri.fsPath.endsWith('assets/logo-fhd.png')).toBe(true);
  });

  it('supports comma separated params in asset strings (e.g., fonts)', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(vscode.Uri.joinPath(folder.uri, 'assets', 'fonts'));
    const file = vscode.Uri.joinPath(folder.uri, 'assets', 'fonts', 'Poppins-SemiBold.ttf');
    await (vscode.workspace.fs as any).writeFile(file as any, Buffer.from('x'));

    const doc = await vscode.workspace.openTextDocument({
      language: 'json',
      content: `{"heading-36": "pkg:/assets/fonts/Poppins-SemiBold.ttf, 36"}`
    });
    const idx = doc.getText().indexOf('pkg:/assets/fonts/Poppins-SemiBold.ttf, 36');
    const pos = doc.positionAt(idx + 10);

    const provider = new AssetDefinitionProvider();
    const def = await provider.provideDefinition(doc, pos, {} as any);
    expect(def).toBeTruthy();
    const loc = def as vscode.Location;
    expect(loc.uri.fsPath.endsWith('assets/fonts/Poppins-SemiBold.ttf')).toBe(true);
  });

  it('returns undefined when file missing', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    await (vscode.workspace.fs as any).createDirectory(vscode.Uri.joinPath(folder.uri, 'assets'));

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const p = 'pkg:/assets/missing.png'`
    });
    const idx = doc.getText().indexOf('pkg:/assets/missing.png');
    const pos = doc.positionAt(idx + 5);

    const provider = new AssetDefinitionProvider();
    const def = await provider.provideDefinition(doc, pos, {} as any);
    expect(def).toBeUndefined();
  });
});


