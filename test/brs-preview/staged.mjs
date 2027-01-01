import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { SourceMapConsumer, SourceMapGenerator } from 'source-map';
import { debug } from './breakpoints.mjs';

// Run the built CLI outside the SDK checkout. The directory has no installed
// dependencies, and discovery must never invoke its build hook or plugin.
export async function checkStaged(browser, dir) {
  const root = join(realpathSync(dir), 'Staged #1');
  const cli = [resolve('packages/tools/dist/cli.js'), 'preview'];
  function write(name, text) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  write('manifest', 'title=Test\nbs_const=enabled=true');
  write('package.json', '{"scripts":{"build":"node touch.js"}}');
  write('touch.js', 'require("node:fs").writeFileSync("executed", "unexpected")');
  write(
    'source/nested/main.brs',
    `sub Main(args)
  screen = CreateObject("roSGScreen")
  scene = screen.CreateScene("A")
  screen.show()
  print args.id
end sub`
  );
  write(
    'components/A/View.xml',
    `<component name="A" extends="Scene">
<script uri="code.brs"/>
<script><![CDATA[sub init()
  m.top.setFocus(true)
end sub
function onKeyEvent(key, press)
  if press then show()
  return true
end function]]></script></component>`
  );
  write('components/A/code.brs', 'sub show()\n  print "a"\nend sub');
  write(
    'components/B/View.xml',
    '<component name="B" extends="Group"><script uri="pkg:/components/B/code.brs"/></component>'
  );
  write('components/B/code.brs', 'sub show()\n  print "b"\nend sub');
  const map = new SourceMapGenerator({ file: 'code.brs' });
  map.addMapping({ source: '../../src/B.ts', generated: { line: 2, column: 2 }, original: { line: 2, column: 4 } });
  write('components/B/code.brs.map', map.toString());
  write('src/B.ts', 'function show() {\n    console.log("b");\n}');
  write('media/a.ts', 'segment');
  const poster = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#219674' } })
    .png()
    .toBuffer();
  write('images/sub dir/logo.png', poster);

  const page = await browser.newPage();
  const child = spawn(process.execPath, [...cli, '--debug'], { cwd: root, timeout: 20000 });
  const ended = once(child, 'exit');
  let errors = '';
  child.stderr.on('data', buf => (errors += buf));
  try {
    let origin;
    for await (const line of createInterface({ input: child.stdout })) {
      origin = line.match(/^Hosanna preview (http:\/\/127\.0\.0\.1:\d+)\//)?.[1];
      if (origin) break;
    }
    assert.ok(origin, errors);
    const files = unzipSync(new Uint8Array(await (await fetch(origin + '/assets.zip')).arrayBuffer()));
    assert.deepEqual(Buffer.from(files['images/sub dir/logo.png']), poster);
    assert.deepEqual(Object.keys(files).sort(), ['images/sub dir/logo.png', 'manifest', 'media/a.ts']);
    const url = name => pathToFileURL(join(root, name)).href;
    const output = await (await fetch(origin + '/app.js.map')).json();
    await SourceMapConsumer.with(output, undefined, consumer => {
      for (const [path, line, column] of [
        ['source/nested/main.brs', 5, 2],
        ['components/A/View.xml', 4, 2],
        ['components/A/code.brs', 2, 2],
        ['src/B.ts', 2, 4],
      ]) {
        const target = { source: url(path), line, column };
        const original = consumer.originalPositionFor(consumer.generatedPositionFor(target));
        assert.deepEqual([original.source, original.line, original.column], [target.source, line, column]);
      }
    });
    const logs = [];
    page.on('console', message => logs.push(message.text()));
    await page.goto(origin + '/?id=07%20East');
    await debug(page, async (send, bind, paused) => {
      assert.deepEqual(logs, ['07 East']);
      const source = url('components/A/View.xml');
      const id = await bind(source, 7);
      assert.ok(id);
      const hit = await paused(() => page.keyboard.press('ArrowRight'), source, 7, 'onKeyEvent', '[key,press]', [
        'right',
        true,
      ]);
      assert.deepEqual(hit.hits, [id]);
      await send('removeBreakpoint', { breakpointId: id });
      await send('resume');
      await hit.done;
    });
    assert.deepEqual(logs, ['07 East', 'a']);
  } finally {
    child.kill();
    await ended;
    await page.close();
  }
  write('bsconfig.json', '{"plugins":["./touch.js"]}');
  const ambiguous = spawnSync(process.execPath, cli, { cwd: root, timeout: 10000, encoding: 'utf8' });
  assert.equal(ambiguous.status, 1);
  assert.match(ambiguous.stderr, /Ambiguous.*BrighterScript.*manifest/);
  assert.doesNotMatch(ambiguous.stderr, /Options:| at /);
  assert.equal(existsSync(join(root, 'executed')), false);
}
