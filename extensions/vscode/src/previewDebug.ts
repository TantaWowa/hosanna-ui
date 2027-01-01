import { userInfo } from 'node:os';
import * as vscode from 'vscode';
import { fetchPreviewMap, preparePreview, previewURL } from './previewSources';

type Preview = Awaited<ReturnType<typeof preparePreview>>;

async function openSource(preview: Preview, name?: string) {
  const selected = name ?? (preview.files.length === 1 ? preview.files[0].name :
    await vscode.window.showQuickPick(preview.files.map(file => file.name).sort(), {
      placeHolder: 'Choose an original BrightScript preview source'
    }));
  if (!selected) { return; }
  const source = preview.files.find(file => file.name === selected);
  if (!source) { throw new Error('Source not found in this preview. Use its full package path.'); }
  const uri = vscode.Uri.file(source.path);
  await vscode.window.showTextDocument(uri, { preview: false });
  return uri;
}

function launchConfiguration(preview: Preview, url: URL): vscode.DebugConfiguration {
  return {
    name: 'Hosanna UI • BrightScript preview',
    type: 'pwa-msedge',
    request: 'launch',
    url: url.href,
    env: { HOME: userInfo().homedir },
    userDataDir: preview.profile,
    webRoot: preview.webRoot,
    sourceMaps: true,
    smartStep: true,
    sourceMapRenames: true,
    pauseForSourceMap: true,
    resolveSourceMapLocations: [url.origin + '/**', preview.webRoot + '/**'],
    sourceMapPathOverrides: preview.overrides
  };
}

export function registerPreviewDebugger(context: vscode.ExtensionContext) {
  let preview: Preview | undefined;
  let session: vscode.DebugSession | undefined;
  let launching = false;
  let closing: Promise<void> | undefined;

  function cleanup() {
    if (!preview) { return closing; }
    const previous = preview;
    session = undefined;
    preview = undefined;
    closing = removeSources(previous);
    return closing;
  }

  async function removeSources(previous: Preview) {
    const owned = new Set(previous.files.filter(f => f.packaged).map(f => f.path));
    const points = vscode.debug.breakpoints.filter(bp => bp instanceof vscode.SourceBreakpoint && owned.has(bp.location.uri.fsPath));
    if (points.length) { vscode.debug.removeBreakpoints(points); }
    const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab =>
      !tab.isDirty && tab.input instanceof vscode.TabInputText && owned.has(tab.input.uri.fsPath));
    try {
      if (tabs.length) { await vscode.window.tabGroups.close(tabs, true); }
    } finally {
      await previous.dispose();
    }
  }

  async function launch(input?: string, name?: string) {
    if (launching || preview) { throw new Error('Stop the current BrightScript preview debugger first.'); }
    if (!vscode.workspace.isTrusted) { throw new Error('Debug BrightScript only in a trusted workspace.'); }
    launching = true;
    try {
      const value = input ?? await vscode.window.showInputBox({
        prompt: 'Paste the loopback URL from hst preview <input> --debug',
        placeHolder: 'http://127.0.0.1:50000/'
      });
      if (!value) { return; }
      const url = previewURL(value.trim());
      const map = await fetchPreviewMap(url);
      const files = vscode.workspace.textDocuments.filter(doc =>
        doc.uri.scheme === 'file' && !doc.isDirty && /\.brs$/i.test(doc.fileName));
      preview = await preparePreview(map, files);
      const uri = await openSource(preview, name);
      if (!uri) { await cleanup(); return; }
      const launched = await vscode.debug.startDebugging(undefined, launchConfiguration(preview, url), {
        suppressSaveBeforeStart: true
      });
      if (!launched) { throw new Error('Failed to start the built-in Microsoft Edge debugger.'); }
      return uri;
    } catch (error) {
      await cleanup();
      throw error;
    } finally {
      launching = false;
    }
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('vsc-hosanna-ui.debugPreview', launch),
    vscode.commands.registerCommand('vsc-hosanna-ui.openPreviewSource', (name?: string) => {
      if (!preview) { throw new Error('Start Debug BrightScript Preview first.'); }
      return openSource(preview, name);
    }),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (editor && editor === vscode.window.activeTextEditor && editor.document.uri.scheme === 'file' &&
          preview?.files.some(file => file.packaged && file.path === editor.document.fileName)) {
        void vscode.commands.executeCommand('workbench.action.files.setActiveEditorReadonlyInSession');
      }
    }),
    // A browser launch also starts a child session per target. A page reload
    // can end a child while the browser and all its breakpoints remain live.
    vscode.debug.onDidStartDebugSession(started => {
      if (preview && !started.parentSession && started.configuration.userDataDir === preview.profile) {
        session = started;
      }
    }),
    vscode.debug.onDidTerminateDebugSession(ended => {
      if (session?.id === ended.id) {
        cleanup()?.catch(error => vscode.window.showErrorMessage('Preview cleanup failed: ' + error.message));
      }
    })
  );

  return async () => {
    try {
      if (session) { await vscode.debug.stopDebugging(session); }
    } finally {
      await cleanup();
    }
  };
}
