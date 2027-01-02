// Run after the bridge setup in ownership.md. These are independent controls.
// The original gallery ZIPs have no observers for the dialog fields.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePair, withBridgePage } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const names = ['Dialog', 'PinDialog', 'KeyboardDialog', 'ProgressDialog'];
const title = 'Browser checks';
const message = 'Options to dismiss';

function channel(resolution) {
  const main = `sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("DialogCheck")
    screen.show()
    msg = wait(0,port)
  end sub`;
  const xml = `<component name="DialogCheck" extends="Scene">
  <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x6080C0FF"
      m.names = ${JSON.stringify(names)}
      m.index = 0
      m.top.setFocus(true)
    end sub
    function onKeyEvent(key,press)
      if not press or key <> "OK" then return false
      kind = m.names[m.index]
      m.index = (m.index + 1) mod 4
      d = createObject("roSGNode",kind)
      d.id = kind
      d.title = "${title}"
      if kind = "Dialog"
        d.message = "${message}"
        d.optionsDialog = true
      end if
      for each field in ["wasClosed","close","text","pin"]
        if d.hasField(field) then d.observeField(field,"report")
      end for
      if kind = "PinDialog"
        d.pinPad.id = "pad"
        for each field in ["itemFocused","pin","focusVisible"]
          d.pinPad.observeField(field,"report")
        end for
      else if kind = "KeyboardDialog"
        d.keyboard.id = "keys"
        d.keyboard.observeField("text","report")
        d.keyboard.textEditBox.id = "edit"
        d.keyboard.textEditBox.observeField("text","report")
        d.keyboard.textEditBox.observeField("cursorPosition","report")
      end if
      m.top.dialog = d
      if not m.top.hasFocus() or d.hasFocus() or not d.isInFocusChain() then print "EVENT|wrong focus"
      if kind = "ProgressDialog"
        m.timer = createObject("roSGNode","Timer")
        m.timer.duration = 3
        m.timer.observeField("fire","finish")
        m.timer.control = "start"
      end if
      return true
    end function
    sub finish()
      m.top.dialog.close = true
    end sub
    sub report(event)
      field = lcase(event.getField())
      v = event.getData()
      if field = "pin" then v = len(v)
      print "EVENT|";event.getNode();"|";field;"|";v
    end sub
  ]]></script></component>`;
  return zipSync(
    {
      manifest: strToU8(
        'title=Dialog checks\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=' + resolution + '\n'
      ),
      'source/main.brs': strToU8(main),
      'components/DialogCheck.xml': strToU8(xml),
    },
    { mtime: new Date(2000, 0, 1) }
  );
}

async function install({ view, names, title, message }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  const { setCurrentWebLaunchSearch } = await import('/src/hosanna-bridge-targets/web/lib/web-launch-state.ts');
  addWebGlobals();
  setCurrentWebLaunchSearch('devicePreview=off');
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height, __hs_expression: 'tv' });
  const scene = CreateObject('roSGNode', 'Scene');
  scene.backgroundURI = '';
  scene.backgroundColor = '#6080C0';
  scene.mount();
  scene.setFocus(true);
  let index = 0;
  const dialogs = names.map(kind => CreateObject('roSGNode', kind));
  addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const dialog = dialogs[index % names.length];
    const kind = names[index++ % names.length];
    dialog.id = kind;
    dialog.title = title;
    if (kind === 'Dialog') {
      dialog.message = message;
      dialog.optionsDialog = true;
    }
    if (index <= names.length) {
      for (const field of ['wasClosed', 'close', 'text', 'pin']) {
        dialog.observeField(field, e => {
          const value = field === 'pin' ? e.getData().length : e.getData();
          console.log('EVENT|' + e.getNode() + '|' + field.toLowerCase() + '|' + (value ?? 'invalid'));
        });
      }
    }
    scene.dialog = dialog;
    if (!scene.hasFocus() || dialog.hasFocus() || !dialog.isInFocusChain()) console.log('EVENT|wrong focus');
    if (kind === 'ProgressDialog')
      setTimeout(() => {
        dialog.close = true;
      }, 3000);
  });
}

async function exercise(browser, server, js, view) {
  return withBridgePage(browser, server, js, view, async (page, origin, scripts) => {
    const events = [];
    page.on('console', msg => {
      if (msg.text().startsWith('EVENT|')) events.push(msg.text().slice(6).replace(/ /g, ''));
    });
    await page.goto(origin);
    if (js) await page.evaluate(install, { view, names, title, message });
    else await page.waitForLoadState('networkidle');
    const dialog = page.getByRole('dialog', { name: title });
    const press = key => page.keyboard.press(key);
    const frames = [];
    const scale = view.height / 720;
    async function capture(hd, fhd) {
      // Measured on 4850X OS 16.0.4, pixel bounds include the outside edge.
      const expected = scale === 1 ? hd : fhd;
      await dialog.waitFor();
      await page.waitForTimeout(180);
      const pixels = await decodeStill(await page.screenshot(), view.width, view.height);
      const panel = inkBounds(
        pixels,
        view.width,
        [0, 0, view.width, view.height],
        (r, g, b) => r >= 40 && g >= 40 && Math.abs(r - b) < 10
      );
      assert.ok(
        panel.bounds?.every((v, i) => Math.abs(v - expected[i]) <= 3),
        'Panel bounds ' + panel.bounds
      );
      assert.ok(
        [26, 25, 59].every((v, i) => Math.abs(pixels[i] - v) <= 3),
        'Backdrop'
      );
      frames.push(pixels);
    }
    await press('Enter');
    await capture([296, 265, 984, 454], [443, 399, 1477, 680]);
    assert.equal(await dialog.getByText(message).count(), 1);
    await press('*');
    assert.equal(await dialog.count(), 0);
    await press('Enter');
    await capture([311, 125, 969, 593], [464, 189, 1455, 891]);
    assert.equal(await dialog.getByText(/hide\/show highlight/).count(), 1);
    const slots = await dialog
      .getByRole('textbox')
      .locator('span')
      .evaluateAll(elements => elements.map(e => e.getBoundingClientRect().width));
    assert.equal(slots.length, 4);
    assert.ok(
      slots.every(w => Math.abs(w - 59 * scale) < 3),
      'PIN slot widths ' + slots
    );
    const active = dialog.locator('button[data-focused]');
    await press('ArrowRight');
    await press('*');
    assert.equal(await active.count(), 0);
    await press('ArrowDown');
    await press('Enter');
    assert.equal(await dialog.getByRole('textbox').textContent(), '•');
    await press('*');
    assert.equal(await active.getAttribute('aria-label'), '5');
    await press('Escape');
    await press('Enter');
    await capture([135, 124, 1145, 596], [201, 187, 1718, 893]);
    const keyboard = frames.at(-1);
    // The Ultra leaves one more pixel of panel below the final row in HD.
    const edge = Math.floor(521 * scale) * view.width + Math.round(415 * scale);
    assert.ok(keyboard[edge * 3 + 1] < 60, 'Last row must end above the panel sample');
    const letters = inkBounds(
      keyboard,
      view.width,
      [330, 302, 413, 212].map(v => Math.round(v * scale)),
      (_, g) => g > 169
    );
    const reference = scale === 1 ? 2034 : 4686;
    assert.ok(Math.abs(letters.count / reference - 1) < 0.12, 'Alphabet weight ' + letters.count);
    await press('ArrowRight');
    await press('ArrowDown');
    assert.equal(await active.getAttribute('aria-label'), 'h');
    await press('Enter');
    assert.equal(await dialog.getByRole('textbox').textContent(), 'h');
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await press('Escape');
    const start = performance.now();
    await press('Enter');
    const ring = page.getByRole('progressbar');
    await ring.waitFor();
    const { width, height } = await ring.evaluate(e => ({ width: e.offsetWidth, height: e.offsetHeight }));
    assert.deepEqual(
      [width, height].map(v => Math.round(v)),
      [80 * scale, 80 * scale]
    );
    const angle = () =>
      ring.evaluate(e => {
        const matrix = new DOMMatrix(getComputedStyle(e).transform);
        return Math.atan2(matrix.b, matrix.a);
      });
    const first = await angle();
    await page.waitForTimeout(500);
    const delta = ((await angle()) - first + 2 * Math.PI) % (2 * Math.PI);
    assert.ok(Math.abs(delta - Math.PI / 2) < 0.45, 'Clockwise quarter turn ' + delta);
    await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), undefined, { timeout: 4500 });
    assert.ok(Math.abs(performance.now() - start - 3000) < 300, 'Timed dismissal at ' + (performance.now() - start));
    await press('Enter');
    await capture([296, 265, 984, 454], [443, 399, 1477, 680]);
    assert.ok(frames[0].equals(frames.at(-1)), 'Reopen after timer');
    await press('Escape');
    assert.equal(await dialog.count(), 0);
    if (js) assert.ok(![...scripts].some(path => path.includes('/web/preview/')));
    // The Ultra publishes the dialog value before the entry and its edit box.
    assert.deepEqual(events, [
      'Dialog|wasclosed|invalid',
      ...(js
        ? []
        : [
            'pad|itemfocused|0',
            'pad|focusvisible|true',
            'pad|itemfocused|1',
            'pad|focusvisible|false',
            'pad|itemfocused|4',
          ]),
      'PinDialog|pin|1',
      ...(js ? [] : ['pad|pin|1', 'pad|focusvisible|true']),
      'PinDialog|wasclosed|invalid',
      'KeyboardDialog|text|h',
      ...(js ? [] : ['keys|text|h', 'edit|text|h', 'edit|cursorposition|1']),
      'KeyboardDialog|wasclosed|invalid',
      'ProgressDialog|close|true',
      'ProgressDialog|wasclosed|invalid',
      'Dialog|wasclosed|invalid',
    ]);
    return frames;
  });
}

for (const resolution of ['hd', 'fhd']) {
  const view = resolution === 'hd' ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
  await withBridgePair(channel(resolution), async ({ browser, jsServer, channelServer }) => {
    const js = await exercise(browser, jsServer, true, view);
    const brs = await exercise(browser, channelServer, false, view);
    for (const i of [0, 1, 2]) assert.ok(js[i].equals(brs[i]), names[i] + ' JS/BRS frame difference');
    console.log(resolution, 'four legacy dialogs, matched input, focus, events, timer and reopen');
  });
}
