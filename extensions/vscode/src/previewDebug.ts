import { createRequire } from 'node:module';
import { userInfo } from 'node:os';
import { basename, resolve } from 'node:path';
import { findPreviewWorker, previewInputForEditor, startPreviewSession, type PreviewSession, type PreviewTarget } from './previewSession';
import type { RawSourceMap } from 'source-map';
import * as vscode from 'vscode';
import { previewWatch } from './previewWatch';
import { checkSavedSource, fetchPreviewMap, preparePreview, previewURL, rebindLocations } from './previewSources';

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

interface RunningPreview {
  preview: Preview;
  host?: PreviewSession;
  session?: vscode.DebugSession;
  closing?: Promise<void>;
}

interface PreviewLaunch {
  target?: PreviewTarget;
  input?: string;
  name?: string;
  reload?: boolean;
  token?: vscode.CancellationToken;
  noDebug?: boolean;
}

async function chooseTarget() {
  const file = vscode.window.activeTextEditor?.document.uri;
  const items: (vscode.QuickPickItem & { uri?: vscode.Uri })[] = [];
  if (file?.scheme === 'file' && /\.(brs|zip)$/i.test(file.fsPath) && vscode.workspace.getWorkspaceFolder(file)) {
    items.push({ label: basename(file.fsPath), description: file.fsPath, uri: file });
  }
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    if (folder.uri.scheme === 'file') {
      items.push({ label: folder.name, description: folder.uri.fsPath, uri: folder.uri });
    }
  }
  items.push({ label: 'Choose a BrightScript file, manifest or ZIP…' });
  const choice = await vscode.window.showQuickPick(items, { placeHolder: 'Debug in Simulator' });
  if (!choice || choice.uri) { return choice?.uri; }
  return (await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: 'Debug in Simulator' }))?.[0];
}

export function registerPreviewDebugger(context: vscode.ExtensionContext) {
  const runs = new Map<string, RunningPreview>();
  const pending = new AbortController();
  let launching = false;

  function documents() {
    return vscode.workspace.textDocuments.filter(doc =>
      doc.uri.scheme === 'file' && /\.(?:brs|xml|bs|tsx?)$/i.test(doc.fileName));
  }

  function current() {
    let active = vscode.debug.activeDebugSession;
    while (active?.parentSession) { active = active.parentSession; }
    const candidates = Array.from(runs.values());
    const run = candidates.find(item => active && item.session?.id === active.id) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    if (!run) { throw new Error('Select a running BrightScript preview in Run and Debug first.'); }
    return run;
  }

  function cleanup(run: RunningPreview) {
    const key = run.host?.target.workspace ?? '';
    if (runs.get(key) === run) { runs.delete(key); }
    return run.closing ??= Promise.all([removeSources(run.preview), run.host?.dispose()]).then(() => {});
  }

  async function stop(run: RunningPreview) {
    try {
      if (run.session && !run.closing) { await vscode.debug.stopDebugging(run.session); }
    } finally {
      await cleanup(run);
    }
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

  function previewWorker() {
    const configured = vscode.workspace.getConfiguration('vsc-hosanna-ui').get<string>('previewToolsPath', '');
    return findPreviewWorker(configured, context.extensionMode === vscode.ExtensionMode.Production ?
      undefined : resolve(context.extensionPath, '../../packages/tools'));
  }

  async function startHost(target: PreviewTarget, previous?: PreviewSession, request?: vscode.CancellationToken) {
    const worker = previewWorker();
    return vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification, title: 'Building BrightScript preview', cancellable: true
    }, async (_, token) => {
      const controller = new AbortController();
      const cancel = () => controller.abort(new vscode.CancellationError());
      pending.signal.addEventListener('abort', cancel);
      const subscription = token.onCancellationRequested(cancel);
      const cancelled = request?.onCancellationRequested(cancel);
      const timer = setTimeout(() => controller.abort(new Error('HST timed out building the preview.')), 90000);
      try {
        if (pending.signal.aborted || token.isCancellationRequested || request?.isCancellationRequested) { cancel(); }
        return await startPreviewSession(worker, target, controller.signal, previous);
      } finally {
        clearTimeout(timer);
        subscription.dispose();
        cancelled?.dispose();
        pending.signal.removeEventListener('abort', cancel);
      }
    });
  }

  async function launch({ target, input, name, reload, token, noDebug }: PreviewLaunch) {
    if (!vscode.workspace.isTrusted) { throw new Error('Debug BrightScript only in a trusted workspace.'); }
    if (target && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(target.input))?.uri.fsPath !== target.workspace) {
      throw new Error('Reopen the original workspace folder to start this preview.');
    }
    if (launching) { throw new Error('A BrightScript preview is already starting.'); }
    const key = target?.workspace ?? '';
    const previous = runs.get(key);
    if (previous && (!target || target.input !== previous.host?.target.input) && !reload) {
      throw new Error('Stop the current BrightScript preview in this workspace first.');
    }
    if (reload && !previous?.session) { throw new Error('Select a running BrightScript preview first.'); }
    launching = true;
    let host: PreviewSession | undefined;
    let next: RunningPreview | undefined;
    try {
      let url: URL;
      if (target) {
        const candidate = await startHost(target, reload ? undefined : previous?.host, token);
        if (candidate === previous?.host) {
          if (previous.closing) { throw new Error('The previous debug session ended during launch.'); }
          const saved = documents();
          for (const file of previous.preview.files) {
            if (!file.packaged) { checkSavedSource(file.source, file.content, saved); }
          }
          const file = previous.preview.files.find(item => item.path === vscode.window.activeTextEditor?.document.fileName);
          return openSource(previous.preview, name ?? file?.name ?? previous.preview.files[0].name);
        }
        host = candidate;
        url = candidate.url;
      } else {
        const value = input ?? await vscode.window.showInputBox({
          prompt: reload ? 'Paste the loopback URL of the rebuilt preview' : 'Paste the loopback URL from hst preview <input> --debug',
          value: previous?.session?.configuration.url,
          placeHolder: 'http://127.0.0.1:50000/'
        });
        if (!value) { return; }
        url = previewURL(value.trim());
      }
      const map = await fetchPreviewMap(url);
      const preview = await preparePreview(map, documents(), host);
      next = { preview, host };
      if (token?.isCancellationRequested) { throw new vscode.CancellationError(); }

      // Validate the replacement while the old session is still usable.
      if (previous) {
        const plan = await prepareReload(previous.preview, preview, map);
        name = plan.name;
        if (previous.closing) { throw new Error('The previous debug session ended during reload.'); }
        // A pending sourceModified response from the old adapter can move
        // or merge workspace breakpoints during shutdown. Preserve VS Code's
        // actual edited locations and settings through that transition.
        if (plan.edited.length) { vscode.debug.removeBreakpoints(plan.edited); }
        try {
          await stop(previous);
        } finally {
          if (plan.edited.length) { vscode.debug.addBreakpoints(plan.edited); }
        }
        if (plan.rebound.length) { vscode.debug.addBreakpoints(plan.rebound); }
        if (plan.skipped) {
          void vscode.window.showWarningMessage('Some package breakpoints no longer match a unique mapped line. Set them again in the rebuilt preview.');
        }
      }
      const run = next;
      runs.set(key, run);
      if (host) {
        void host.closed.then(async () => {
          if (!run.closing) {
            void vscode.window.showErrorMessage('The HST preview server exited. Start Debug in Simulator again.');
            await stop(run);
          }
        }).catch(error => vscode.window.showErrorMessage('Preview cleanup failed: ' + error.message));
        const active = vscode.window.activeTextEditor?.document.fileName;
        name ??= preview.files.find(file => file.path === active)?.name ??
          preview.files.find(file => !file.packaged && /(?:^|[\\/])source[\\/]main\.brs$/i.test(file.name))?.name;
      }
      const uri = await openSource(preview, name);
      if (!uri || run.closing || pending.signal.aborted || token?.isCancellationRequested) { await cleanup(run); return; }
      const launched = await vscode.debug.startDebugging(undefined, launchConfiguration(preview, url), {
        suppressSaveBeforeStart: true, noDebug
      });
      if (!launched) { throw new Error('Failed to start the built-in Microsoft Edge debugger.'); }
      if (token?.isCancellationRequested) { await stop(run); return; }
      return uri;
    } catch (error) {
      if (next) { await stop(next); }
      else { await host?.dispose(); }
      throw error;
    } finally {
      launching = false;
    }
  }

  async function debugInSimulator(uri?: vscode.Uri, name?: string, token?: vscode.CancellationToken, noDebug?: boolean) {
    if (!vscode.workspace.isTrusted) { throw new Error('Debug BrightScript only in a trusted workspace.'); }
    const target = uri ?? await chooseTarget();
    if (!target) { return; }
    const folder = vscode.workspace.getWorkspaceFolder(target);
    if (target.scheme !== 'file' || !folder) { throw new Error('Choose a file or folder in a trusted local workspace.'); }
    const launchValues = vscode.workspace.getConfiguration('vsc-hosanna-ui', target).get<Record<string, string>>('previewLaunchArguments', {});
    return launch({
      target: { workspace: folder.uri.fsPath, input: target.fsPath, launch: launchValues },
      name: typeof name === 'string' ? name : undefined, token, noDebug
    });
  }

  function editorTarget() {
    const document = vscode.window.activeTextEditor?.document;
    if (!vscode.workspace.isTrusted || document?.uri.scheme !== 'file' ||
      !['brightscript', 'xml'].includes(document.languageId)) { return; }
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (folder) { return previewInputForEditor(document.uri.fsPath, folder.uri.fsPath); }
  }

  function updatePreviewContext() {
    void vscode.commands.executeCommand('setContext', 'vsc-hosanna-ui.previewTarget', !!editorTarget());
  }

  async function debugEditor(token?: vscode.CancellationToken, noDebug?: boolean) {
    const input = editorTarget();
    if (input && !token?.isCancellationRequested) {
      await debugInSimulator(vscode.Uri.file(input), undefined, token, noDebug);
    }
  }

  updatePreviewContext();
  context.subscriptions.push(
    vscode.workspace.onDidGrantWorkspaceTrust(updatePreviewContext),
    vscode.workspace.onDidChangeWorkspaceFolders(updatePreviewContext),
    vscode.debug.registerDebugAdapterTrackerFactory('pwa-msedge', {
      createDebugAdapterTracker(session) {
        let root = session;
        while (root.parentSession) { root = root.parentSession; }
        const run = Array.from(runs.values()).find(item => root.configuration.userDataDir === item.preview.profile);
        if (!run) { return; }
        // Resolve the local HST compiler from the same trusted installation as
        // the debugger worker. No code comes from the channel or its map.
        let compiler: { compileWatch(expression: string): string } | undefined;
        return previewWatch(run.preview.files, expression => {
          compiler ??= createRequire(run.host?.worker ?? previewWorker())('./compiler.js');
          if (!compiler?.compileWatch) { throw new Error('Watch requires matching Hosanna Tools.'); }
          return compiler.compileWatch(expression);
        });
      }
    }),
    vscode.debug.registerDebugConfigurationProvider('hosanna-simulator', {
      async resolveDebugConfiguration(_folder, config, token) {
        // The existing launcher awaits Edge's acceptance and releases the
        // worker if a downstream provider cancels. Don't start a second adapter.
        await debugEditor(token, config.noDebug);
        return undefined;
      }
    }),
    vscode.commands.registerCommand('vsc-hosanna-ui.debugActiveInSimulator', () => debugEditor()),
    vscode.commands.registerCommand('vsc-hosanna-ui.debugInSimulator', (uri?: vscode.Uri, name?: string) => debugInSimulator(uri, name)),
    vscode.commands.registerCommand('vsc-hosanna-ui.debugPreview', (input?: string, name?: string) => launch({ input, name })),
    vscode.commands.registerCommand('vsc-hosanna-ui.reloadPreview', (input?: string) =>
      launch({ target: current().host?.target, input, reload: true })),
    vscode.commands.registerCommand('vsc-hosanna-ui.openPreviewSource', (name?: string) => openSource(current().preview, name)),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      updatePreviewContext();
      if (editor && editor === vscode.window.activeTextEditor && editor.document.uri.scheme === 'file' &&
          Array.from(runs.values()).some(run => run.preview.files.some(file => file.packaged && file.path === editor.document.fileName))) {
        void vscode.commands.executeCommand('workbench.action.files.setActiveEditorReadonlyInSession');
      }
    }),
    // A browser launch also starts a child session per target. A page reload
    // can end a child while the browser and all its breakpoints remain live.
    vscode.debug.onDidStartDebugSession(started => {
      if (started.parentSession || started.type !== 'pwa-msedge') { return; }
      for (const run of runs.values()) {
        if (!run.session && started.configuration.userDataDir === run.preview.profile) { run.session = started; }
      }
    }),
    vscode.debug.onDidTerminateDebugSession(ended => {
      for (const run of runs.values()) {
        if (run.session?.id === ended.id) {
          cleanup(run).catch(error => vscode.window.showErrorMessage('Preview cleanup failed: ' + error.message));
        }
      }
    })
  );

  return async () => {
    pending.abort();
    await Promise.all(Array.from(runs.values(), stop));
  };
}
