import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { SourceMapConsumer, SourceMapGenerator } from 'source-map';
import { compileWatch } from '../../packages/tools/dist/preview/compiler.js';
import { callbackChannel, scene, shared, task } from './callback-channel.mjs';

// DevTools consumes the source map. A raw CDP client has to translate the
// requested source position and apply the same ignore list itself.
export async function debug(page, verify) {
  await page.waitForLoadState('networkidle');
  const url = new URL('/app.js', page.url()).href;
  const map = await (await fetch(url + '.map')).json();
  // A wrong source-map name here would make DevTools evaluate
  // R.currItemIndex or _read0.currItemIndex instead of the live m.
  assert.ok(!map.names.includes('m'));
  const session = await page.context().newCDPSession(page);
  const send = (method, args) => session.send('Debugger.' + method, args);
  try {
    let scriptId;
    session.on('Debugger.scriptParsed', script => {
      if (script.url === url) scriptId = script.scriptId;
    });
    await send('enable');
    assert.ok(scriptId);
    await SourceMapConsumer.with(map, undefined, async consumer => {
      const ignored = new Set(map.ignoreList.map(i => map.sources[i]));
      const positions = [];
      let skipping = false;
      consumer.eachMapping(({ source, generatedLine, generatedColumn }) => {
        if (ignored.has(source) === skipping) return;
        skipping = !skipping;
        positions.push({ lineNumber: generatedLine - 1, columnNumber: generatedColumn });
      });
      assert.ok(positions.length > 1);
      await send('setBlackboxedRanges', { scriptId, positions });

      const original = loc => consumer.originalPositionFor({ line: loc.lineNumber + 1, column: loc.columnNumber });
      async function bind(source, line) {
        // Reverse lookups can advance to the next active line. V8 can also
        // move a request to a different statement. Reject both movements.
        const pos = consumer.allGeneratedPositionsFor({ source, line })[0];
        if (!pos || consumer.originalPositionFor(pos).line !== line) return;
        const start = { scriptId, lineNumber: pos.line - 1, columnNumber: pos.column };
        const end = { scriptId, lineNumber: pos.line, columnNumber: 0 };
        const { locations } = await send('getPossibleBreakpoints', { start, end });
        const match = locations.find(location => {
          const target = original(location);
          return target.source === source && target.line === line;
        });
        if (!match) return;
        const { lineNumber, columnNumber } = match;
        const result = await send('setBreakpointByUrl', { url, lineNumber, columnNumber });
        assert.deepEqual(result.locations, [{ scriptId, lineNumber, columnNumber }]);
        return result.breakpointId;
      }
      // Never auto-continue a helper frame or repeat a step request. Each
      // original statement must be reached by a single real operation.
      async function paused(action, source, line, name, expression, expected, column) {
        const pending = once(session, 'Debugger.paused', { signal: AbortSignal.timeout(5000) });
        const done = action();
        const [event] = await Promise.race([pending, done.then(() => pending)]);
        const frame = event.callFrames[0];
        assert.equal(frame.location.scriptId, scriptId);
        assert.equal(frame.functionName, name);
        const at = original(frame.location);
        assert.equal(at.source, source);
        assert.equal(at.line, line);
        if (column) assert.equal(at.column + 1, column);
        const { result, exceptionDetails } = await send('evaluateOnCallFrame', {
          callFrameId: frame.callFrameId,
          expression,
          returnByValue: true,
        });
        assert.equal(exceptionDetails, undefined);
        assert.deepEqual(result.value, expected);
        async function locals() {
          const local = frame.scopeChain.find(scope => scope.type === 'local');
          const { result } = await session.send('Runtime.getProperties', {
            objectId: local.object.objectId, ownProperties: true,
          });
          return Object.fromEntries(result.map(({ name, value }) => [name, value?.value]));
        }
        return { hits: event.hitBreakpoints, done, locals };
      }
      await verify(send, bind, paused);
    });
  } finally {
    await session.detach();
  }
}

export async function checkBreakpoints(check) {
  const checkDebug = (name, input, verify) => check(name, input, verify, false, undefined, true);
  const fields = zipSync({
    'source/main.brs': strToU8(`sub Main()
      screen = CreateObject("roSGScreen")
      scene = screen.createScene("Bindings")
      screen.show()
    end sub`),
    'components/Bindings.xml': strToU8(`<component name="Bindings" extends="Scene">
      <interface><field id="keys" type="stringarray"/></interface>
      <script uri="Bindings.brs"/>
    </component>`),
    'components/Bindings.brs': strToU8(`sub init()
  m.top.keys = ["OK", "down"]
  m.top.addField("CoUnt", "integer", false)
  m.top.count = 7
  print m.top.keys[0]
end sub`),
  });
  await checkDebug('Bindings.zip', fields, async page => {
    await debug(page, async (send, bind, paused) => {
      const source = 'pkg:/components/Bindings.brs';
      const id = await bind(source, 5);
      // Inspect one live stop through DevTools, the original BrightScript
      // Watch compiler and the scope rows used by the VS Code extension.
      const state = `(() => {
        const top = JSON.parse(_hstFrame.call(this,{path:[2,0]}))
        return [m.top.keys[0], m.top.count, m.top.getField("count"),
          ${compileWatch('m.top.keys[1]')}, ${compileWatch('m.top.count')},
          ${compileWatch('m.top.count() > m.top.count')},
          top.find(field => field.name === 'keys').value,
          top.find(field => field.name === 'CoUnt').value]
      })()`;
      const hit = await paused(() => page.reload({ waitUntil: 'commit' }), source, 5, 'init', state,
        ['OK', 7, 7, '@roString:down', '@roInt:7', '@Boolean:true', 'roArray(2)', '7']);
      assert.deepEqual(hit.hits, [id]);
      await send('resume');
      await hit.done;
    });
  });
  const references = zipSync({
    'source/main.brs': strToU8(`sub Main()
      screen = CreateObject("roSGScreen")
      scene = screen.createScene("References")
      screen.show()
    end sub`),
    'components/References.xml': strToU8(`<component name="References" extends="Scene">
      <children><Group id="item"/></children><script uri="Moves.brs"/>
    </component>`),
    'components/Moves.brs': strToU8(`sub init()
  target = m.top.findNode("item")
  target.addField("link", "node", false)
  target.link = target
  again = m.top.findNode("item")
  target.addField("bag", "assocarray", false)
  kept = {amount: 23}
  payload = {data: kept}
  transfer(target, payload)
  stop
  print m.count
end sub
sub transfer(target, payload)
  m.count = target.moveIntoField("bag", payload)
end sub`),
  });
  await checkDebug('References.zip', references, async (page, logs) => {
    await debug(page, async (send, bind, paused) => {
      const source = 'pkg:/components/Moves.brs';
      const id = await bind(source, 9);
      assert.ok(id);
      logs.length = 0;
      // Query the same selected-frame scopes as the VS Code adapter. Both
      // handles identify one live instance and the link stops expansion.
      const state = `(() => {
        const read = path => JSON.parse(_hstFrame.call(this,{path}))
        const locals = read([0])
        const link = read([0,0]).find(field => field.name === "link")
        return [locals[0].value === locals[1].value, link.value === locals[0].value + " (cycle)",
          !!link.expandable, target !== again, payload.data.amount]
      })()`;
      const hit = await paused(() => page.reload({ waitUntil: 'commit' }), source, 9, 'init', state, [true, true, false, true, 23]);
      assert.deepEqual(hit.hits, [id]);
      await paused(() => send('stepInto'), source, 14, 'transfer', '[target.id,payload.data.amount]', ['item', 23]);
      const stop = await paused(() => send('resume'), source, 10, 'init',
        '[m.count,kept.amount,target.bag.data.amount,Object.keys(payload).length]', [1, 23, 23, 0]);
      assert.deepEqual(stop.hits, []);
      await send('resume');
      await Promise.all([hit.done, page.waitForLoadState('networkidle')]);
      assert.equal(logs.at(-1), ' 1');
    });
  });

  const locals = readFileSync(new URL('./locals.brs', import.meta.url), 'utf8');
  await checkDebug('locals.brs', locals, async (page, logs, path) => {
    await debug(page, async (send, bind, paused) => {
      const source = pathToFileURL(path).href;
      const id = await bind(source, 5);
      assert.ok(id);
      for (let pass = 0; pass < 2; pass++) {
        logs.length = 0;
        const hit = await paused(
          () => page.reload({ waitUntil: 'commit' }),
          source, 5, 'check', '[key,scale,layout,color,scale+layout+color]', ['right', 11, 22, 33, 66], 3
        );
        assert.deepEqual(hit.hits, [id]);
        const { key, scale, layout, color } = await hit.locals();
        assert.deepEqual({ key, scale, layout, color }, { key: 'right', scale: 11, layout: 22, color: 33 });
        await send('resume');
        await Promise.all([hit.done, page.waitForLoadState('networkidle')]);
        assert.equal(logs.at(-1), 'right 11 22 33');
      }
      assert.equal(readFileSync(path, 'utf8'), locals);
    });
  });

  const standalone = `sub Main(launchArgs)
  m.baseCount = 40
  ' no statement here
  itemCount = m.baseCount + 2
  stop
  screen = CreateObject("roScreen",true,1280,720)
  screen.clear(&h00ff00ff)
  screen.swapBuffers()
  print launchArgs.id + itemCount.toStr()
end sub`;
  await checkDebug('Count items.brs', standalone, async (page, logs, path) => {
    await debug(page, async (send, bind, paused) => {
      const source = pathToFileURL(path).href;
      assert.equal(await bind(source, 3), undefined);
      assert.equal(await bind('pkg:/source/main.brs', 4), undefined);
      const id = await bind(source, 4);
      assert.ok(id);
      logs.length = 0;
      const first = await paused(
        () => page.reload({ waitUntil: 'commit' }),
        source,
        4,
        'Main',
        '[launchArgs.id, m.baseCount]',
        ['Edge', 40]
      );
      assert.deepEqual(first.hits, [id]);
      const stop = await paused(() => send('resume'), source, 5, 'Main', '[itemCount,m.BASEcount]', [42, 40]);
      assert.deepEqual(stop.hits, []);
      await send('resume');
      await Promise.all([first.done, stop.done, page.waitForLoadState('networkidle')]);
      assert.equal(logs.at(-1), 'Edge42');
      assert.deepEqual(
        await page.evaluate(() =>
          Array.from(document.querySelector('canvas').getContext('2d').getImageData(5, 5, 1, 1).data)
        ),
        [0, 255, 0, 255]
      );
      assert.equal(readFileSync(path, 'utf8'), standalone);
    });
  });

  const calls = `sub Main()
  m.count = 0
  for passNumber = 1 to 2
    paint("Focus", passNumber) : after = passNumber
  end for
  paint(label("Back"), after)
  stop
end sub
sub paint(paintAction, passIndex)
  nextCount = m.count + 1
  m.count = nextCount
end sub
function label(labelText)
  sleep(10)
  return labelText
end function`;
  await checkDebug('Calls.brs', calls, async (page, _logs, path) => {
    await debug(page, async (send, bind, paused) => {
      const source = pathToFileURL(path).href;
      const call = await bind(source, 4);
      const nested = await bind(source, 14);
      assert.ok(call && nested);
      const first = await paused(() => page.reload({ waitUntil: 'commit' }), source, 4, 'Main', 'passNumber', 1, 5);
      assert.deepEqual(first.hits, [call]);
      await paused(() => send('stepInto'), source, 10, 'paint', '[paintAction,passIndex,m.count]', ['Focus', 1, 0]);
      await paused(() => send('stepOver'), source, 11, 'paint', 'nextCount', 1);
      // Step Out must stop on the second statement on the same line.
      await paused(() => send('stepOut'), source, 4, 'Main', '[passNumber,m.count]', [1, 1], 34);
      const again = await paused(() => send('resume'), source, 4, 'Main', 'passNumber', 2, 5);
      assert.deepEqual(again.hits, [call]);
      await paused(() => send('stepOver'), source, 4, 'Main', '[passNumber,m.count]', [2, 2], 34);
      const inner = await paused(() => send('resume'), source, 14, 'label', 'labelText', 'Back');
      assert.deepEqual(inner.hits, [nested]);
      const paint = await bind(source, 10);
      assert.ok(paint);
      const outer = await paused(() => send('resume'), source, 10, 'paint', '[paintAction,passIndex]', ['Back', 2]);
      assert.deepEqual(outer.hits, [paint]);
      const stop = await paused(() => send('resume'), source, 7, 'Main', 'm.count', 3);
      assert.deepEqual(stop.hits, []);
      await send('resume');
      await first.done;
    });
  });

  await checkDebug('Callbacks.zip', callbackChannel(), async (page, _logs, path, rebuild) => {
    const worker = 'pkg:/' + task;
    const observer = 'pkg:/' + scene;
    const card = 'pkg:/' + shared;
    async function cycle(line, offset) {
      await debug(page, async (send, bind, paused) => {
        const afterWait = await bind(worker, 15);
        const result = await bind(observer, 21);
        const update = await bind(card, line);
        assert.ok(afterWait && result && update);
        const first = await paused(
          () => page.keyboard.press('ArrowRight'),
          worker, 15, 'work', '[m.top.request, m.top.result]', [1, 0]
        );
        assert.deepEqual(first.hits, [afterWait]);
        await paused(() => send('stepOver'), worker, 16, 'work', 'value', 1);
        const stop = await paused(() => send('resume'), worker, 17, 'work', '[value,m.top.state]', [1, 'run']);
        assert.deepEqual(stop.hits, []);
        await paused(() => send('stepOver'), worker, 19, 'work', 'value', 1);
        const changed = await paused(
          () => send('resume'), observer, 21, 'showResult', '[amount,m.worker.result]', [1, 1], 7
        );
        assert.deepEqual(changed.hits, [result]);
        // The nested stri call is a real location. Its generated type update is not.
        await paused(() => send('stepOver'), observer, 21, 'showResult', 'amount', 1, 28);
        await paused(() => send('stepOver'), observer, 22, 'showResult', 'caption', 'Round  1');
        for (const [id, bias] of [['West', 10], ['East', 20]]) {
          const hit = await paused(
            () => send('resume'),
            card, line, 'update', '[m.top.id,m.top.bias,m.count,total]', [id, bias, 0, offset + bias + 1]
          );
          assert.deepEqual(hit.hits, [update]);
          await paused(() => send('stepOver'), card, line + 1, 'update', '[m.top.id,m.count]', [id, 1]);
        }
        for (const breakpointId of [afterWait, result, update]) await send('removeBreakpoint', { breakpointId });
        await send('resume');
        await first.done;
        await page.getByText('West ' + (offset + 11)).waitFor();
        await page.getByText('East ' + (offset + 21)).waitFor();
        await page.keyboard.press('ArrowRight');
        await page.getByText('West ' + (offset + 12)).waitFor();
        await page.getByText('East ' + (offset + 22)).waitFor();
      });
    }
    await cycle(8, 0);
    const edited = callbackChannel(true);
    await rebuild(edited);
    await page.reload();
    await cycle(9, 100);
    assert.deepEqual(new Uint8Array(readFileSync(path)), edited);
  });

  const callback = `sub Main()
  items = ["outer"]
  card = {
    id: "sample"
    Caption: function(items, target)
      index = 0
      report = m.id + items[index]
      m = target
      sleep(10)
      return report + m.id
    end function
  }
  print card.Caption(["!"], {id: "next"}) + "/" + card.id
end sub`;
  await checkDebug('Methods.brs', callback, async (page, logs, path) => {
    await debug(page, async (send, bind, paused) => {
      const source = pathToFileURL(path).href;
      const id = await bind(source, 7);
      assert.ok(id);
      logs.length = 0;
      const hit = await paused(
        () => page.reload({ waitUntil: 'commit' }),
        source,
        7,
        'Caption',
        '[m.id,items[index]]',
        ['sample', '!']
      );
      assert.deepEqual(hit.hits, [id]);
      await paused(() => send('stepOver'), source, 8, 'Caption', '[report,m.id]', ['sample!', 'sample'], 7);
      await paused(() => send('stepOver'), source, 9, 'Caption', 'm.ID', 'next');
      const resumed = await bind(source, 10);
      assert.ok(resumed);
      const after = await paused(() => send('resume'), source, 10, 'Caption', '[report,m.id]', ['sample!', 'next']);
      assert.equal((await after.locals()).report, 'sample!');
      assert.deepEqual(after.hits, [resumed]);
      await send('resume');
      await Promise.all([hit.done, page.waitForLoadState('networkidle')]);
      assert.equal(logs.at(-1), 'sample!next/sample');
    });
  });

  const original = 'pkg:/source/ui/Counter.bs';
  const sidecar = new SourceMapGenerator({ file: 'Counter.brs' });
  sidecar.setSourceContent('Counter.bs', 'sub Main()\n    count = 42\n    print count\nend sub');
  sidecar.addMapping({ source: 'Counter.bs', generated: { line: 3, column: 2 }, original: { line: 3, column: 4 } });
  const counter = zipSync({
    'source/ui/Counter.brs': strToU8('sub Main()\n  count = 42\n  print count\nend sub'),
    'source/ui/Counter.brs.map': strToU8(sidecar.toString()),
  });
  await checkDebug('Counter.zip', counter, async (page, logs) => {
    await debug(page, async (send, bind, paused) => {
      const id = await bind(original, 3);
      assert.ok(id);
      logs.length = 0;
      const hit = await paused(() => page.reload({ waitUntil: 'commit' }), original, 3, 'Main', 'count', 42);
      assert.deepEqual(hit.hits, [id]);
      await send('resume');
      await Promise.all([hit.done, page.waitForLoadState('networkidle')]);
      assert.equal(logs.at(-1), ' 42');
    });
  });

  const xml = `<component name="Demo" extends="Scene">
  <interface><field id="itemIndex" type="integer" /></interface>
  <children><Label id="caption" text="Ready" /><Label id="status" text="Held" /><Other /></children>
  <script uri="First/Shared.brs" />
  <script><![CDATA[
  sub init()
    m.top.id = "Example"
    m.currItemIndex = 0
    m.top.setFocus(true)
  end sub
  function onKeyEvent(key as String, press as Boolean) as Boolean
    handled = false
    if key <> "right" then return false
    if not press
      print "released"
      m.top.findNode("status").text = "Released " + m.currItemIndex.toStr()
      return true
    end if
    advance()
    handled = true
    return handled
  end function
  ]]></script>
</component>`;
  const input = zipSync({
    'source/main.brs': strToU8(`sub Main()
      screen = CreateObject("roSGScreen")
      scene = screen.createScene("Demo")
      screen.show()
    end sub`),
    'components/Demo.xml': strToU8(xml),
    'components/First/Shared.brs': strToU8(`sub advance()
      m.currItemIndex = m.currItemIndex + 1
      m.top.itemIndex = m.currItemIndex
      if type(m) <> "roAssociativeArray" then throw "missing component"
      m = {top: m.top, index: m.currItemIndex}
      m.top.findNode("caption").text = "Item " + m.index.toStr()
    end sub`),
    'components/Other.xml': strToU8(
      `<component name="Other" extends="Group"><script uri="Second/Shared.brs" /></component>`
    ),
    'components/Second/Shared.brs': strToU8('sub advance()\n  print "other"\nend sub'),
  });
  const releases = logs => logs.filter(line => line === 'released').length;
  await check('Buttons-plain.zip', input, async (page, logs) => {
    await page.keyboard.down('ArrowRight');
    await page.getByText('Item 1').waitFor();
    await page.getByText('Held').waitFor();
    assert.equal(releases(logs), 0);
    await page.keyboard.up('ArrowRight');
    await page.getByText('Released 1').waitFor();
    assert.equal(releases(logs), 1);
  });
  await checkDebug('Buttons.zip', input, async (page, logs, path) => {
    const scene = 'pkg:/components/Demo.xml';
    const shared = 'pkg:/components/First/Shared.brs';
    await debug(page, async (send, bind, paused) => {
      const id = await bind(scene, 19);
      assert.ok(id);
      const other = await bind('pkg:/components/Second/Shared.brs', 2);
      assert.ok(other && other !== id);
      const first = await paused(
        () => page.keyboard.press('ArrowRight'),
        scene,
        19,
        'onKeyEvent',
        '[key,press,handled,m.currItemIndex,m.top.id,m.top.itemIndex]',
        ['right', true, false, 0, 'Example', 0]
      );
      assert.deepEqual(first.hits, [id]);
      await paused(() => send('stepInto'), shared, 2, 'advance', 'm.currItemIndex', 0);
      await paused(() => send('stepOver'), shared, 3, 'advance', '[m.CurrItemIndex,m.top.itemIndex]', [1, 0]);
      const change = await bind(shared, 5);
      assert.ok(change);
      const before = await paused(
        () => send('resume'), shared, 5, 'advance', '[m.top.id,m.currItemIndex]', ['Example', 1], 7
      );
      assert.deepEqual(before.hits, [change]);
      await paused(
        () => send('stepOver'), shared, 6, 'advance', '[m.top.id,m.index,m.currItemIndex===undefined]', ['Example', 1, true]
      );
      await send('removeBreakpoint', { breakpointId: change });
      await paused(
        () => send('stepOut'), scene, 20, 'onKeyEvent', '[handled,m.top.itemIndex,m.currItemIndex]', [false, 1, 1]
      );
      await paused(() => send('stepOver'), scene, 21, 'onKeyEvent', 'handled', true);
      await send('resume');
      await first.done;
      await page.getByText('Item 1').waitFor();
      await page.getByText('Released 1').waitFor();
      assert.equal(releases(logs), 1);

      await send('setBreakpointsActive', { active: false });
      // A native repeat is another tap. A deferred real keyup must not
      // deliver a second release for either of the two keydowns.
      await page.keyboard.down('ArrowRight');
      await page.getByText('Item 2').waitFor();
      await page.getByText('Released 2').waitFor();
      assert.equal(releases(logs), 2);
      await page.keyboard.down('ArrowRight');
      await page.keyboard.up('ArrowRight');
      await page.getByText('Item 3').waitFor();
      await page.getByText('Released 3').waitFor();
      assert.equal(releases(logs), 3);
      await send('setBreakpointsActive', { active: true });
      await send('removeBreakpoint', { breakpointId: id });
      const firstFile = await bind(shared, 2);
      assert.ok(firstFile && firstFile !== other);
      const next = await paused(() => page.keyboard.down('ArrowRight'), shared, 2, 'advance', 'm.top.itemIndex', 3);
      assert.deepEqual(next.hits, [firstFile]);
      // Edge can swallow a physical keyup sent while JS is suspended.
      const release = page.keyboard.up('ArrowRight');
      await send('resume');
      await Promise.all([next.done, release]);
      await page.getByText('Item 4').waitFor();
      await page.getByText('Released 4').waitFor();
      assert.equal(releases(logs), 4);
      assert.deepEqual(new Uint8Array(readFileSync(path)), input);
    });
  });
}
