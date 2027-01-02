import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { SourceMapGenerator } from 'source-map';
import { checkExceptions } from './exceptions.mjs';

const cli = ['packages/tools/dist/cli.js', 'preview'];
const main = strToU8(
  'sub Main()\n  s = CreateObject("roSGScreen")\n  scene = s.CreateScene("Test")\n  s.Show()\nend sub'
);

// Exercise the actual CLI, including stderr. Compare the same report with the
// browser's console and overlay, then inspect the generated stack separately.
async function checkFailure(browser, path, input, expected) {
  writeFileSync(path, input);
  const page = await browser.newPage();
  const child = spawn(process.execPath, [...cli, path], { timeout: 15000 });
  const ended = once(child, 'exit');
  let terminal = '';
  child.stderr.on('data', data => (terminal += data));
  try {
    const output = createInterface({ input: child.stdout });
    let origin;
    for await (const line of output) {
      origin = line.match(/^Hosanna preview (http:\/\/127\.0\.0\.1:\d+)\//)?.[1];
      if (origin) break;
    }
    assert.ok(origin, terminal);
    const failures = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') failures.push(message.text());
    });
    const [post] = await Promise.all([
      page.waitForRequest(origin + '/diagnostics', { timeout: 5000 }),
      page.goto(origin + '/?key=local&key=local-test-value'),
    ]);
    assert.doesNotMatch(post.postData(), /local-test-value/);
    assert.ok(!post.headers().referer);
    await page.locator('output').waitFor({ timeout: 5000 });
    const report = await page.locator('output').textContent();
    assert.equal(terminal.trimEnd(), report);
    assert.deepEqual(failures, [report]);
    assert.deepEqual(
      report.split('\n').filter(line => line.startsWith('  at ')),
      expected.map(line => '  at ' + line)
    );
    assert.doesNotMatch(report, /local-test-value|app\.js/);
    await page.locator('summary').click();
    const raw = await page.locator('details pre').innerText();
    assert.match(raw, /app\.js:\d+:\d+/);
    assert.doesNotMatch(raw, /local-test-value/);
    if (path.endsWith('.brs')) {
      const reject = async (override, body = post.postData()) => {
        const headers = {
          origin,
          'content-type': 'application/json',
          'x-preview': post.headers()['x-preview'],
          ...override,
        };
        const response = await fetch(origin + '/diagnostics', { method: 'POST', headers, body });
        assert.equal(await response.text(), '');
        return response.status;
      };
      assert.equal(await reject({ origin: 'https://other.invalid' }), 403);
      assert.equal(await reject({ 'x-preview': 'previous build' }), 404);
      assert.equal(await reject({ 'content-type': 'text/plain' }), 403);
      assert.equal(await reject({}, '{'), 400);
      assert.equal(await reject({}, 'x'.repeat(32769)), 413);
      assert.equal(terminal.trimEnd(), report);
    }
    return report;
  } finally {
    child.kill();
    await ended;
    await page.close();
  }
}

export async function checkDiagnostics(browser, dir, check) {
  await checkExceptions(check);
  const path = join(dir, 'My Script.brs');
  writeFileSync(path, 'sub Main()\r\n  x = )\r\nend sub');
  const invalid = spawnSync(process.execPath, [...cli, path], { encoding: 'utf8', timeout: 10000 });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Unexpected token.*\n\n  at Main \(file:.*My%20Script\.brs:2:7\)\n     x = \)/);
  assert.doesNotMatch(invalid.stderr, /Options:|compiler\.js/);

  const url = pathToFileURL(path).href;
  const report = await checkFailure(
    browser,
    path,
    'sub Main(launch)\n  port = CreateObject("roMessagePort")\n  wait(10, port)\n  Go(launch.key)\nend sub\n' +
      'sub Go(key)\n  throw key\nend sub',
    ['Go (' + url + ':7:3)', 'Main (' + url + ':4:3)']
  );
  assert.match(report, /\[redacted\][\s\S]*throw key\n     \^/);

  // A generated Error is an AA, including a user method named constructor.
  // The handler can change its message, but cannot replace the host stack.
  const rethrown = await checkFailure(
    browser,
    join(dir, 'GeneratedError.zip'),
    zipSync({
      'source/main.brs': strToU8(`sub Main(launch)
  try
    Resolve()
  catch problem
    problem.message = "missing " + launch.key
    throw problem
  end try
end sub
sub Resolve()
  throw hs_Error("offline")
end sub
function hs_Error(text)
  failure = {name:"Error", stack:"forged", constructor: function(value)
    m.message = value
  end function}
  failure.constructor(text)
  return failure
end function`),
    }),
    ['Resolve (pkg:/source/main.brs:10:3)', 'Main (pkg:/source/main.brs:3:5)']
  );
  assert.match(rethrown, /^Error: missing \[redacted\]/);
  assert.doesNotMatch(rethrown, /forged|Cannot convert object/);

  const optional = await checkFailure(
    browser,
    path,
    'sub Main()\n  item = invalid\n  print item?.child.name\nend sub',
    ['Main (' + url + ':3:9)']
  );
  assert.match(optional, /Cannot read a field of invalid[\s\S]*item\?\.child\.name/);

  const transport = await checkFailure(
    browser,
    join(dir, 'Input.zip'),
    zipSync({ 'source/Main.brs': strToU8('sub Main()\n  input = CreateObject("roInput")\n  input.EnableTransportEvents()\nend sub') }),
    ['Main (pkg:/source/Main.brs:3:3)']
  );
  assert.match(transport, /roInput\.enableTransportEvents[\s\S]*input\.EnableTransportEvents\(\)/i);

  // One real throw traverses two upstream links. The caller has no map.
  const generated = 'function ShowCard() {\n  throw "upstream";\n}';
  const original = 'const Caption = () => {\n    const label = <label />;\n    throw "upstream";\n};';
  const sidecar = (source, text, line, column) => {
    const map = new SourceMapGenerator();
    map.setSourceContent(source, text);
    map.addMapping({ source, generated: { line: 2, column: 2 }, original: { line, column } });
    return strToU8(map.toString());
  };
  const standalone = join(dir, 'Generated.brs');
  writeFileSync(standalone + '.map', sidecar('Generated.bs', 'sub Main()\n    throw "upstream"\nend sub', 2, 4));
  await checkFailure(browser, standalone, 'sub Main()\n  throw "upstream"\nend sub', ['Main (pkg:/Generated.bs:2:5)']);

  const upstream = await checkFailure(
    browser,
    join(dir, 'Upstream.zip'),
    zipSync({
      'source/main.brs': strToU8('sub Main()\n  ShowCard()\nend sub'),
      'source/Card.brs': strToU8('sub ShowCard()\n  throw "upstream"\nend sub'),
      'source/Card.brs.map': sidecar('../src/Card.ts', generated, 2, 2),
      'src/Card.ts.map': sidecar('ui/Caption.tsx', original, 3, 4),
    }),
    ['Caption (pkg:/src/ui/Caption.tsx:3:5)', 'Main (pkg:/source/main.brs:2:3)']
  );
  assert.match(upstream, /throw "upstream";\n     \^/);

  const early = await checkFailure(
    browser,
    join(dir, 'EarlyRead.zip'),
    zipSync({
      'source/main.brs': strToU8(`sub Main()
  s = CreateObject("roSGScreen")
  scene = s.CreateScene("Test")
  print scene.ready
  s.Show()
end sub`),
      'components/Test.xml': strToU8(`<component name="Test" extends="Scene">
        <interface><field id="ready" type="boolean"/></interface>
      </component>`),
    }),
    ['Main (pkg:/source/main.brs:4:9)']
  );
  assert.match(early, /ready.*before roSGScreen\.show\(\).*Roku/);

  await checkFailure(
    browser,
    join(dir, 'Observer.zip'),
    zipSync({
      'source/main.brs': main,
      'components/Test.xml': strToU8(`<component name="Test" extends="Scene">
  <interface><field id="counter" type="integer"/></interface>
  <script uri="shared.brs"/>
  <script><![CDATA[sub init()
    m.top.observeField("counter", "Changed")
    m.top.counter = 2
  end sub
  sub Changed()
    Notify()
  end sub]]></script>
  <script uri="shared.brs"/>
</component>`),
      'components/Other.xml': strToU8('<component name="Other" extends="Node"><script uri="shared.brs"/></component>'),
      'components/shared.brs': strToU8('sub Notify()\n  items = []\n  print items.Missing()\nend sub'),
    }),
    [
      'Notify (pkg:/components/shared.brs:3:9)',
      'Changed (pkg:/components/Test.xml:9:5)',
      'init (pkg:/components/Test.xml:6:5)',
      'Main (pkg:/source/main.brs:4:3)',
    ]
  );

  await checkFailure(
    browser,
    join(dir, 'Task.zip'),
    zipSync({
      'source/main.brs': main,
      'components/Test.xml': strToU8(`<component name="Test" extends="Scene"><script><![CDATA[sub init()
    m.task = CreateObject("roSGNode", "Job")
    m.task.control = "RUN"
  end sub]]></script></component>`),
      'components/Job.xml': strToU8(`<component name="Job" extends="Task"><script><![CDATA[sub init()
    m.top.functionName = "runJob"
  end sub
  sub runJob()
    sleep(10)
    FinishJob()
  end sub
  sub FinishJob()
    throw "async"
  end sub]]></script></component>`),
    }),
    ['FinishJob (pkg:/components/Job.xml:9:5)', 'runJob (pkg:/components/Job.xml:6:5)']
  );

  await check(
    'caught.brs',
    'sub Main()\n try\n  throw "handled"\n catch e\n  print "done"\n end try\nend sub',
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, ['done']);
      assert.equal(await page.locator('output').isVisible(), false);
    }
  );
}
