import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
