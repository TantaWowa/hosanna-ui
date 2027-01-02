import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readStagedChannel, resolvePreviewInput } from './input';
import { previewAssets, previewFiles } from './server';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'Native #1 '));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(name: string, text: string) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

function stage(prefix = '') {
  write(prefix + 'manifest', 'title=Test\nbs_const=enabled=true');
  write(prefix + 'source/nested/main.brs', 'sub Main(args)\n  print args.id\nend sub');
}

it('identifies nested roots without guessing which channel to start', () => {
  stage('one/');
  stage('two/');
  expect(() => resolvePreviewInput(root)).toThrow(/Ambiguous.*one.*two/);
  expect(resolvePreviewInput(join(root, 'two'))).toEqual({ kind: 'staged', path: join(root, 'two') });
  write('two/bsconfig.json', '{}');
  expect(() => resolvePreviewInput(join(root, 'two'))).toThrow(/Ambiguous.*BrighterScript.*manifest/);
  expect(resolvePreviewInput(join(root, 'two/manifest'))).toEqual({ kind: 'staged', path: join(root, 'two') });
});

it.each([
  ['platforms/hsconfig-roku.json', '{}', 'Hosanna'],
  ['hosanna.json', '{"solid-entry":"src/Screen.tsx"}', 'Hosanna with Solid'],
  ['package.json', '{"devDependencies":{"@tantawowa/hosanna-ui":"*"}}', 'Hosanna'],
  ['package.json', '{"dependencies":{"@roku-sdk/solid":"*"}}', 'Solid'],
  ['roku-config.ts', 'throw Error("Do not load")', 'Solid'],
])('recognizes %s with %s without loading code', (marker, text, kind) => {
  write('touch.js', 'throw Error("Do not load")');
  write(marker, text);
  const expected = new RegExp(kind + '.*staged');
  expect(() => resolvePreviewInput(root)).toThrow(expected);
});

it('recognizes the BrighterScript target but rejects its plugin before invoking the compiler', async () => {
  const file = write('bsconfig.json', '{"plugins":["./touch.js"]}');
  write('touch.js', 'throw Error("Do not load")');
  for (const path of [root, file]) {
    expect(resolvePreviewInput(path)).toEqual({ kind: 'BrighterScript', path: file });
    await expect(previewFiles(path)).rejects.toThrow(/Unsupported project hook.*plugins/);
  }
});

it('rejects malformed build metadata without treating that folder as a channel', () => {
  stage();
  write('package.json', '{');
  expect(() => resolvePreviewInput(root)).toThrow(/Invalid package.json/);
  expect(resolvePreviewInput(join(root, 'manifest'))).toEqual({ kind: 'staged', path: root });
});

it('diagnoses incomplete channels and incompatible file inputs', () => {
  write('source/main.brs', '');
  expect(() => resolvePreviewInput(root)).toThrow(/manifest/);
  expect(() => resolvePreviewInput(write('nothing.ts', ''))).toThrow(/Unsupported/);
  write('manifest', 'title=Test');
  write('components', 'wrong type');
  expect(() => resolvePreviewInput(root)).toThrow(/components/);
});

it('does not follow staged links or include hidden files, dependencies or build scripts', async () => {
  stage();
  write('package.json', '{"scripts":{"build":"node touch.js"}}');
  write('touch.js', 'throw Error("Do not load")');
  write('node_modules/demo/index.json', 'private');
  write('.git/config', 'private');
  write('data/.env', 'private');
  write('data/schedule.json', '{}');
  const files = previewAssets(readStagedChannel(root).files).pack();
  expect(Object.keys(unzipSync(files)).sort()).toEqual(['data/schedule.json', 'manifest']);
  symlinkSync(join(root, '.git'), join(root, 'data/escape'), 'dir');
  await expect(previewFiles(root)).rejects.toThrow(/escape/);
});

it('diagnoses a broken component at its editable workspace location', async () => {
  stage();
  const script = write(
    'components/View.xml',
    '<component name="A" extends="Scene"><script><![CDATA[sub init()\n  x = )\nend sub]]></script></component>'
  );
  await expect(previewFiles(root)).rejects.toThrow(pathToFileURL(script).href + ':2:7');
});

it('previews the configured generated Hosanna channel without running the app build', async () => {
  const output = 'platforms/out/TV app/';
  const config = write('platforms/hsconfig-roku.json', JSON.stringify({ cwd: '..', outDir: output + 'components' }));
  write('package.json', '{"scripts":{"build:roku":"node build.js"},"devDependencies":{"@tantawowa/hosanna-ui":"*"}}');
  write('build.js', 'throw Error("Do not load")');
  stage(output);
  write(output + 'assets/demo.txt', 'sample');
  write(
    output + 'components/View.xml',
    '<component name="View" extends="Scene"><script uri="pkg:/source/app.brs"/></component>'
  );
  write(output + 'source/app.brs', 'sub init()\n  print "mounted"\nend sub');
  const selected = { kind: 'generated BrightScript', path: join(root, 'platforms/out/TV app') };
  expect(resolvePreviewInput(root)).toEqual(selected);
  expect(resolvePreviewInput(config)).toEqual(selected);
  const generated = await previewFiles(root, undefined, true, { id: '1 + 2' });
  const staged = await previewFiles(selected.path);
  expect(generated.channel.sha256).toBe(staged.channel.sha256);
  expect(generated.channel.search).toBe('?id=1%20%2B%202');
  expect(generated.channel.sources).toHaveProperty(['components/View.xml']);
  expect(generated.channel.assets).toEqual(['assets/demo.txt']);
  expect(generated.scripts).toBe(2);
  expect(generated.functions).toBeGreaterThan(1);
  expect(generated.channel.paths).toEqual(staged.channel.paths);
});

it('requires an explicit choice when both a native project and HSC output exist', () => {
  const config = write('platforms/hsconfig-roku.json', '{"outDir":"roku/src/components"}');
  stage('platforms/roku/src/');
  mkdirSync(join(root, 'platforms/roku/src/components'));
  write('bsconfig.json', '{}');
  expect(() => resolvePreviewInput(root)).toThrow(/Ambiguous.*BrighterScript.*Hosanna/);
  expect(resolvePreviewInput(config).path).toBe(join(root, 'platforms/roku/src'));
});

it('rejects missing, malformed, untrusted or linked Hosanna output instead of selecting another build', () => {
  const name = 'platforms/hsconfig-roku.json';
  stage('platforms/roku/src/');
  write(name, '{"outDir":"other/components"}');
  expect(() => resolvePreviewInput(root)).toThrow(/Hosanna.*build:roku/);
  write(name, '{');
  expect(() => resolvePreviewInput(root)).toThrow(/Hosanna.*hsconfig-roku.json/);
  write(name, '{"outDir":"../../outside/components"}');
  expect(() => resolvePreviewInput(root)).toThrow(/outside/i);
  write(name, '{"outDir":"link/components"}');
  symlinkSync(join(root, 'platforms/roku/src'), join(root, 'platforms/link'), 'dir');
  expect(() => resolvePreviewInput(root)).toThrow(/link/i);
});
