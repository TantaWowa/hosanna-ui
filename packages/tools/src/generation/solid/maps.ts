// hs:exclude-from-platform roku
import { posix } from 'node:path';
import type { RawSourceMap } from 'source-map';
import * as ts from 'typescript';

// Print the same lowered tree through TypeScript's map emitter. The normal
// printer remains authoritative for HSC input, even if the emitters diverge.
export function viewMap(source: ts.SourceFile, lowered: ts.SourceFile, body: string, linesBefore: number) {
  const emitted = ts.transpileModule(source.text, {
    fileName: source.fileName, transformers: { after: [() => () => lowered] },
    compilerOptions: {
      sourceMap: true, removeComments: true, newLine: ts.NewLineKind.LineFeed,
      target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve,
    },
  });
  if (!emitted.sourceMapText || emitted.outputText.replace(/\/\/# sourceMappingURL=.*$/, '') !== body) return;
  const map: RawSourceMap = JSON.parse(emitted.sourceMapText);
  map.mappings = ';'.repeat(linesBefore) + map.mappings;
  return map;
}

// The first transpile erases SDK types. Trace the printed TS through that
// intermediate file, keeping imports and synthetic glue in generated source.
export async function composeViewMap(output: string, input: string, printed: RawSourceMap, erased: string) {
  const { SourceMapConsumer, SourceMapGenerator } = await import('source-map');
  const original: RawSourceMap = JSON.parse(erased);
  original.sources = ['pkg:/src/' + input.split('/').map(encodeURIComponent).join('/')];
  printed.sources = ['erased.jsx'];
  printed.file = encodeURIComponent(posix.basename(output));
  return SourceMapConsumer.with(printed, undefined, body => SourceMapConsumer.with(original, undefined, source => {
    const map = SourceMapGenerator.fromSourceMap(body);
    map.applySourceMap(source, 'erased.jsx');
    return JSON.stringify({ ...JSON.parse(map.toString()), generatedBy: 'hst generate:solid' });
  }));
}
