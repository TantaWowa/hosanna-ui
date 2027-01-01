import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { SourceMapConsumer } from 'source-map';

// Bind from the served map, then verify the *actual* location V8 chose.
async function pauseAt(page, logs, source, line, column, expression, expected) {
  const origin = new URL(page.url()).origin;
  const response = await fetch(origin + '/app.js.map');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const map = await response.json();
  const assets = unzipSync(new Uint8Array(await (await fetch(origin + '/assets.zip')).arrayBuffer()));
  assert.deepEqual(Object.keys(assets).filter(path => /\.(?:brs|map|xml)$/i.test(path)), []);
  await page.waitForLoadState('networkidle');
  const session = await page.context().newCDPSession(page);
  try {
    const scripts = new Map();
    session.on('Debugger.scriptParsed', script => scripts.set(script.scriptId, script));
    await session.send('Debugger.enable');
    await SourceMapConsumer.with(map, undefined, async consumer => {
      const pos = consumer.generatedPositionFor({ source, line, column });
      const requested = consumer.originalPositionFor(pos);
      assert.equal(requested.source, source);
      assert.equal(requested.line, line);
      assert.equal(requested.column, column);
      const { breakpointId } = await session.send('Debugger.setBreakpointByUrl', {
        url: origin + '/app.js',
        lineNumber: pos.line - 1,
        columnNumber: pos.column,
      });
      const [[event]] = await Promise.all([
        once(session, 'Debugger.paused', { signal: AbortSignal.timeout(5000) }),
        page.reload({ waitUntil: 'commit' }),
      ]);
      assert.ok(event.hitBreakpoints.includes(breakpointId));
      const { location, callFrameId } = event.callFrames[0];
      assert.equal(scripts.get(location.scriptId).sourceMapURL, 'app.js.map');
      const original = consumer.originalPositionFor({ line: location.lineNumber + 1, column: location.columnNumber });
      assert.equal(original.source, source);
      assert.equal(original.line, line);
      const { result } = await session.send('Debugger.evaluateOnCallFrame', {
        callFrameId,
        expression,
        returnByValue: true,
      });
      assert.deepEqual(result.value, expected);
      logs.length = 0;
      await session.send('Debugger.resume');
    });
  } finally {
    await session.detach();
  }
}

export async function checkSourceMaps(check) {
  await check(
    'Count item.brs',
    'sub Main(launch)\r\n  Count = 40\r\n  Total = Count + 2\r\n  print launch.id + Total.toStr()\r\nend sub',
    async (page, logs, path) => {
      await pauseAt(page, logs, pathToFileURL(path).href, 3, 2, '[$count, $launch.id]', [40, 'Edge']);
      await page.waitForLoadState('networkidle');
      assert.equal(logs.at(-1), 'Edge42');
    }
  );
  const xml = `<component name="Demo" extends="Scene">
    <script><![CDATA[sub Init()
      m.top.id = "Card"
      Report()
    end sub
    sub Report()
      print m.top.id
    end sub]]></script>
  </component>`;
  await check(
    'Card.zip',
    zipSync({
      'source/main.brs': strToU8(`sub Main()
        screen = CreateObject("roSGScreen")
        scene = screen.createScene("Demo")
        screen.show()
      end sub`),
      'components/Demo.xml': strToU8(xml),
      'source/main.brs.map': strToU8('private map'),
    }),
    async (page, logs) => {
      await pauseAt(page, logs, 'pkg:/components/Demo.xml', 4, 6, 'm.top.id', 'Card');
      await page.waitForLoadState('networkidle');
      assert.equal(logs.at(-1), 'Card');
    }
  );
}
