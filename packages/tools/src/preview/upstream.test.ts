import { Program, type BrsFile } from 'brighterscript';
import { build } from 'esbuild';
import { strToU8, unzipSync } from 'fflate';
import { SourceMapConsumer, SourceMapGenerator } from 'source-map';
import { expect, it } from 'vitest';
import { runtimeDiagnostic } from './diagnostics';
import { PreviewCompiler } from './compiler';
import { PreviewSourceMap } from './source-map';
import { previewAssets } from './server';

const main = 'sub Main()\n  ShowCard()\nend sub';
const run = 'sub ShowCard()\n  throw "failed"\nend sub';
const ts = 'export function ShowCard() {\n    throw "failed";\n}\n';
const tsx = 'const Caption = () => {\n    const node = <label />;\n    throw "failed";\n};';
const script = 'source/view/Card.brs';
const inputs = { 'source/Main.brs': main, [script]: run };

function makeMap(source: string, text: string, line = 2, column = 4) {
  const map = new SourceMapGenerator();
  map.setSourceContent(source, text);
  map.addMapping({ source, generated: { line: 2, column: 2 }, original: { line, column } });
  return JSON.parse(map.toString());
}

async function preview(files: Record<string, string>, standalone = false) {
  const filesByPath = Object.fromEntries(Object.entries(files).map(([key, text]) => [key, strToU8(text)]));
  const input = Object.entries(files)
    .filter(([path]) => path.endsWith('.brs'))
    .map(([path, source]) => ({
      path,
      source,
      url: standalone ? 'file:///workspace/' + path : undefined,
    }));
  const sourceMap = new PreviewSourceMap();
  const compiler = new PreviewCompiler('', false, sourceMap);
  const program = compiler.bind(input);
  const result = await build({
    stdin: { contents: sourceMap.entry(compiler.code + '\nexport default ' + program.code) },
    write: false,
    outfile: 'app.js',
    bundle: true,
    format: 'esm',
    sourcemap: 'linked',
    sourcesContent: false,
  });
  const map = await sourceMap.bundle(result.outputFiles.find(f => f.path.endsWith('.map'))!.text, filesByPath);
  const js = result.outputFiles.find(f => f.path.endsWith('.js'))!.text;
  return {
    map,
    js,
    scopes: sourceMap.scopes,
    assets: unzipSync(previewAssets(filesByPath).pack(sourceMap.scopes.keys())),
  };
}

it('composes HSC and TSX maps, retains the unmapped caller and resolves diagnostics in the original component', async () => {
  const { map, scopes, assets, js } = await preview({
    ...inputs,
    [script + '.map']: JSON.stringify({ ...makeMap('src/logic/Card.ts', ts), sourceRoot: '../../..' }),
    'src/logic/Card.ts.map': JSON.stringify({ ...makeMap('../ui/Caption.tsx', tsx, 3), file: 'Card.ts' }),
  });
  const source = 'pkg:/src/ui/Caption.tsx';
  const bundle = 'http://127.0.0.1:50001/app.js';
  await SourceMapConsumer.with(map, undefined, async c => {
    expect(c.sourceContentFor(source, true)).toBe(tsx);
    const original = { source, line: 3, column: 4 };
    const generated = c.generatedPositionFor(original);
    expect(c.originalPositionFor(generated)).toMatchObject(original);
    expect(js.split('\n')[generated.line! - 1].slice(generated.column!).trimStart()).toMatch(/^throw /);
    const caller = c.generatedPositionFor({ source: 'pkg:/source/Main.brs', line: 2, column: 2 });
    const stack = [generated, caller].map(p => '    at ' + bundle + ':' + p.line + ':' + (p.column! + 1)).join('\n');
    const text = await runtimeDiagnostic('failed', stack, bundle, map, scopes);
    expect(text).toContain('at Caption (pkg:/src/ui/Caption.tsx:3:5)\n     throw "failed";\n     ^');
    expect(text).toContain('at Main (pkg:/source/Main.brs:2:3)');
  });
  expect(assets).toEqual({});
  expect(js).not.toContain('<label />');
});

it('maps a real BrighterScript namespace only when its source is available locally', async () => {
  const bs = 'namespace Ui\n    sub ShowCard()\n        throw "failed"\n    end sub\nend namespace';
  const program = new Program({ sourceMap: true, rootDir: process.cwd() });
  try {
    const { code, map } = program.setFile<BrsFile>('source/ui/Card.bs', bs).transpile();
    const raw = JSON.parse(map.toString());
    const original = await preview({ 'Card.brs': code, 'Card.brs.map': map.toString() }, true);
    expect(JSON.parse(original.map).sources).toEqual(['file:///workspace/Card.brs']);
    const embedded = await preview(
      {
        'Card.brs': code,
        'Card.brs.map': JSON.stringify({ ...raw, sources: ['Card.bs'], sourcesContent: [bs] }),
      },
      true
    );
    await SourceMapConsumer.with(embedded.map, undefined, c => {
      const original = { source: 'pkg:/Card.bs', line: 3, column: 8 };
      expect(c.sourceContentFor(original.source, true)).toBe(bs);
      expect(c.originalPositionFor(c.generatedPositionFor(original))).toMatchObject(original);
      expect(embedded.scopes.get(original.source)?.[0].name).toBe('ShowCard');
    });
  } finally {
    program.dispose();
  }
});

it('uses available package sources, preserves distinct folders and rejects stale or unavailable links', async () => {
  const view = 'pkg:/source/view/Card.brs';
  const bs = 'sub ShowCard()\n    throw "failed"\nend sub';
  const good = makeMap('Card.bs', bs);
  const stringify = JSON.stringify;
  const cases = [
    '{',
    stringify({ ...good, file: 'Other.brs' }),
    stringify({ ...good, file: '../other/Card.brs' }),
    stringify({ ...good, sourceRoot: 'https://example.invalid' }),
    stringify({ ...good, sources: ['/private/source/Card.bs'] }),
    stringify({ ...good, sources: ['../../../../outside.ts'] }),
    stringify({ ...good, sources: ['file:///private/other.bs'] }),
    stringify({ ...good, mappings: '!' }),
    stringify({ ...good, mappings: ';;;;' + good.mappings }),
    stringify({ ...good, sourcesContent: ['stale'] }),
    stringify({ ...good, sources: ['missing.bs'], sourcesContent: undefined }),
    stringify(makeMap('Card.bs', bs, 2000)),
    stringify(makeMap('Card.bs', bs, 2, 150)),
  ];
  const files = Object.fromEntries(
    cases.flatMap((map, index) => [
      ['source/test' + index + '/Card.brs', run.replace('ShowCard', 'ShowCard' + index)],
      ['source/test' + index + '/Card.brs.map', map],
      ['source/test' + index + '/Card.bs', bs],
    ])
  );
  const { map, assets } = await preview({
    ...inputs,
    ...files,
    [script + '.map']: stringify({ ...good, file: 'Card.brs', sourcesContent: undefined }),
    'source/view/Card.bs': bs,
    'source/other/Card.bs': 'unrelated',
  });
  await SourceMapConsumer.with(map, undefined, c => {
    expect(c.sources.filter(s => s.endsWith('.bs'))).toEqual(['pkg:/source/view/Card.bs']);
    expect(c.sourceContentFor('pkg:/source/view/Card.bs')).toBe(bs);
    expect(c.sourceContentFor(view)).toBe(run);
    for (const index of cases.keys()) {
      const target = { source: 'pkg:/source/test' + index + '/Card.brs', line: 2, column: 2 };
      expect(c.originalPositionFor(c.generatedPositionFor(target))).toMatchObject(target);
    }
  });
  expect(map).not.toMatch(/unrelated|private\/source|example.invalid|outside.ts|private\/other/);
  expect(assets).toEqual({});
});

it('keeps the verified TS frame when a TSX link is absent or broken and preserves media segments', async () => {
  const { map, assets } = await preview({
    ...inputs,
    [script + '.map']: JSON.stringify(makeMap('../generated/Card.ts', ts)),
    'source/generated/Card.ts': ts,
    'source/generated/Card.ts.map': JSON.stringify(makeMap('Card.tsx', tsx, 599)),
    'media/track.ts': 'transport stream',
  });
  await SourceMapConsumer.with(map, undefined, c => {
    const target = { source: 'pkg:/source/generated/Card.ts', line: 2, column: 4 };
    expect(c.originalPositionFor(c.generatedPositionFor(target))).toMatchObject(target);
    expect(c.sources.some(s => s.endsWith('.tsx'))).toBe(false);
  });
  expect(assets).toEqual({ 'media/track.ts': strToU8('transport stream') });
});

it('does not choose between inconsistent source snapshots sharing the same logical path', async () => {
  const { map } = await preview({
    ...inputs,
    'source/Main.brs.map': JSON.stringify(makeMap('src/Shared.ts', ts)),
    [script + '.map']: JSON.stringify(makeMap('../src/Shared.ts', ts.replace('failed', 'different'))),
  });
  await SourceMapConsumer.with(map, undefined, c => {
    expect(c.sources.some(s => s.endsWith('.ts'))).toBe(false);
    for (const path of Object.keys(inputs)) {
      const original = { source: 'pkg:/' + path, line: 2, column: 2 };
      expect(c.originalPositionFor(c.generatedPositionFor(original))).toMatchObject(original);
    }
  });
});
