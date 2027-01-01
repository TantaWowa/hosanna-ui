import { userInfo } from 'node:os';
import type { RawSourceMap } from 'source-map';
import * as vscode from 'vscode';
import { fetchPreviewMap, preparePreview, previewURL, rebindLocations } from './previewSources';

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

  function packagePaths(source: Preview) {
    return new Set(source.files.filter(file => file.packaged).map(file => file.path));
  }

  function fileBreakpoints(owned: Set<string>) {
    return vscode.debug.breakpoints.filter((bp): bp is vscode.SourceBreakpoint =>
      bp instanceof vscode.SourceBreakpoint && bp.location.uri.scheme === 'file' && owned.has(bp.location.uri.fsPath));
  }

  async function removeSources(previous: Preview) {
    const owned = packagePaths(previous);
    const points = fileBreakpoints(owned);
    if (points.length) { vscode.debug.removeBreakpoints(points); }
    const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab =>
      !tab.isDirty && tab.input instanceof vscode.TabInputText && owned.has(tab.input.uri.fsPath));
    try {
      if (tabs.length) { await vscode.window.tabGroups.close(tabs, true); }
    } finally {
      await previous.dispose();
    }
  }

  async function prepareReload(previous: Preview, next: Preview, map: RawSourceMap) {
    const active = vscode.window.activeTextEditor?.document.fileName;
    const current = previous.files.find(file => file.path === active);
    const byName = new Map(previous.files.map(file => [file.name, file]));
    const name = next.files.find(file => file.name === current?.name)?.name ??
      next.files.find(file => byName.has(file.name))?.name;
    if (!name) { throw new Error('The rebuilt preview has no matching sources. Start a new preview instead.'); }
    const points = fileBreakpoints(packagePaths(previous));
    const targets = await rebindLocations(previous.files, next.files, map, points.map(({ location }) => ({
      path: location.uri.fsPath, line: location.range.start.line, column: location.range.start.character
    })));
    const rebound = targets.flatMap((target, i) => {
      if (!target) { return []; }
      const location = new vscode.Location(vscode.Uri.file(target.path), new vscode.Position(target.line, target.column));
      const { enabled, condition, hitCondition, logMessage } = points[i];
      return [new vscode.SourceBreakpoint(location, enabled, condition, hitCondition, logMessage)];
    });
    const modified = next.files.filter(file => {
      const old = byName.get(file.name);
      return !file.packaged && old && old.content !== file.content;
    });
    const edited = fileBreakpoints(new Set(modified.map(file => file.path)));
    return { name, edited, rebound, skipped: points.length - rebound.length };
  }

  async function launch(input?: string, name?: string, reload = false) {
    if (launching || (preview && !reload)) { throw new Error('Stop the current BrightScript preview debugger first.'); }
    if (!vscode.workspace.isTrusted) { throw new Error('Debug BrightScript only in a trusted workspace.'); }
    const previous = preview;
    const running = session;
    if (reload && (!previous || !running)) { throw new Error('Start Debug BrightScript Preview first.'); }
    launching = true;
    let next: Preview | undefined;
    try {
      const value = input ?? await vscode.window.showInputBox({
        prompt: reload ? 'Paste the loopback URL of the rebuilt preview' : 'Paste the loopback URL from hst preview <input> --debug',
        value: running?.configuration.url,
        placeHolder: 'http://127.0.0.1:50000/'
      });
      if (!value) { return; }
      const url = previewURL(value.trim());
      const map = await fetchPreviewMap(url);
      const files = vscode.workspace.textDocuments.filter(doc =>
        doc.uri.scheme === 'file' && !doc.isDirty && /\.brs$/i.test(doc.fileName));
      next = await preparePreview(map, files);

      // Validate the replacement while the old session is still usable. A
      // fresh Edge session discards all generated breakpoints and map caches,
      // including when the server has restarted on its previous port.
      if (previous && running) {
        const plan = await prepareReload(previous, next, map);
        name = plan.name;
        if (session !== running) { throw new Error('The previous debug session ended during reload.'); }
        // A pending sourceModified response from the old adapter can move
        // or merge workspace breakpoints during shutdown. Preserve VS Code's
        // actual edited locations and settings through that transition.
        if (plan.edited.length) { vscode.debug.removeBreakpoints(plan.edited); }
        try {
          await vscode.debug.stopDebugging(running);
          await cleanup();
        } finally {
          if (plan.edited.length) { vscode.debug.addBreakpoints(plan.edited); }
        }
        if (plan.rebound.length) { vscode.debug.addBreakpoints(plan.rebound); }
        if (plan.skipped) {
          void vscode.window.showWarningMessage('Some package breakpoints no longer match a unique mapped line. Set them again in the rebuilt preview.');
        }
      }
      preview = next;
      const uri = await openSource(preview, name);
      if (!uri) { await cleanup(); return; }
      const launched = await vscode.debug.startDebugging(undefined, launchConfiguration(preview, url), {
        suppressSaveBeforeStart: true
      });
      if (!launched) { throw new Error('Failed to start the built-in Microsoft Edge debugger.'); }
      return uri;
    } catch (error) {
      if (next && preview === next) { await cleanup(); }
      else { await next?.dispose(); }
      throw error;
    } finally {
      launching = false;
    }
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('vsc-hosanna-ui.debugPreview', (input?: string, name?: string) => launch(input, name)),
    vscode.commands.registerCommand('vsc-hosanna-ui.reloadPreview', (input?: string) => launch(input, undefined, true)),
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
