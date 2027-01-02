// Run directly after preparing rigs/ and packages/tools. See ownership.md.
// Exercise the JS bridge in its real Vite graph and the same requests from
// a direct-compiled channel. No SG stubs, hardware, external assets or services.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { chromium } from 'playwright';
import { listenPreview, previewFiles } from '../../../packages/tools/dist/preview/server.js';
import { inventory, packages } from './constructors.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';
import { secureInput } from './simulators.mjs';

const names = [...new Set(Object.values(packages).flatMap(pkg => pkg.nodes))].sort();
const requests = [...names, 'InfoLabel', 'RenderableNode', 'DynamicMiniPinPad', 'MissingExampleClass'];
const titles = ['Morning headlines', 'Markets and Weather', 'This afternoon', 'World news'];
const fields = ['itemFocused', 'itemUnfocused', 'itemSelected'];
const view = { width: 1280, height: 720 };

// Only instantiate detached nodes and read back id. Do not invoke playback,
// network, input or commerce services. A warning is a separate observation.
function channel() {
  const main = `sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Ownership")
    screen.show()
    msg = wait(0, port)
  end sub`;
  const xml = `<component name="Ownership" extends="Scene">
  <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x502A82FF"
      menu = m.top.findNode("menu")
      menuBounds = menu.boundingRect()
      menu.translation = [(${view.width} - menuBounds.width) / 2, (${view.height} - menuBounds.height) / 2]
      for each field in ${JSON.stringify(fields)}
        menu.observeField(field, "report")
      end for
      menu.setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if key <> "play" or not press then return false
      for each name in [${requests.map(name => JSON.stringify(name)).join(',\n')}]
        result = "exception"
        parentName = ""
        try
          item = CreateObject("roSGNode", ucase(name))
          if item = invalid
            result = "invalid"
          else
            item.id = "check"
            result = "id-failed"
            parentName = item.parentSubtype(name)
            if item.id = "check" then result = item.subtype()
          end if
        catch e
        end try
        print "NODE|" + name + "|" + result + "|" + parentName
      end for
      return true
    end function
    sub report(event)
      print "EVENT|" + event.getField() + "|" + event.getData().toStr()
    end sub
  ]]></script>
  <children>
    <LabelList id="menu" numRows="5">
      <ContentNode role="content">${titles.map(title => `<ContentNode title="${title}"/>`).join('')}</ContentNode>
    </LabelList>
  </children></component>`;
  return zipSync(
    {
      manifest: strToU8(
        'title=Browser SG ownership\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'
      ),
      'source/main.brs': strToU8(main),
      'components/Ownership.xml': strToU8(xml),
    },
    { mtime: new Date(2000, 0, 1) }
  );
}

// Use the rig's aliases, decorators and generated SDK imports. Middleware
// mode gives the test a private loopback port without starting its CORS helper.
async function serveBridge(folder) {
  const root = fileURLToPath(new URL('../../../rigs/', import.meta.url));
  const vite = createRequire(join(root, 'package.json'))('vite');
  const { config } = await vite.loadConfigFromFile(
    { command: 'serve', mode: 'development' },
    join(root, 'vite.config.ts'),
    root
  );
  const server = createServer();
  const host = await vite.createServer({
    ...config,
    root,
    configFile: false,
    cacheDir: join(folder, 'vite'),
    plugins: config.plugins.filter(plugin => plugin.name !== 'cors-test-server'),
    server: { middlewareMode: true, hmr: { server }, watch: null },
  });
  server.on('request', (req, res) => {
    if (req.url !== '/') return host.middlewares(req, res);
    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end('<!doctype html><style>body{margin:0;background:#502A82}div{position:absolute}</style><body>');
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return { server, host };
  } catch (error) {
    await host.close();
    throw error;
  }
}

async function buildList({ fields, titles, view }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  const menu = CreateObject('roSGNode', 'LabelList');
  document.body.append(menu.div);
  menu.id = 'menu';
  menu.numRows = 5;
  const data = CreateObject('roSGNode', 'ContentNode');
  for (const title of titles) data.createChild('ContentNode').title = title;
  menu.content = data;
  const menuBounds = menu.boundingRect();
  menu.translation = [(view.width - menuBounds.width) / 2, (view.height - menuBounds.height) / 2];
  for (const field of fields)
    menu.observeField(field, event => console.log('EVENT|' + event.getField() + '|' + event.getData()));
  menu.setFocus(true);
  const keys = { ArrowDown: 'down', ArrowUp: 'up', Enter: 'OK' };
  addEventListener('keydown', event => menu.handleKey(keys[event.key], true));
  addEventListener('keyup', event => menu.releaseKey(keys[event.key]));
}

// Run inventory last. Constructing detached JS dialogs can install
// document-level capture listeners, even when the dialog was never shown.
function inspectConstructors(requests) {
  for (const name of requests) {
    let result = 'exception';
    let parentName = '';
    try {
      const node = CreateObject('roSGNode', name.toUpperCase());
      if (!node) result = 'invalid';
      else {
        node.id = 'check';
        parentName = node.parentSubtype(name);
        result = node.id === 'check' ? node.subtype() : 'id-failed';
      }
    } catch {
      // Keep rejected lookups visible alongside invalid and base fallback.
    }
    console.log('NODE|' + name + '|' + result + '|' + parentName);
  }
}

// Use the real JS registry and the same item factory boundary as the XML
// host. A held step can change the item under selection before it lands.
async function checkTargetList(page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  const control = await page.evaluateHandle(() => {
    const list = CreateObject('roSGNode', 'TargetList');
    const set = CreateObject('roSGNode', 'TargetSet');
    const upper = CreateObject('roSGNode', 'TargetGroup');
    document.body.append(list.div);
    set.targetRects = [
      [120, 0, 96, 64],
      [220, 0, 96, 64],
      [320, 0, 96, 64],
    ];
    set.focusIndex = 1;
    list.advanceKey = 'right';
    list.reverseKey = 'left';
    list.setTargetSet(set);
    const cells = new Map();
    list.setItems(5, index => {
      const view = CreateObject('roSGNode', 'Rectangle');
      view.width = 96;
      view.height = 64;
      list.appendChild(view);
      cells.set(index, view);
      return {
        view,
        update() {},
        dispose() {
          list.removeChild(view);
          cells.delete(index);
        },
      };
    });
    const picks = [];
    list.observeField('itemSelected', event => picks.push(event.getData()));
    list.setFocus(true);
    list.handleKey('right', true);
    return { list, upper, cells, picks };
  });
  await page.clock.runFor(1200);
  await control.evaluate(({ list }) => list.releaseKey('right'));
  await page.clock.runFor(800);
  assert.equal(await control.evaluate(({ list }) => list.itemFocused), 4);
  await control.evaluate(({ list }) => list.handleKey('left'));
  await page.clock.runFor(135);
  const result = await control.evaluate(({ list, upper, cells, picks }) => {
    list.handleKey('OK');
    list.handleKey('OK');
    return { picks, upper: upper.itemSelected, x: cells.get(4).div.getBoundingClientRect().x };
  });
  assert.deepEqual(result.picks, [3, 3]);
  assert.equal(result.upper, 0);
  assert.ok(result.x > 220 && result.x < 320, 'Item 4 should still be between slots during reversal');
  await page.clock.runFor(400);
  assert.equal(await control.evaluate(({ list }) => list.itemFocused), 3);
  await control.dispose();
}

async function exercise(browser, server, js) {
  const context = await browser.newContext({ viewport: view, serviceWorkers: 'block' });
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const errors = [],
      events = [],
      nodes = [],
      base = new Set(),
      scripts = new Set();
    await context.routeWebSocket('**/*', socket =>
      js && socket.url().startsWith(origin.replace('http:', 'ws:') + '/') ? socket.connectToServer() : socket.close()
    );
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) {
        errors.push('Nonlocal request');
        return route.abort();
      }
      if (request.resourceType() === 'script') scripts.add(url.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      const text = message.text();
      if (message.type() === 'error') errors.push(text.replace(/\?token=\S+/g, ''));
      if (text.startsWith('EVENT|')) events.push(text.slice(6));
      if (text.startsWith('NODE|')) nodes.push(text.slice(5).split('|'));
      if (text.startsWith('Only base SceneGraph behavior is available for ')) base.add(text.split(' for ').pop());
    });
    await page.goto(origin);
    if (js) await page.evaluate(buildList, { fields, titles, view });
    const frames = [];
    for (const [index, key] of [[0], [1, 'ArrowDown'], [2, 'ArrowDown'], [2, 'Enter'], [1, 'ArrowUp']]) {
      // The DOM can point at the destination before its animation settles.
      if (key) {
        const event = 'EVENT|' + (key === 'Enter' ? 'itemSelected' : 'itemFocused') + '|' + index;
        await Promise.all([
          page.waitForEvent('console', message => message.text() === event),
          page.keyboard.press(key),
        ]);
      }
      await page.waitForFunction(
        title => document.querySelector('[data-focused=true]')?.textContent === title,
        titles[index]
      );
      const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
      const focus = inkBounds(rgb, view.width, [416, 234, 400, 64], (r, g, b) => Math.min(r, g, b) > 180);
      const ink = inkBounds(rgb, view.width, [446, 246, 340, 48], (r, g, b) => Math.max(r, g, b) < 64);
      assert.ok(focus.count > 14000 && ink.count > 250, 'Missing focus fill or title');
      assert.deepEqual(focus.bounds, [426, 244, 806, 296], 'Ultra HD highlight after boundingRect() centering');
      frames.push(rgb);
    }
    if (js) await checkTargetList(page);
    // Console delivery and keyboard dispatch use different protocol messages.
    await Promise.all([
      page.waitForEvent('console', message => message.text().startsWith('NODE|' + requests.at(-1) + '|')),
      js ? page.evaluate(inspectConstructors, requests) : page.keyboard.press('Space'),
    ]);
    assert.deepEqual(errors, []);
    assert.deepEqual(
      nodes.map(([name]) => name),
      requests
    );
    assert.deepEqual(events, [
      'itemFocused|0',
      ...(js ? [] : ['itemFocused|0']), // Additional roSGScreen.show() notification on the Ultra.
      'itemUnfocused|0',
      'itemFocused|1',
      'itemUnfocused|1',
      'itemFocused|2',
      'itemSelected|2',
      'itemUnfocused|2',
      'itemFocused|1',
    ]);
    if (js) {
      assert.ok([...scripts].some(path => path.endsWith('/sg/sg-global-functions-web.ts')));
      assert.ok([...scripts].some(path => path.endsWith('/sg/WebSGNativeRegistry.ts')));
      assert.deepEqual(
        [...scripts].filter(path => /\/web\/preview\/|brighterscript|\/preview\/compiler/i.test(path)),
        []
      );
      console.log('Vite script paths:', scripts.size);
    }
    const subtypes = new Map(nodes);
    const parents = new Map(nodes.map(([name, , parent]) => [name, parent]));
    for (const [name, , , expected] of inventory) {
      const subtype = subtypes.get(name);
      if (expected === undefined || ['exception', 'invalid'].includes(subtype)) continue;
      const actual = (name === subtype ? '' : subtype + ' / ') + parents.get(name);
      assert.equal(actual, expected, (js ? 'JS' : 'BRS') + ' Roku identity of ' + name);
    }
    return { frames, nodes: subtypes, base };
  } finally {
    await context.close();
  }
}

const folder = mkdtempSync(join(tmpdir(), 'sg-ownership-'));
const before = secureInput();
let bridge, channelServer, browser;
try {
  const file = join(folder, 'ownership.zip');
  writeFileSync(file, channel());
  const build = await previewFiles(file);
  assert.deepEqual(
    build.inputs.filter(path =>
      /^(hosanna-ui\/views|hosanna-list)\/|\/sg\/(WebFactoryFunctions|sg-global-functions-web)\./.test(path)
    ),
    []
  );
  assert.ok(build.inputs.some(path => path.endsWith('/sg/WebSGNativeRegistry.ts')));
  console.log('BRS bundle inputs:', build.inputs.length, 'app.js bytes:', build.routes.get('/app.js')[1].length);
  bridge = await serveBridge(folder);
  channelServer = await listenPreview(build, 0);
  browser = await chromium.launch({ channel: 'msedge', env: { ...process.env, HOME: userInfo().homedir } });
  const js = await exercise(browser, bridge.server, true);
  const brs = await exercise(browser, channelServer, false);
  for (const [index, frame] of js.frames.entries()) {
    assert.ok(frame.equals(brs.frames[index]), 'JS and BRS differ at checkpoint ' + index);
  }
  assert.ok(!js.frames[0].equals(js.frames[1]) && !js.frames[1].equals(js.frames[2]), 'Stationary list');
  console.log('Requested | JavaScript subtype | BrightScript subtype | base warning');
  for (const name of requests) {
    console.log([name, js.nodes.get(name), brs.nodes.get(name), brs.base.has(name) ? 'base' : ''].join(' | '));
  }
  for (const result of [js, brs]) {
    // Rejections may become invalid instead of throwing. An invented
    // component must never silently manufacture a successful Group.
    assert.ok(['exception', 'invalid'].includes(result.nodes.get('MissingExampleClass')));
    assert.deepEqual(
      [...result.nodes].filter(([, subtype]) => subtype === 'id-failed'),
      []
    );
    assert.equal(result.nodes.get('RenderableNode'), 'Group');
    for (const name of [
      'Node',
      'Group',
      'Scene',
      'ContentNode',
      'LayoutGroup',
      'MaskGroup',
      'Label',
      'LabelList',
      'MonospaceLabel',
      'MarkupGrid',
      'MarkupList',
      'PosterGrid',
      'RowList',
      'ZoomRowList',
      'TargetGroup',
      'TargetList',
      'TargetSet',
      'Rectangle',
      'Poster',
      'Task',
    ]) {
      assert.equal(result.nodes.get(name), name);
      assert.ok(!result.base.has(name), name);
    }
  }
  assert.equal(brs.nodes.get('ArrayGrid'), 'invalid');
  assert.equal(brs.nodes.get('InfoPane'), 'InfoLabel');
  assert.ok(brs.base.has('DynamicPinPad'));
  console.log('Matched 5 LabelList frames and 8 shared field notifications in Edge', browser.version());
} finally {
  await browser?.close();
  for (const server of [channelServer, bridge?.server]) {
    server?.closeAllConnections();
    server?.close();
  }
  await bridge?.host.close();
  rmSync(folder, { recursive: true, force: true });
  const after = secureInput();
  assert.ok(before || !after, 'Secure Input changed during browser check');
}
