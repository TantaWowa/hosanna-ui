import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { runSimulator } from './simulators.mjs';

// A standalone, offline input check independent of any focus implementation.
const zip = zipSync({
  manifest: strToU8('title=Input check\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main(args)
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("InputScene")
    screen.show()
    print "PROBE|launch|" + args.mode
    msg = wait(0, port)
  end sub`),
  'components/InputScene.xml': strToU8(`<component name="InputScene" extends="Scene">
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.setFocus(true)
      end sub
      function onKeyEvent(key, press)
        if press then print "PROBE|key|" + key
        return true
      end function
    ]]></script></component>`),
});
const modules = process.env.BRS_ENGINE_MODULES;
for (const simulator of ['hosanna', 'engine']) {
  test(
    simulator + ' delivers encoded launch arguments and multiple remote inputs between markers',
    { skip: !modules, timeout: 25_000 },
    async t => {
      const output = mkdtempSync(join(tmpdir(), 'sg-inputs-'));
      t.after(() => rmSync(output, { recursive: true, force: true }));
      const probe = {
        resolution: 'hd',
        zip,
        launch: { mode: 'a + b&c' },
        steps: [
          {
            stop: /^PROBE\|launch\|/,
            inputs: [
              { key: 'left', holdMs: 48 },
              { key: 'left', atMs: 150, holdMs: 60 },
              { key: 'select', atMs: 295 },
              { key: 'fastforward', atMs: 550, holdMs: 120 },
            ],
          },
        ],
        stop: /^PROBE\|key\|fastforward$/,
        timeout: 8000,
      };
      const { lines } = await runSimulator({ probe, simulator, modules, output });
      assert.deepEqual(lines, [
        'PROBE|launch|a + b&c',
        'PROBE|key|left',
        'PROBE|key|left',
        'PROBE|key|OK',
        'PROBE|key|fastforward',
      ]);
    }
  );
}
