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

  async function check(input, verify) {
    const page = await browser.newPage();
    const child = spawn(process.execPath, [...cli, ...input, '--debug'], { cwd: root, timeout: 20000 });
    const ended = once(child, 'exit');
    let errors = '';
    child.stderr.on('data', buf => (errors += buf));
    try {
      let origin, sha256, timing;
      for await (const line of createInterface({ input: child.stdout })) {
        if (line.startsWith('Launch timing: ')) timing = line.split(' ').at(-1);
        if (line.startsWith('Channel ZIP SHA-256: ')) sha256 = line.split(' ').at(-1);
        origin = line.match(/^Hosanna preview (http:\/\/127\.0\.0\.1:\d+)\//)?.[1];
        if (origin) break;
      }
      assert.ok(origin, errors);
      assert.equal(timing, input.includes('native') ? 'native' : 'fast');
      assert.match(sha256, /^[a-f0-9]{64}$/);
      const response = await fetch(origin + '/assets.zip');
      assert.equal(response.headers.get('x-hst-channel-sha256'), sha256);
      const assets = unzipSync(new Uint8Array(await response.arrayBuffer()));
      const logs = [];
      page.on('console', message => logs.push(message.text()));
      await page.goto(origin + '/?id=07%20East');
      await verify(page, origin, assets, logs);
    } finally {
      child.kill();
      await ended;
      await page.close();
    }
  }

  await check([], async (page, origin, files, logs) => {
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
  });
  write('rokudeploy.json', JSON.stringify({ files: ['manifest', 'source/**/*', 'components/**/*', 'images/**/*'] }));
  await check(['rokudeploy.json', '--timing', 'native'], async (page, _origin, files, logs) => {
    assert.deepEqual(Object.keys(files).sort(), ['images/sub dir/logo.png', 'manifest']);
    const printed = page.waitForEvent('console', { predicate: message => message.text() === 'a', timeout: 5000 });
    await page.keyboard.press('ArrowRight');
    await printed;
    assert.deepEqual(logs, ['07 East', 'a']);
  });
  write('bsconfig.json', '{"plugins":["./touch.js"]}');
  const ambiguous = spawnSync(process.execPath, cli, { cwd: root, timeout: 10000, encoding: 'utf8' });
  assert.equal(ambiguous.status, 1);
  assert.match(ambiguous.stderr, /Ambiguous.*BrighterScript.*manifest/);
  assert.doesNotMatch(ambiguous.stderr, /Options:| at /);
  const rejectBuild = expected => {
    const result = spawnSync(process.execPath, [...cli, 'bsconfig.json'], {
      cwd: root,
      timeout: 10000,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stderr, /Options:|node_modules/);
    assert.doesNotMatch(result.stdout, /Hosanna preview http/);
  };
  rejectBuild(/Unsupported project hook "plugins"/);
  const files = ['manifest', { src: 'code/**/*.bs', dest: 'source' }, { src: 'images/**/*', dest: 'art' }];
  write('bsconfig.json', JSON.stringify({ files, stagingDir: 'out/channel', outFile: 'out/preview.zip' }));
  const script = 'code/Main route.bs';
  write(script, 'sub Main()\n  broken = )\nend sub');
  rejectBuild(/Main%20route\.bs:2:12/);
  write(
    script,
    `sub Main(args)
  print Studio.Route(args)
end sub
namespace Studio
  function Route(args as object) as string
    return args.id
  end function
end namespace`
  );

  await check(['bsconfig.json'], async (preview, _origin, assets, output) => {
    assert.deepEqual(Object.keys(assets).sort(), ['art/sub dir/logo.png', 'manifest']);
    assert.deepEqual(Buffer.from(assets['art/sub dir/logo.png']), poster);
    await debug(preview, async (send, bind, paused) => {
      assert.deepEqual(output, ['07 East']);
      const source = pathToFileURL(join(root, script)).href;
      const id = await bind(source, 6);
      assert.ok(id);
      const hit = await paused(
        () => preview.reload({ waitUntil: 'commit' }),
        source,
        6,
        'Studio_Route',
        'args.id',
        '07 East',
        5
      );
      assert.deepEqual(hit.hits, [id]);
      await send('removeBreakpoint', { breakpointId: id });
      await send('resume');
      await hit.done;
      await preview.waitForLoadState('networkidle');
    });
    assert.deepEqual(output, ['07 East', '07 East']);
  });
  // A generated project runs its built XML and BRS. Only the local sidecar
  // knows which TypeScript statement made the unsupported call.
  const channel = 'Media/platforms/roku/src/';
  write('Media/platforms/hsconfig-roku.json', '{"cwd":"..","outDir":"platforms/roku/src/components"}');
  write('Media/package.json', '{"scripts":{"build:roku":"node ../touch.js"}}');
  write(channel + 'manifest', 'title=Media');
  write(channel + 'assets/title.txt', 'Ready');
  write(
    channel + 'components/App.xml',
    '<component name="App" extends="Scene"><script uri="pkg:/source/source_0.brs"/>' +
      '<children><Label id="status"/></children></component>'
  );
  write(
    channel + 'source/main.brs',
    `sub Main(args)
  screen = CreateObject("roSGScreen")
  scene = screen.CreateScene("App")
  screen.show()
  print args.id
end sub`
  );
  write(
    channel + 'source/source_0.brs',
    `sub init()
  m.top.findNode("status").text = ReadAsciiFile("pkg:/assets/title.txt")
  m.top.setFocus(true)
end sub
function onKeyEvent(key, press)
  if press and key = "right"
    items = []
    items.Missing()
  end if
  return true
end function`
  );
  const original = 'src/app/Screen.ts';
  const hsc = new SourceMapGenerator({ sourceRoot: '../../../..' });
  hsc.setSourceContent(original, 'function move(items) {\n  items.Missing();\n}');
  hsc.addMapping({ source: original, generated: { line: 8, column: 4 }, original: { line: 2, column: 2 } });
  write(channel + 'source/source_0.brs.map', hsc.toString());
  await check(['Media'], async (page, _origin, assets, logs) => {
    assert.deepEqual(Object.keys(assets).sort(), ['assets/title.txt', 'manifest']);
    await page.getByText('Ready', { exact: true }).waitFor({ timeout: 5000 });
    assert.deepEqual(logs, ['07 East']);
    await page.keyboard.press('ArrowRight');
    const report = page.locator('#brs-error output');
    await report.waitFor({ timeout: 5000 });
    const message = await report.textContent();
    assert.match(message, /roArray\.missing/i);
    assert.ok(message.includes('at move (pkg:/src/app/Screen.ts:2:3)'));
    assert.ok(message.includes('items.Missing();'));
  });
  assert.equal(existsSync(join(root, 'Media/executed')), false);
  assert.equal(existsSync(join(root, 'executed')), false);
  assert.equal(existsSync(join(root, 'out')), false);
}
