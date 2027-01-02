// A real extension host and Edge debugger are required. Keep both profiles,
// the fixture and the package outside the user's projects.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');

const main = `sub Main(launch)
    amount = 4
    ' no executable location
    print launch.key, amount
    amount = amount + 1
    print amount
    module = { title: "Scene" }
    items = ["outer"]
    module.Caption = function(items = ["hello"])
        index = 0
        print m.title, items[index]
    end function
    module.Caption(["hello"])
end sub`;

const changed = main.replace('amount = 4', "' edited upstream\n    amount = 6");

const source = 'components/Mixed Case/Sub/Shared.brs';
const other = 'components/Other/Shared.brs';
const channel = {
  'source/Main.brs': `sub Main()
    screen = CreateObject("roSGScreen")
    scene = screen.CreateScene("Demo")
    screen.show()
  end sub`,
  'components/Base.xml': `<component name="Base" extends="Scene">
    <script><![CDATA[
      function inheritedTitle()
        return "Base"
      end function
      sub advance(action, direction)
        m.count = -1
      end sub
    ]]></script>
  </component>`,
  'components/Demo.xml': `<component name="Demo" extends="Base">
    <interface><field id="content" type="node"/></interface>
    <script uri="pkg:/components/mixed Case/sub/Shared.brs"/>
    <script uri="pkg:/components/Other/Shared.brs"/>
    <script><![CDATA[
      sub init()
        m.top.id = "card"
        m.top.content = CreateObject("roSGNode", "ContentNode")
        m.top.content.title = "North pier"
        m.count = 1
        m.top.setFocus(true)
      end sub
    ]]></script>
  </component>`,
  [source]: `function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    handled = true
    ' no executable location
    advance("Focus", key)
    print m.count
    return handled
end function`,
  [other]: `sub advance(action as String, direction as String)
    result = m.count + 1
    m.count = result
end sub`
};

async function launch() {
  const { zipSync, unzipSync, strToU8 } = require('fflate');
  const { servePreview } = require('../../../packages/tools/dist/preview/server.js');
  const home = os.userInfo().homedir;
  const code = process.env.VSCODE_EXECUTABLE || [path.join(home, 'Applications'), '/Applications']
    .map(dir => path.join(dir, 'Visual Studio Code.app/Contents/MacOS/Code')).find(file => fs.existsSync(file));
  assert.ok(code, 'Set VSCODE_EXECUTABLE to the VS Code desktop executable');
  const secure = () => process.platform === 'darwin' &&
    execFileSync('ioreg', ['-n', 'Root', '-d', '1'], { encoding: 'utf8' }).match(/kCGSSessionSecureInputPID"=(\d+)/)?.[1];
  const before = secure();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-editor-'));
  const workspace = path.join(dir, 'workspace');
  const servers = [];
  async function start(name, contents) {
    const input = path.join(workspace, name);
    fs.writeFileSync(input, contents);
    const server = await servePreview(input, 0, undefined, true);
    servers.push(server);
    return 'http://127.0.0.1:' + server.address().port + '/?key=right';
  }

  try {
    process.chdir(path.resolve(__dirname, '../../..'));
    fs.mkdirSync(workspace);
    const locals = fs.readFileSync(path.resolve(__dirname, '../../../test/brs-preview/locals.brs'));
    fs.writeFileSync(path.join(workspace, 'locals.brs'), locals);
    const staged = path.join(dir, 'Staged #2');
    const project = path.join(dir, 'Preview.code-workspace');
    fs.mkdirSync(staged);
    for (const [file, contents] of Object.entries({ manifest: 'title=Preview', ...channel })) {
      const target = path.join(staged, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, contents);
    }
    fs.writeFileSync(project, JSON.stringify({
      folders: [{ path: workspace }, { path: staged }],
      launch: { configurations: [{ name: 'Existing launch', type: 'pwa-node', request: 'launch' }] },
      settings: { 'vsc-hosanna-ui.previewLaunchArguments': { key: 'right' } }
    }));
    const zip = zipSync(Object.fromEntries(Object.entries(channel).map(([k, v]) => [k, strToU8(v)])));
    const jsURL = await start('plain.js', 'export function main() { const answer = 6; debugger; console.log(answer); }');
    fs.writeFileSync(path.join(workspace, 'Watch.brs'), `sub Main()
  owner = { name: "first" }
  owner.read = function(R, F)
    count% = 2
    bag = { name: "UP", value: 21 }
    items = ["UP", invalid]
    exact = {}
    exact.setModeCaseSensitive()
    exact["Flag"] = "first": exact["FLAG"] = "present"
    bag.count = function()
      m.name = "unexpected"
    end function
    m = { name: "second" }
    bag.self = bag
    print m.name
    try
      throw "handled"
    catch err
      print err.message
    end try
  end function
  owner.read(1, 9)
end sub`);
    // HST serves immutable snapshots. Both maps name the same workspace file.
    const changedURL = await start('Launch Case.brs', changed);
    const brsURL = await start('Launch Case.brs', main);
    const zipURL = await start('channel.zip', zip);
    const { callbackChannel, scene, shared, task } = await import('../../../test/brs-preview/callback-channel.mjs');
    const callbacks = await start('Callbacks.zip', callbackChannel());
    const rebuilt = await start('Callbacks.zip', callbackChannel(true));
    const board = path.join(workspace, 'Board');
    for (const [file, contents] of Object.entries({ manifest: 'title=Board', ...unzipSync(callbackChannel()) })) {
      const target = path.join(board, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, contents);
    }
    fs.cpSync(staged, path.join(workspace, 'Channel'), { recursive: true });
    async function runHost(mode) {
      const restricted = mode === 'restricted';
      const fresh = mode === 'fresh';
      const profile = path.join(dir, mode);
      fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
      fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
        'telemetry.telemetryLevel': 'off', 'git.enabled': false, 'vsc-hosanna-ui.showWelcomeScreen': false,
        'workbench.startupEditor': 'none', 'extensions.autoCheckUpdates': false, 'extensions.autoUpdate': false,
        'security.workspace.trust.startupPrompt': 'never'
      }));
      const child = spawn(code, [
        '--user-data-dir=' + profile, '--extensions-dir=' + path.join(dir, 'extensions'),
        '--extensionDevelopmentPath=' + path.resolve(__dirname, '..'), '--extensionTestsPath=' + __filename,
        '--skip-welcome', '--skip-release-notes', '--disable-updates',
        ...(restricted ? [] : ['--disable-workspace-trust']), fresh ? workspace : project
      ], {
        env: { ...process.env, HOME: home, HST_EDITOR_TEST: JSON.stringify({
          dir, restricted, fresh, workspace, staged, board, jsURL, zipURL, brsURL, changedURL, callbacks, rebuilt, scene, shared, task
        }) },
        stdio: 'ignore', timeout: 120000
      });
      const [exit] = await once(child, 'exit');
      const output = path.join(dir, 'result.json');
      const result = JSON.parse(fs.readFileSync(output, 'utf8'));
      fs.unlinkSync(output);
      assert.equal(result.error, undefined, result.error);
      if (fresh) { assert.equal(result.jsWatch, 'true'); }
      assert.equal(exit, 0);
      console.log(result);
    }
    await runHost('restricted');
    await runHost('fresh');
    assert.deepEqual(fs.readFileSync(path.join(workspace, 'locals.brs')), locals);
    assert.ok(!fs.existsSync(path.join(workspace, '.vscode')));
    assert.equal(fs.readFileSync(path.join(workspace, 'Launch Case.brs'), 'utf8'), main);
    await runHost('configured');
    assert.deepEqual(fs.readFileSync(path.join(workspace, 'channel.zip')), Buffer.from(zip));
    assert.equal(fs.readFileSync(path.join(workspace, 'Launch Case.brs'), 'utf8'), changed);
    assert.deepEqual(fs.readFileSync(path.join(workspace, 'Callbacks.zip')), Buffer.from(callbackChannel(true)));
  } finally {
    for (const server of servers) { server.closeAllConnections(); server.close(); }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    assert.ok(!secure() || secure() === before, 'Secure Input changed during the test');
  }
}

if (require.main === module) { launch().catch(error => { console.error(error); process.exitCode = 1; }); }

async function until(condition) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (condition()) { return; }
    await wait(75);
  }
  throw new Error('Timed out waiting for ' + condition);
}

// Executed by VS Code through --extensionTestsPath.
exports.run = async () => {
  const vscode = require('vscode');
  const { dir, restricted, fresh, workspace, staged, board, jsURL, brsURL, zipURL, changedURL, callbacks, rebuilt, scene, shared, task } = JSON.parse(process.env.HST_EDITOR_TEST);
  assert.equal(vscode.workspace.workspaceFolders[0].uri.fsPath, workspace);
  const result = { code: vscode.version, trusted: vscode.workspace.isTrusted, fresh, stops: [] };
  const disposables = [];
  const paused = [];
  const bindings = [];
  const cleared = new Set();
  const command = (name, ...args) => vscode.commands.executeCommand(name, ...args);
  const reload = 'vsc-hosanna-ui.reloadPreview';
  const open = name => command('vsc-hosanna-ui.openPreviewSource', 'pkg:/' + name);
  const step = name => command('workbench.action.debug.' + name);
  let session, browser, activeAdapter, cancelLaunch, cancelled;
  function bind(uri, ...lines) {
    vscode.debug.addBreakpoints(lines.map(n =>
      new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(n - 1, 0)))));
  }

  async function check(file, line, name, values, column) {
    await until(() => paused.length);
    const { adapter, threadId } = paused.shift();
    activeAdapter = adapter;
    const frames = (await adapter.customRequest('stackTrace', { threadId })).stackFrames;
    const frame = frames[0];
    assert.equal(frame.source.path, file);
    assert.equal(frame.line, line);
    if (column) { assert.equal(frame.column, column); }
    assert.equal(frame.name.split('.').at(-1), name);
    await until(() => vscode.window.activeTextEditor?.document.fileName === file &&
      vscode.window.activeTextEditor.selection.start.line + 1 === line);
    for (const [expression, expected] of Object.entries(values)) {
      const actual = await adapter.customRequest('evaluate', { frameId: frame.id, expression, context: 'watch' });
      assert.equal(actual.result, expected, expression);
    }
    result.stops.push(name + ':' + line);
    return { adapter, frame, threadId };
  }

  async function inspect({ adapter, frame }) {
    const { scopes } = await adapter.customRequest('scopes', { frameId: frame.id });
    const read = async (parent, page) => {
      assert.ok(parent.variablesReference > 0, parent.name);
      const { variables } = await adapter.customRequest('variables', { variablesReference: parent.variablesReference, ...page });
      return Object.fromEntries(variables.map(item => [item.name, item]));
    };
    const [locals, args, m, own, inherited] = await Promise.all(scopes.map(scope => read(scope)));
    assert.deepEqual(scopes.slice(0, 2).map(s => s.name), ['Locals', 'Arguments']);
    assert.match(scopes[2].name, /^m · /);
    return { name: scopes[2].name, locals, args, m, own, inherited, read };
  }

  async function attach(url) {
    const file = path.join(session.configuration.userDataDir, 'DevToolsActivePort');
    await until(() => fs.existsSync(file));
    const port = fs.readFileSync(file, 'utf8').split('\n')[0];
    browser = await require('playwright').chromium.connectOverCDP('http://127.0.0.1:' + port);
    const target = () => browser.contexts().flatMap(c => c.pages()).find(page => page.url() === url);
    await until(target);
    return target();
  }

  async function stop() {
    if (!session) { return; }
    const profile = session.configuration.userDataDir;
    await vscode.debug.stopDebugging(session);
    await until(() => !fs.existsSync(path.dirname(profile)));
    session = undefined;
  }

  try {
    const extension = vscode.extensions.getExtension('tantawowa.vsc-hosanna-ui');
    await extension.activate();
    assert.ok(!extension.packageJSON.contributes.keybindings.some(binding => /^f5$/i.test(binding.key)));
    assert.equal(vscode.workspace.isTrusted, !restricted);
    if (restricted) {
      const uri = vscode.Uri.file(path.join(workspace, 'Launch Case.brs'));
      await vscode.window.showTextDocument(uri);
      await command('vsc-hosanna-ui.debugActiveInSimulator');
      assert.equal(vscode.debug.activeDebugSession, undefined);
      await assert.rejects(command('vsc-hosanna-ui.debugInSimulator', uri), /trusted workspace/);
      await assert.rejects(command('vsc-hosanna-ui.debugPreview', brsURL), /trusted workspace/);
      return;
    }
    const adapter = vscode.extensions.getExtension('ms-vscode.js-debug');
    await adapter.activate();
    result.adapter = adapter.packageJSON.version;
    disposables.push(
      vscode.debug.registerDebugConfigurationProvider('pwa-msedge', {
        resolveDebugConfiguration(_, config) {
          if (config.request === 'launch' && config.userDataDir) {
            assert.equal(config.env.HOME, os.userInfo().homedir);
            if (cancelLaunch) {
              cancelLaunch = false;
              cancelled = config;
              return undefined;
            }
            config.runtimeArgs = ['--headless=new', '--disable-background-networking',
              '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
            config.runtimeArgs.push('--remote-debugging-port=0');
          }
          return config;
        }
      }),
      vscode.debug.onDidStartDebugSession(s => { if (!s.parentSession) { session = s; } }),
      vscode.debug.registerDebugAdapterTrackerFactory('pwa-msedge', {
        createDebugAdapterTracker(adapter) {
          const clearing = new Map();
          return {
            onWillReceiveMessage(message) {
              if (message.command === 'setBreakpoints' && !message.arguments.breakpoints?.length) {
                clearing.set(message.seq, message.arguments.source.path);
              }
            },
            onDidSendMessage(message) {
              if (adapter === activeAdapter && message.success && clearing.has(message.request_seq)) {
                cleared.add(clearing.get(message.request_seq));
              }
              if (message.event === 'stopped') { paused.push({ adapter, threadId: message.body.threadId }); }
              if (message.event === 'breakpoint') { bindings.push([message.body.breakpoint]); }
              if (message.command === 'setBreakpoints' && message.success) { bindings.push(message.body.breakpoints); }
            }
          };
        }
      })
    );

    const simulator = (file, name) => command('vsc-hosanna-ui.debugInSimulator', vscode.Uri.file(file), name);
    const file = path.join(workspace, 'Launch Case.brs');
    const stagedFile = path.join(staged, source);
    await vscode.window.showTextDocument(vscode.Uri.file(file));
    bind(vscode.Uri.file(file), 4);

    if (fresh) {
      // Use VS Code's F5 action with no launch configuration or simulator command.
      assert.ok(!vscode.workspace.workspaceFile);
      await step('start');
      await check(file, 4, 'Main', { amount: '4' });
      assert.equal(session.type, 'pwa-msedge');
      const firstUrl = session.configuration.url;
      await step('continue');
      await stop();
      await assert.rejects(fetch(firstUrl));
      cancelLaunch = true;
      await assert.rejects(command('vsc-hosanna-ui.debugActiveInSimulator'), /Microsoft Edge debugger/);
      assert.ok(!fs.existsSync(path.dirname(cancelled.userDataDir)));
      await assert.rejects(fetch(cancelled.url));

      const locals = vscode.Uri.file(path.join(workspace, 'locals.brs'));
      await vscode.window.showTextDocument(locals);
      bind(locals, 5);
      for (const action of ['start', 'restart']) {
        await step(action);
        const expected = { key: "'right'", scale: '11', layout: '22', color: '33' };
        const { adapter, frame } = await check(locals.fsPath, 5, 'check', {
          ...expected, 'scale + layout + color': '66', 'ScaLe = 99': 'false', 'scale = 99': 'false',
          'not (LaYoUt <> 22) and color = 33 or false': 'true', 'sCaLe': '11',
          '7 \\ 2': '3', '7 mod 2': '1', 'Type(1.0)': "'Float'", 'invalid': 'invalid',
          '9007199254740993& - 9007199254740992&': '1',
          'Str(1 / 7)': "' 0.1428571'", '(1 / 7).toStr()': "'0.142857'",
          'Type(Str(1 / 7))': "'String'", 'Type(Str(1 / 7), 3)': "'roString'"
        }, 3);
        const watch = expression => adapter.customRequest('evaluate', { frameId: frame.id, expression, context: 'watch' });
        await assert.rejects(watch('scale + )'), /BrightScript.*syntax/i);
        await assert.rejects(watch('3 / 0'), /BrightScript.*division by zero/i);
        await assert.rejects(watch('"7" = 7'), /BrightScript.*type mismatch/i);
        await assert.rejects(watch('window.location.href'), /BrightScript.*window/i);
        await assert.rejects(watch('key = "changed" : scale++'), /BrightScript/i);
        assert.equal((await watch('key')).result, "'right'");
        assert.equal((await watch('scale')).result, '11');
        const { locals: localValues, args } = await inspect({ adapter, frame });
        assert.deepEqual(localValues, {});
        for (const [name, value] of Object.entries(expected)) {
          assert.equal(args[name].value, value, name);
        }
        await step('continue');
      }
      await stop();

      const script = vscode.Uri.file(path.join(workspace, 'Channel', source));
      await vscode.window.showTextDocument(script);
      // Reach the call by stepping from the preceding statement, not by
      // binding directly to a generated dispatch column.
      bind(script, 3);
      await step('start');
      const page = await attach(session.configuration.url);
      await page.waitForLoadState('networkidle');
      const right = page.keyboard.press('ArrowRight');
      await check(script.fsPath, 3, 'onKeyEvent', { key: "'right'" });
      await step('stepOver');
      await check(script.fsPath, 5, 'onKeyEvent', {
        key: "'right'", press: 'true', handled: 'true', 'm.count': '1', 'm.top.id': "'card'", 'm.top.content.title': "'North pier'"
      });
      await step('stepInto');
      const second = path.join(workspace, 'Channel', other);
      const call = await check(second, 2, 'advance', { action: "'Focus'", direction: "'right'", 'm.count': '1',
        'M.TOP.content.TITLE = "North pier"': 'true' });
      const { stackFrames } = await call.adapter.customRequest('stackTrace', { threadId: call.threadId });
      const caller = stackFrames.find(f => f.source?.path === script.fsPath);
      assert.ok(caller && caller.id !== call.frame.id);
      assert.deepEqual(stackFrames.map(f => f.name), ['advance', 'onKeyEvent']);
      const current = await inspect(call);
      const parent = await inspect({ adapter: call.adapter, frame: caller });
      assert.equal(current.name, parent.name);
      assert.match(current.name, /^m · Demo #\d+ \(card\)$/);
      assert.deepEqual(Object.keys(current.args), ['action', 'direction']);
      assert.deepEqual(Object.keys(parent.args), ['key', 'press']);
      assert.equal(parent.locals.handled.value, 'true');
      assert.equal(current.own.advance.value, 'Demo · components/Other/Shared.brs:1');
      assert.equal(current.inherited.inheritedTitle.value, 'Base · components/Base.xml:3');
      assert.equal(current.inherited.advance, undefined);
      const top = await current.read(current.m.top);
      assert.equal(top.id.value, "'card'");
      assert.equal((await current.read(top.content)).title.value, "'North pier'");
      assert.match(top.focusedChild.value, /cycle/);
      assert.equal(top.focusedChild.variablesReference, 0);
      const callerResult = await call.adapter.customRequest('evaluate', {
        context: 'watch', frameId: caller.id, expression: 'kEy = "right" and handled'
      });
      assert.equal(callerResult.result, 'true');
      await step('stepOver');
      await check(second, 3, 'advance', { result: '2' });
      await step('stepOut');
      await check(script.fsPath, 6, 'onKeyEvent', { 'm.count': '2' });
      await step('continue');
      await right;
      const edit = new vscode.WorkspaceEdit();
      edit.insert(script, new vscode.Position(2, 0), "    ' move breakpoint\n");
      assert.ok(await vscode.workspace.applyEdit(edit));
      await assert.rejects(command(reload), /saved/);
      assert.ok(await vscode.window.activeTextEditor.document.save());
      await until(() => vscode.debug.breakpoints.some(bp =>
        bp.location?.uri.fsPath === script.fsPath && bp.location.range.start.line === 3));
      const old = session.configuration.url;
      await command(reload);
      await assert.rejects(fetch(old));
      const rebuilt = await attach(session.configuration.url);
      await rebuilt.waitForLoadState('networkidle');
      const repeated = rebuilt.keyboard.press('ArrowRight');
      await check(script.fsPath, 4, 'onKeyEvent', { key: "'right'", 'm.top.content.title': "'North pier'" });
      await step('continue');
      await repeated;
      await stop();

      const original = name => vscode.Uri.file(path.join(board, name));
      await vscode.window.showTextDocument(original(task));
      bind(original(task), 15);
      bind(original(scene), 21);
      bind(original(shared), 8);
      await step('start');
      await runCycle(session.configuration.url, 8, 0, original);
      await stop();
      assert.equal(vscode.debug.breakpoints.length, 6);

      const watchFile = vscode.Uri.file(path.join(workspace, 'Watch.brs'));
      await vscode.window.showTextDocument(watchFile);
      bind(watchFile, 13, 19);
      await step('start');
      const { adapter: target, frame } = await check(watchFile.fsPath, 13, 'read', {
        'M.name': "'first'", 'r + F + COUNT%': '12', 'Type(BAG.name)': "'roString'",
        'Type(bag.name, 3)': "'String'", 'Type(items[1])': "'roInvalid'", 'Type(items[2])': "'Invalid'",
        'Type(box(21))': "'roInt'", 'exact.flag': "'present'", 'exact["flag"]': 'invalid',
        'exact.lookupCI("Flag")': "'present'", '16777216.0 + 1.0 = 16777216.0': 'true',
        'false and missing.field = 1': 'false', 'true or 3 / 0 = 1': 'true'
      });
      const watch = expression => target.customRequest('evaluate', { frameId: frame.id, expression, context: 'watch' });
      await assert.rejects(watch('bag.count()'), /Unsupported Watch call/);
      await assert.rejects(watch('items.push(1)'), /Unsupported Watch call/);
      await assert.rejects(watch('items["constructor"]'), /Unsupported Watch field/);
      assert.equal((await watch('bag.name')).result, "'UP'");
      assert.ok((await watch('items')).variablesReference > 0);
      const before = await inspect({ adapter: target, frame });
      assert.deepEqual(Object.keys(before.args), ['R', 'F']);
      assert.equal(before.locals['count%'].value, '2');
      assert.equal(before.m.name.value, "'first'");
      const keys = await before.read(before.locals.exact);
      assert.equal(keys.Flag.value, "'first'");
      assert.equal(keys.FLAG.value, "'present'");
      for (const item of Object.values(keys)) {
        assert.equal((await watch(item.evaluateName)).result, item.value);
      }
      await step('stepOver');
      const after = await inspect(await check(watchFile.fsPath, 14, 'read', { 'M.name': "'second'", 'items.count()': '2' }));
      assert.equal(after.m.name.value, "'second'");
      assert.notEqual(before.name, after.name);
      const slots = await after.read(after.locals.items, { filter: 'indexed', start: 1, count: 1 });
      assert.deepEqual(Object.keys(slots), ['1']);
      assert.equal(slots[1].type, 'roInvalid');
      assert.equal(slots[1].value, 'invalid');
      await step('continue');
      const caught = await inspect(await check(watchFile.fsPath, 19, 'read', { 'ERR.message': "'handled'", 'M.name': "'second'" }));
      assert.equal((await caught.read(caught.locals.err)).message.value, "'handled'");
      const self = (await caught.read(caught.locals.bag)).self;
      assert.match(self.value, /cycle/);
      assert.equal(self.variablesReference, 0);
      await step('continue');
      await stop();

      // The same built-in debugger on a regular JS launch keeps JavaScript
      // expressions, even with the extension active and BRS breakpoints set.
      const profile = path.join(dir, 'plain-edge');
      assert.ok(await vscode.debug.startDebugging(undefined, {
        name: 'JS control', type: 'pwa-msedge', request: 'launch', url: jsURL,
        env: { HOME: os.userInfo().homedir }, userDataDir: profile
      }));
      await until(() => paused.length);
      const plain = paused.shift();
      const stack = await plain.adapter.customRequest('stackTrace', { threadId: plain.threadId });
      const jsValue = await plain.adapter.customRequest('evaluate', {
        frameId: stack.stackFrames[0].id, expression: 'typeof answer === "number" && answer === 6', context: 'watch'
      });
      assert.equal(jsValue.result, 'true');
      await step('continue');
      await vscode.debug.stopDebugging(session);
      session = undefined;
      result.jsWatch = jsValue.result;
      return;
    }

    // An existing launch configuration wins even with a BrightScript editor active.
    let selected;
    disposables.push(vscode.debug.registerDebugConfigurationProvider('pwa-node', {
      resolveDebugConfiguration(_, config) { selected = config.name; return undefined; }
    }));
    await step('start');
    assert.equal(selected, 'Existing launch');
    assert.equal(session, undefined);
    cancelLaunch = true;
    await assert.rejects(simulator(file), /Microsoft Edge debugger/);
    assert.equal(fs.existsSync(path.dirname(cancelled.userDataDir)), false);
    await assert.rejects(fetch(cancelled.url));
    assert.equal((await simulator(file)).fsPath, file);
    await check(file, 4, 'Main', { 'launch.key': "'right'", amount: '4' });
    const standalone = session;
    const unsaved = new vscode.WorkspaceEdit();
    unsaved.insert(vscode.Uri.file(file), new vscode.Position(0, 0), "' unsaved edit\n");
    assert.ok(await vscode.workspace.applyEdit(unsaved));
    await assert.rejects(simulator(file), /saved/);
    await command('workbench.action.files.revert');
    await simulator(file);
    assert.equal(session.id, standalone.id);
    await step('continue');
    await step('restart');
    await check(file, 4, 'Main', { 'launch.key': "'right'", amount: '4' });
    await step('continue');

    // Two roots can debug independently. Bind a nested file by its complete
    // workspace path without first opening it in an editor.
    bind(vscode.Uri.file(stagedFile), 5);
    await simulator(staged);
    const stagedURL = session.configuration.url;
    assert.notEqual(stagedURL, standalone.configuration.url);
    const stagePage = await attach(stagedURL);
    await stagePage.waitForLoadState('networkidle');
    const stageInput = stagePage.keyboard.press('ArrowRight');
    await check(stagedFile, 5, 'onKeyEvent', { key: "'right'", press: 'true', 'm.top.id': "'card'" });
    await step('continue');
    await stageInput;
    const invalid = path.join(staged, 'source/invalid.brs');
    fs.writeFileSync(invalid, 'sub broken()\n x = )\nend sub');
    await assert.rejects(command(reload), /invalid.brs:2:/);
    assert.ok((await fetch(stagedURL)).ok);
    fs.unlinkSync(invalid);
    await stop();
    await assert.rejects(fetch(stagedURL));
    assert.ok((await fetch(standalone.configuration.url)).ok);
    session = standalone;
    await command(reload);
    await check(file, 4, 'Main', { 'launch.key': "'right'", amount: '4' });
    assert.notEqual(session.id, standalone.id);
    await assert.rejects(fetch(standalone.configuration.url));
    await step('continue');
    const restartedURL = session.configuration.url;
    await stop();
    await assert.rejects(fetch(restartedURL));
    assert.equal(vscode.debug.breakpoints.length, 2);
    vscode.debug.removeBreakpoints(vscode.debug.breakpoints);

    const zipped = await simulator(path.join(workspace, 'channel.zip'), 'pkg:/' + source);
    assert.notEqual(zipped.fsPath, stagedFile);
    const ownedURL = session.configuration.url;
    const zipPage = await attach(ownedURL);
    await command('type', { text: '!' });
    assert.equal(vscode.window.activeTextEditor.document.isDirty, false);
    bind(zipped, 5);
    await until(() => bindings.some(group => group.some(bp => bp.verified && bp.source?.path === zipped.fsPath && bp.line === 5)));
    const zipInput = zipPage.keyboard.press('ArrowRight');
    await check(zipped.fsPath, 5, 'onKeyEvent', { key: "'right'", press: 'true', 'm.count': '1' });
    await step('continue');
    await zipInput;
    await stop();
    await assert.rejects(fetch(ownedURL));
    assert.equal(fs.existsSync(zipped.fsPath), false);
    assert.equal(vscode.debug.breakpoints.length, 0);
    bindings.length = 0;
    // Manual attach stays available and keeps the external server alive.
    await vscode.window.showTextDocument(vscode.Uri.file(file));
    bind(vscode.Uri.file(file), 3, 4, 11);
    await command('vsc-hosanna-ui.debugPreview', brsURL);
    await check(file, 4, 'Main', { 'launch.key': "'right'", amount: '4' });
    await step('stepOver');
    await check(file, 5, 'Main', { amount: '4' });
    await step('continue');
    await check(file, 11, 'Caption', { 'items[0]': "'hello'", 'm.title': "'Scene'", index: '0' });
    await step('continue');
    const doc = await vscode.workspace.openTextDocument(file);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, doc.lineAt(1).range, "    ' edited upstream\n    amount = 6");
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.ok(await doc.save());
    // VS Code publishes gutter movements asynchronously after the edit.
    function workspacePoints() {
      return vscode.debug.breakpoints.filter(bp => bp.location?.uri.fsPath === file).map(bp => bp.location.range.start.line + 1);
    }
    await until(() => workspacePoints().includes(5) && workspacePoints().includes(12));
    await assert.rejects(command(reload, brsURL), /saved/);
    await command(reload, changedURL);
    await check(file, 5, 'Main', { 'launch.key': "'right'", amount: '6' });
    await step('continue');
    await check(file, 12, 'Caption', { 'items[0]': "'hello'" });
    await step('continue');
    await stop();
    assert.ok((await fetch(changedURL)).ok);
    assert.deepEqual(workspacePoints().sort((a, b) => a - b), [4, 5, 12]);
    vscode.debug.removeBreakpoints(vscode.debug.breakpoints);

    const first = await command('vsc-hosanna-ui.debugPreview', zipURL, 'pkg:/' + source);
    const second = await open(other);
    assert.notEqual(first.fsPath, second.fsPath);
    assert.equal((await open(source)).fsPath, first.fsPath);
    assert.equal(vscode.window.activeTextEditor.document.getText(), channel[source]);
    await command('type', { text: '!' });
    assert.equal(vscode.window.activeTextEditor.document.isDirty, false);
    bind(first, 4, 5);
    await until(() => bindings.some(([empty, bound]) => !empty?.verified && bound?.verified &&
      bound.source.path === first.fsPath && bound.line === 5));
    const page = await attach(zipURL);
    const right = () => page.keyboard.press('ArrowRight');
    const input = right();
    await check(first.fsPath, 5, 'onKeyEvent', { key: "'right'", press: 'true', handled: 'true', 'm.top.id': "'card'", 'm.count': '1' });
    await step('stepInto');
    await check(second.fsPath, 2, 'advance', { action: "'Focus'", direction: "'right'", 'm.count': '1' });
    await step('stepOver');
    await check(second.fsPath, 3, 'advance', { result: '2' });
    await step('stepOut');
    await check(first.fsPath, 6, 'onKeyEvent', { 'm.count': '2' });
    await step('continue');
    await input;
    const next = right();
    await check(first.fsPath, 5, 'onKeyEvent', { 'm.count': '2' });
    await step('continue');
    await next;
    await page.reload({ waitUntil: 'networkidle' });
    const again = right();
    await check(first.fsPath, 5, 'onKeyEvent', { 'm.count': '1' });
    await step('continue');
    await again;
    await stop();
    assert.equal(vscode.debug.breakpoints.length, 0);
    assert.equal(fs.existsSync(first.fsPath), false);

    async function runCycle(url, expectedLine, offset, sourceFor = open) {
      const sceneFile = await sourceFor(scene), taskFile = await sourceFor(task), card = await sourceFor(shared);
      const page = await attach(url);
      await page.getByText('Ready').first().waitFor();
      await until(() => bindings.some(group => group.some(bp =>
        bp.verified && bp.source?.path === card.fsPath && bp.line === expectedLine)));
      const input = page.keyboard.press('ArrowRight');
      await check(taskFile.fsPath, 15, 'work', { 'm.top.request': '1', 'm.top.result': '0' });
      await step('stepOver');
      const worker = await inspect(await check(taskFile.fsPath, 16, 'work', { value: '1' }));
      assert.match(worker.name, /^m · Worker #\d+$/);
      assert.equal(worker.locals.value.value, '1');
      assert.equal(worker.locals.message.type, 'roSGNodeEvent');
      assert.equal((await worker.read(worker.m.top)).request.value, '1');
      await step('continue');
      await check(taskFile.fsPath, 17, 'work', { value: '1', 'm.top.state': "'run'",
        'm.top.REQuest = vALue and message.GetData() <> 0': 'true' });
      await step('stepOver');
      await check(taskFile.fsPath, 19, 'work', { value: '1' });
      await step('continue');
      const observer = await inspect(await check(sceneFile.fsPath, 21, 'showResult', { amount: '1', 'm.worker.result': '1',
        'aMount = Event.getData() and m.top.subType() = "Board"': 'true',
        'GetGlobalAA().worker.result = aMount': 'true',
        'event.getField()': "'result'", 'm.top.findNode("West").bias': '10' }, 7));
      assert.match(observer.name, /^m · Board #\d+$/);
      assert.equal(observer.args.event.type, 'roSGNodeEvent');
      assert.equal(observer.locals.amount.value, '1');
      assert.equal(observer.m.worker.value, worker.m.top.value);
      assert.equal(observer.m.global.value, worker.m.global.value);
      await step('stepOver');
      await check(sceneFile.fsPath, 21, 'showResult', { amount: '1' }, 28);
      await step('stepOver');
      await check(sceneFile.fsPath, 22, 'showResult', { caption: "'Round  1'" });
      await step('continue');
      const seen = new Set();
      for (const [id, bias] of [['West', 10], ['East', 20]]) {
        const cardFrame = await inspect(await check(card.fsPath, expectedLine, 'update', {
          'm.top.id': "'" + id + "'", 'm.top.bias': String(bias), 'm.count': '0', total: String(offset + bias + 1),
          'ToTaL - M.Top.Bias': String(offset + 1), 'm.COUNT = 0': 'true'
        }));
        const top = await cardFrame.read(cardFrame.m.top);
        assert.equal(top.id.value, "'" + id + "'");
        assert.equal(top.content.value, '<unavailable>');
        assert.equal(cardFrame.locals.total.value, String(offset + bias + 1));
        assert.equal(cardFrame.m.count.value, '0');
        seen.add(cardFrame.name.match(/Card #(\d+)/)[1]);
        await step('stepOver');
        const next = await inspect(await check(card.fsPath, expectedLine + 1, 'update', {
          'm.top.id': "'" + id + "'", 'm.count': '1', 'm.COUNT = 0': 'false'
        }));
        assert.equal(next.name, cardFrame.name);
        assert.equal(next.m.count.value, '1');
        await step('continue');
      }
      assert.equal(seen.size, 2);
      await input;
      await page.getByText('West ' + (offset + 11)).waitFor();
      await page.getByText('East ' + (offset + 21)).waitFor();
      assert.equal(paused.length, 0);
      return page;
    }

    const original = await command('vsc-hosanna-ui.debugPreview', callbacks, 'pkg:/' + shared);
    bind(await open(task), 15);
    bind(await open(scene), 21);
    bind(original, 8);
    await runCycle(callbacks, 8, 0);
    bind(original, 7); // Replaced by an unrelated statement. Do not rebind it.
    const disabled = new vscode.Location(original, new vscode.Position(2, 0));
    vscode.debug.addBreakpoints([new vscode.SourceBreakpoint(disabled, false, 'm.count > 0')]);
    await assert.rejects(command(reload, 'http://example.invalid/'), /127.0.0.1/);
    assert.ok(fs.existsSync(original.fsPath));
    const updated = await command(reload, rebuilt);
    assert.equal(fs.existsSync(original.fsPath), false);
    assert.notEqual(updated.fsPath, original.fsPath);
    assert.equal(updated.fsPath, (await open(shared)).fsPath);
    assert.equal(vscode.window.activeTextEditor.document.lineAt(8).text.trim(), 'm.count = m.count + 1');
    assert.equal(vscode.debug.breakpoints.length, 4);
    const preserved = vscode.debug.breakpoints.find(bp => !bp.enabled);
    assert.equal(preserved.location.uri.fsPath, updated.fsPath);
    assert.equal(preserved.location.range.start.line, 2);
    assert.equal(preserved.condition, 'm.count > 0');
    const reloaded = await runCycle(rebuilt, 9, 100);
    // The editor updates the gutter before the Edge target acknowledges the
    // removals. Send the next key only once all three files are clear.
    const removed = vscode.debug.breakpoints.map(bp => bp.location.uri.fsPath);
    vscode.debug.removeBreakpoints(vscode.debug.breakpoints);
    await until(() => removed.every(file => cleared.has(file)));
    assert.equal(vscode.debug.breakpoints.length, 0);
    await reloaded.keyboard.press('ArrowRight');
    await reloaded.getByText('West 112').waitFor({ timeout: 5000 });
    await reloaded.getByText('East 122').waitFor({ timeout: 5000 });
    assert.equal(paused.length, 0);
    await stop();
    assert.equal(fs.existsSync(updated.fsPath), false);
  } catch (error) {
    result.error = error.stack + ' after ' + result.stops.join(', ');
  } finally {
    await stop().catch(error => { result.error ??= error.stack; });
    await browser?.close();
    for (const subscription of disposables) { subscription.dispose(); }
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result));
  }
};
