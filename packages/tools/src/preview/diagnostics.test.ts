import { SourceMapGenerator } from 'source-map';
import { expect, it } from 'vitest';
import { PreviewCompiler } from './compiler';
import { runtimeDiagnostic } from './diagnostics';
import { PreviewSourceMap } from './source-map';

const bundle = 'http://127.0.0.1:49950/app.js';
const url = 'pkg:/source/demo.brs';
const map = new SourceMapGenerator({ file: 'app.js' });
map.setSourceContent(url, 'sub Demo()\n  print bad()\nend sub');
map.addMapping({ generated: { line: 3, column: 5 }, original: { line: 2, column: 8 }, source: url, name: 'bad' });
const scopes = new Map([
  [url, [{ name: 'Demo', range: { start: { line: 0, character: 0 }, end: { line: 2, character: 7 } } }]],
]);
const frame = '    at F_demo (' + bundle + ':3:6)';

it('reports parser columns and original text, including CR-only inputs', () => {
  const compiler = new PreviewCompiler('', false, new PreviewSourceMap());
  expect(() => compiler.bind([{ path: 'source/demo.brs', source: 'sub Demo()\r  value = )\rend sub' }])).toThrow(
    "Unexpected token ')'\n\n  at Demo (pkg:/source/demo.brs:2:11)\n     value = )\n             ^"
  );
});

it('maps only this build’s script frames, preserving repeated calls and original names', async () => {
  const stack = [
    frame,
    frame.replace('49950', '49951'),
    frame.replace('/app.js', '/other.js'),
    frame.replace('/app.js', '/app.js?private'),
    frame.replace(':3:6', ':3:5'),
    frame.replace(':3:6', ':4:6'),
    '    at F_demo.next (<anonymous>)',
    frame,
  ].join('\n');
  const text = '  at Demo (pkg:/source/demo.brs:2:9)\n     print bad()\n           ^';
  expect(await runtimeDiagnostic('bad', stack, bundle, map.toString(), scopes)).toBe('bad\n\n' + text + '\n\n' + text);
});

it.each([undefined, '{', '{}'])('keeps generated details without an available source map (%s)', async raw => {
  const text = await runtimeDiagnostic('bad\u001b[2J\r\n', frame, bundle, raw, scopes);
  expect(text).toContain(bundle + ':3:6');
  expect(text).not.toMatch(/Demo|pkg:|\u001b|\r/);
});

it('leaves anonymous functions unnamed without borrowing the outer name', async () => {
  const nested = new Map([
    [url, [...scopes.get(url)!, { range: { start: { line: 1, character: 2 }, end: { line: 1, character: 12 } } }]],
  ]);
  const result = await runtimeDiagnostic('bad', frame, bundle, map.toString(), nested);
  expect(result).toContain('at pkg:/source/demo.brs:2:9');
  expect(result).not.toContain('Demo');
});

it('resolves only the active HST simulator snapshot on the current loopback host', async () => {
  const script = 'http://localhost:5130/__hosanna-preview/current/app.js';
  const hit = frame.replace(bundle, script);
  const text = await runtimeDiagnostic('bad', hit + '\n' + hit.replace('current', 'stale'), script, map.toString(), scopes);
  expect(text.match(/pkg:\/source\/demo\.brs:2:9/g)).toHaveLength(1);
});
