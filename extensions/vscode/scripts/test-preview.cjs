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

const source = 'components/Mixed Case/Sub/Shared.brs';
const other = 'components/Other/Shared.brs';
const channel = {
  'source/Main.brs': `sub Main()
    screen = CreateObject("roSGScreen")
    scene = screen.CreateScene("Demo")
    screen.show()
  end sub`,
  'components/Demo.xml': `<component name="Demo" extends="Scene">
    <script uri="pkg:/components/mixed Case/sub/Shared.brs"/>
    <script uri="pkg:/components/Other/Shared.brs"/>
    <script><![CDATA[
      sub init()
        m.top.id = "card"
        m.count = 1
        m.top.setFocus(true)
      end sub
    ]]></script>
  </component>`,
  [source]: `function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    handled = true
    ' no executable location
    advance()
    print m.count
    return handled
end function`,
  [other]: `sub advance()
    result = m.count + 1
    m.count = result
end sub`
};

async function launch() {
  const { zipSync, strToU8 } = require('fflate');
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
    const zip = zipSync(Object.fromEntries(Object.entries(channel).map(([k, v]) => [k, strToU8(v)])));
    const brsURL = await start('Launch Case.brs', main);
    const zipURL = await start('channel.zip', zip);
    const profile = path.join(dir, 'profile');
    fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
    fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
      'telemetry.telemetryLevel': 'off', 'git.enabled': false, 'vsc-hosanna-ui.showWelcomeScreen': false,
      'workbench.startupEditor': 'none', 'extensions.autoCheckUpdates': false, 'extensions.autoUpdate': false
    }));
    const child = spawn(code, [
      '--user-data-dir=' + profile, '--extensions-dir=' + path.join(dir, 'extensions'),
      '--extensionDevelopmentPath=' + path.resolve(__dirname, '..'), '--extensionTestsPath=' + __filename,
      '--skip-welcome', '--skip-release-notes', '--disable-updates', '--disable-workspace-trust', workspace
    ], {
      env: { ...process.env, HOME: home, HST_EDITOR_TEST: JSON.stringify({ dir, workspace, zipURL, brsURL }) },
      stdio: 'ignore', timeout: 90000
    });
    const [exit] = await once(child, 'exit');
    const result = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
    assert.equal(result.error, undefined, result.error);
    assert.equal(exit, 0);
    assert.deepEqual(fs.readFileSync(path.join(workspace, 'channel.zip')), Buffer.from(zip));
    assert.equal(fs.readFileSync(path.join(workspace, 'Launch Case.brs'), 'utf8'), main);
    console.log(result);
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
  const { dir, workspace, brsURL, zipURL } = JSON.parse(process.env.HST_EDITOR_TEST);
  assert.equal(vscode.workspace.workspaceFolders[0].uri.fsPath, workspace);
  const result = { code: vscode.version, stops: [] };
  const disposables = [];
  const paused = [];
  const bindings = [];
  const command = (name, ...args) => vscode.commands.executeCommand(name, ...args);
  const open = name => command('vsc-hosanna-ui.openPreviewSource', 'pkg:/' + name);
  const step = name => command('workbench.action.debug.' + name);
  let session, browser;
  function bind(uri, ...lines) {
    vscode.debug.addBreakpoints(lines.map(n =>
      new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(n - 1, 0)))));
  }

  async function check(file, line, name, values) {
    await until(() => paused.length);
    const { adapter, threadId } = paused.shift();
    const frames = (await adapter.customRequest('stackTrace', { threadId })).stackFrames;
    const frame = frames[0];
    assert.equal(frame.source.path, file);
    assert.equal(frame.line, line);
    assert.equal(frame.name.split('.').at(-1), name);
    await until(() => vscode.window.activeTextEditor?.document.fileName === file &&
      vscode.window.activeTextEditor.selection.start.line + 1 === line);
    for (const [expression, expected] of Object.entries(values)) {
      const actual = await adapter.customRequest('evaluate', { frameId: frame.id, expression, context: 'watch' });
      assert.equal(actual.result, expected, expression);
    }
    result.stops.push(name + ':' + line);
  }

  async function stop() {
    if (!session) { return; }
    const profile = session.configuration.userDataDir;
    await vscode.debug.stopDebugging(session);
    await until(() => !fs.existsSync(path.dirname(profile)));
    session = undefined;
  }

  try {
    await vscode.extensions.getExtension('tantawowa.vsc-hosanna-ui').activate();
    const adapter = vscode.extensions.getExtension('ms-vscode.js-debug');
    await adapter.activate();
    result.adapter = adapter.packageJSON.version;
    disposables.push(
      vscode.debug.registerDebugConfigurationProvider('pwa-msedge', {
        resolveDebugConfiguration(_, config) {
          if (config.request === 'launch' && config.userDataDir) {
            assert.equal(config.env.HOME, os.userInfo().homedir);
            config.runtimeArgs = ['--headless=new', '--disable-background-networking',
              '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
            if (config.url === zipURL) { config.runtimeArgs.push('--remote-debugging-port=0'); }
          }
          return config;
        }
      }),
      vscode.debug.onDidStartDebugSession(s => { if (!s.parentSession) { session = s; } }),
      vscode.debug.registerDebugAdapterTrackerFactory('pwa-msedge', {
        createDebugAdapterTracker(adapter) {
          return {
            onDidSendMessage(message) {
              if (message.event === 'stopped') { paused.push({ adapter, threadId: message.body.threadId }); }
              if (message.command === 'setBreakpoints' && message.success) { bindings.push(message.body.breakpoints); }
            }
          };
        }
      })
    );

    const file = path.join(workspace, 'Launch Case.brs');
    await vscode.window.showTextDocument(vscode.Uri.file(file));
    bind(vscode.Uri.file(file), 3, 4, 11);
    await command('vsc-hosanna-ui.debugPreview', brsURL);
    await check(file, 4, 'Main', { 'launch.key': "'right'", amount: '4' });
    await step('stepOver');
    await check(file, 5, 'Main', { amount: '4' });
    await step('continue');
    await check(file, 11, 'Caption', { 'items[0]': "'hello'", 'm.title': "'Scene'", index: '0' });
    await step('continue');
    await stop();
    assert.equal(vscode.debug.breakpoints.length, 3);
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
    const port = fs.readFileSync(path.join(session.configuration.userDataDir, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    browser = await require('playwright').chromium.connectOverCDP('http://127.0.0.1:' + port);
    const page = browser.contexts().flatMap(c => c.pages()).find(page => page.url() === zipURL);
    const right = () => page.keyboard.press('ArrowRight');
    const input = right();
    await check(first.fsPath, 5, 'onKeyEvent', { key: "'right'", press: 'true', handled: 'true', 'm.top.id': "'card'", 'm.count': '1' });
    await step('stepInto');
    await check(second.fsPath, 2, 'advance', { 'm.count': '1' });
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
    await stop();
    assert.equal(vscode.debug.breakpoints.length, 0);
    assert.equal(fs.existsSync(first.fsPath), false);
  } catch (error) {
    result.error = error.stack;
  } finally {
    await stop().catch(error => { result.error ??= error.stack; });
    await browser?.close();
    for (const subscription of disposables) { subscription.dispose(); }
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result));
  }
};
