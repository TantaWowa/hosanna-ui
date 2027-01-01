import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { SourceMapConsumer } from 'source-map';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { startDebugPreview } from './debug-session';
import { resolvePreviewInput } from './input';
import { previewFiles } from './server';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'Preview #1 '));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(name: string, text: string) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

function assets(preview: Awaited<ReturnType<typeof previewFiles>>) {
  return unzipSync(preview.routes.get('/assets.zip')![1] as Uint8Array);
}

it('uses project-relative mappings, manifest constants and the original saved .bs in the editor', async () => {
  const config = write(
    'bsconfig.json',
    `{
    // The normal outputs must be left alone.
    "extends": "configs/base.json",
    "stagingFolderPath": "out/channel",
    "outFile": "out/App.zip",
    "sourceMap": false,
    "manifest": {"bs_const":{"show":true}},
  }`
  );
  write(
    'configs/base.json',
    JSON.stringify({
      rootDir: '../app',
      files: [
        'manifest',
        { src: ['code/**/*.bs'], dest: 'source' },
        '!code/excluded.bs',
        { src: 'art/mark.png', dest: 'images/brand/mark.png' },
      ],
    })
  );
  write('app/manifest', 'title=Choice\nbs_const=show=false');
  write('app/art/mark.png', 'brand');
  write('app/code/excluded.bs', 'invalid source');
  const text = `sub Main(args as Object)
#if show
  print Studio.Route(args)
#else
  print "wrong branch"
#end if
end sub
namespace Studio
  function Route(args as object) as string
    return args.lane
  end function
end namespace`;
  const file = write('app/code/Sub dir/route #1.bs', text);
  const url = pathToFileURL(file).href;
  const sentinel = write('out/channel/existing', 'original');
  expect(resolvePreviewInput(root)).toEqual({ kind: 'BrighterScript', path: config });
  const preview = await previewFiles(config, undefined, true);
  expect(preview.workspaceFiles).toContain(url);
  const data = assets(preview);
  expect(Object.keys(data).sort()).toEqual(['images/brand/mark.png', 'manifest']);
  expect(strFromU8(data.manifest)).toContain('bs_const=show=true');
  expect(strFromU8(data['images/brand/mark.png'])).toBe('brand');
  const map = JSON.parse(preview.routes.get('/app.js.map')![1] as string);
  await SourceMapConsumer.with(map, undefined, consumer => {
    expect(consumer.sourceContentFor(url)).toBe(text);
    for (const [line, column] of [
      [3, 2],
      [10, 4],
    ]) {
      const target = { source: url, line, column };
      expect(consumer.originalPositionFor(consumer.generatedPositionFor(target))).toMatchObject(target);
    }
  });
  const request = { workspace: root, input: root, launch: { lane: 'East Bay' } };
  const session = await startDebugPreview(request);
  try {
    expect(session.files).toContain(url);
    expect(new URL(session.url).searchParams.get('lane')).toBe('East Bay');
    expect(await startDebugPreview({ ...request, previous: session.identity })).toEqual({ identity: session.identity });
  } finally {
    session.server.close();
  }
  expect(readFileSync(file, 'utf8')).toBe(text);
  expect(readFileSync(sentinel, 'utf8')).toBe('original');
  expect(existsSync(join(root, 'out/App.zip'))).toBe(false);
});

it('stages a mapped native Roku channel and disambiguates multiple build targets explicitly', async () => {
  const config = write(
    'rokudeploy.json',
    JSON.stringify({
      rootDir: 'app',
      files: ['manifest', { src: 'main file.brs', dest: 'source/Main.brs' }, { src: 'art/**/*', dest: 'images' }],
    })
  );
  write('app/manifest', 'title=Test');
  write('app/art/brand/mark.png', 'brand');
  const file = write('app/main file.brs', 'sub Main()\n  print "ready"\nend sub');
  write('app/private.json', 'unrelated');
  const preview = await previewFiles(root);
  expect(Object.keys(assets(preview)).sort()).toEqual(['images/brand/mark.png', 'manifest']);
  expect(preview.workspaceFiles).toEqual([pathToFileURL(file).href]);
  const bsconfig = write('bsconfig.json', '{}');
  expect(() => resolvePreviewInput(root)).toThrow(/Ambiguous/);
  expect(resolvePreviewInput(config).path).toBe(config);
  expect(resolvePreviewInput(bsconfig).path).toBe(bsconfig);
});

it('reports invalid BrighterScript at the actual input file before serving anything', async () => {
  write('bsconfig.json', '{}');
  write('manifest', 'title=Test');
  const file = write('source/main.bs', 'sub Main()\n  x = )\nend sub');
  await expect(previewFiles(root)).rejects.toThrow(pathToFileURL(file).href + ':2:7');
});

it.each(['plugins', 'require', 'hooks', 'scripts'])(
  'rejects inherited %s before loading any checkout code',
  async key => {
    write('bsconfig.json', '{"extends":"base.json"}');
    write('base.json', JSON.stringify({ [key]: ['./touch.js'] }));
    write('touch.js', 'require("fs").writeFileSync(__dirname + "/ran", "unexpected")');
    await expect(previewFiles(root)).rejects.toThrow(new RegExp('Unsupported project hook.*' + key));
    expect(existsSync(join(root, 'ran'))).toBe(false);
  }
);

it('rejects unsafe configuration, source and destination paths', async () => {
  write('manifest', 'title=Test');
  write('source/main.bs', 'sub Main()\nend sub');
  for (const cfg of [
    { rootDir: '..' },
    { extends: '../outside.json' },
    { files: ['manifest', { src: '../private.txt', dest: 'shared.txt' }] },
    { files: ['manifest', { src: 'source/main.bs', dest: '../main.bs' }] },
    { bslibDestinationDir: '../outside' },
  ]) {
    write('bsconfig.json', JSON.stringify(cfg));
    await expect(previewFiles(root)).rejects.toThrow(/outside|unsafe/i);
  }
  write('bsconfig.json', '{}');
  mkdirSync(join(root, 'shared'));
  symlinkSync(join(root, 'shared'), join(root, 'source/shared'), 'dir');
  await expect(previewFiles(root)).rejects.toThrow(/shared/);
});

it('honors repeated asset mappings and exclusions in a literal workspace path', async () => {
  const config = write(
    'Demo (HD)/rokudeploy.json',
    JSON.stringify({
      files: [
        'manifest',
        'source/**/*',
        { src: 'image.png', dest: 'images/a.png' },
        { src: 'image.png', dest: 'images/b.png' },
        { src: 'extra.png', dest: 'images/a.png' },
        '!source/broken.brs',
      ],
    })
  );
  write('Demo (HD)/manifest', 'title=Test');
  write('Demo (HD)/source/main.brs', 'sub Main()\nend sub');
  write('Demo (HD)/source/broken.brs', 'not valid');
  write('Demo (HD)/image.png', 'first');
  write('Demo (HD)/extra.png', 'replacement');
  const data = assets(await previewFiles(config));
  expect(strFromU8(data['images/a.png'])).toBe('replacement');
  expect(strFromU8(data['images/b.png'])).toBe('first');
});

it('keeps inline XML positions when BrighterScript reformats XML and adds script imports', async () => {
  write('bsconfig.json', '{"autoImportComponentScript":true}');
  write('manifest', 'title=Test');
  write('source/main.bs', 'sub Main()\nend sub');
  const code = 'sub render()\n  print "render"\nend sub';
  const script = write('components/Card.bs', code);
  const text = `<component name="Card" extends="Group">
 <script type="text/brightscript"><![CDATA[sub init()
  m.top.setFocus(true)
  render()
end sub]]></script>
</component>`;
  const xml = write('components/Card.xml', text);
  const preview = await previewFiles(root, undefined, true);
  const map = JSON.parse(preview.routes.get('/app.js.map')![1] as string);
  await SourceMapConsumer.with(map, undefined, consumer => {
    expect(consumer.sourceContentFor(pathToFileURL(xml).href)).toBe(text);
    expect(consumer.sourceContentFor(pathToFileURL(script).href)).toBe(code);
    const target = { source: pathToFileURL(xml).href, line: 3, column: 2 };
    expect(consumer.originalPositionFor(consumer.generatedPositionFor(target))).toMatchObject(target);
  });
});

it('reports malformed build metadata without printing configuration values', async () => {
  write('bsconfig.json', '{"password":"sensitive-test-setting", "files": }');
  const failure = await previewFiles(root).catch(error => error.message);
  expect(failure).toMatch(/bsconfig\.json:1:/);
  expect(failure).not.toContain('sensitive-test-setting');
});

it('ignores host map directives and keeps sources and source maps out of the asset package', async () => {
  write('bsconfig.json', '{"files":["manifest", "source/**/*"]}');
  write('manifest', 'title=Test');
  const unrelated = write('other.map', 'not a source map');
  const text = 'sub Main()\n  print "ready"\nend sub\n\'//# sourceMappingURL=' + unrelated;
  const script = write('source/main.bs', text);
  write('source/main.bs.map', 'not a source map');
  const preview = await previewFiles(root);
  expect(Object.keys(assets(preview))).toEqual(['manifest']);
  const map = JSON.parse(preview.routes.get('/app.js.map')![1] as string);
  expect(map.sourcesContent[map.sources.indexOf(pathToFileURL(script).href)]).toBe(text);
});
