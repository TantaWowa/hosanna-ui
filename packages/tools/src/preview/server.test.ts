import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SourceMapConsumer } from 'source-map';
import { expect, it } from 'vitest';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import { previewAssets, previewFiles } from './server';

it('serves a stylesheet only when the preview imports CSS', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-styles-'));
  const entry = join(folder, 'input.js');
  try {
    const script = 'export function main() {}';
    writeFileSync(entry, script);
    const plain = await previewFiles(entry);
    expect(plain.routes.get('/')?.[1]).not.toContain('/app.css');
    expect(plain.routes.has('/app.css')).toBe(false);
    expect(plain.routes.has('/app.js.map')).toBe(false);
    const debug = await previewFiles(entry, undefined, true);
    expect(debug.routes).toEqual(plain.routes);
    expect(new TextDecoder().decode(plain.routes.get('/app.js')?.[1] as Uint8Array)).not.toContain('sourceMappingURL');

    writeFileSync(join(folder, 'input.css'), '.keyboard { display: grid }');
    writeFileSync(entry, "import './input.css';\n" + script);
    const styled = await previewFiles(entry);
    expect(styled.routes.get('/')?.[1]).toContain('href="/app.css"');
    expect(styled.routes.get('/app.js')?.[0]).toBe('text/javascript');
    expect(styled.routes.get('/app.css')?.[0]).toBe('text/css');
    expect(new TextDecoder().decode(styled.routes.get('/app.css')?.[1] as Uint8Array)).toContain('.keyboard');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('maps debug parameters to the same names even when runtime and script helpers share them', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-names-'));
  const input = join(folder, 'names.brs');
  // prepareCall is the dispatch helper, script0 the generated script and
  // report the diagnostics callback. None should reserve a BrightScript name.
  const names = ['prepareCall', 'script0', 'report', 'inspectionView', 'window'];
  const signature = 'sub test(' + names.join(', ') + ')';
  const script = `sub Main()
  screen = CreateObject("roSGScreen")
  test(1, 2, 3, 4, 5)
end sub
${signature}
  print ${names.join(', ')}
end sub`;
  try {
    writeFileSync(input, script);
    const { routes } = await previewFiles(input, undefined, true);
    const js = new TextDecoder().decode(routes.get('/app.js')![1] as Uint8Array);
    expect(js).toContain('//# sourceMappingURL=app.js.map');
    const lines = js.split('\n');
    const source = pathToFileURL(input).href;
    await SourceMapConsumer.with(String(routes.get('/app.js.map')![1]), undefined, consumer => {
      expect(consumer.sourceContentFor(source)).toBe(script);
      for (const name of names) {
        const position = { source, line: 5, column: signature.indexOf(name) };
        const generated = consumer.generatedPositionFor(position);
        expect(consumer.originalPositionFor(generated)).toMatchObject({ ...position, name });
        expect(lines[generated.line! - 1].slice(generated.column!).match(/^\w+/)?.[0]).toBe(name);
      }
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('keeps offline responses separate from package scripts and data', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-resources-'));
  try {
    const input = join(folder, 'input.js');
    writeFileSync(input, 'export function main() {}');
    const responses = join(folder, 'offline.zip');
    const files = {
      'source/main.brs': strToU8('sub Main()\nend sub'),
      'source/main.brs.map': strToU8('private map'),
      'components/view.xml': strToU8('<component/>'),
      'feeds/list.xml': strToU8('<list/>'),
    };
    const feed = strToU8('<response/>');
    writeFileSync(
      responses,
      zipSync({ 'https/test.invalid/feed.xml': feed, 'https/test.invalid/file.brs.map?rev=2': strToU8('private map') })
    );
    expect(unzipSync(previewAssets(files, responses).pack())).toEqual({
      'feeds/list.xml': files['feeds/list.xml'],
      'https://test.invalid/feed.xml': feed,
    });
    writeFileSync(responses, zipSync({ 'feeds/list.xml': feed }));
    expect(() => previewAssets(files, responses)).toThrow('Expected http/host/path');
    await expect(previewFiles(input, responses)).rejects.toThrow(
      'Offline resources require BrightScript input'
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('requires a source entry point even when a component defines RunUserInterface', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'preview-entry-'));
  try {
    const input = join(folder, 'missing.zip');
    writeFileSync(
      input,
      zipSync({
        'source/helpers.brs': strToU8('sub helper()\nend sub'),
        'components/Item.xml': strToU8(
          '<component name="Item" extends="Group"><script><![CDATA[sub RunUserInterface()\nend sub]]></script></component>'
        ),
      })
    );
    await expect(previewFiles(input)).rejects.toThrow('Expected RunUserInterface or Main in source/*.brs in missing.zip');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
