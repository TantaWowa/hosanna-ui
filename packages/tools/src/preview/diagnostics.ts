import { stripVTControlCharacters } from 'node:util';
import { util, type Position, type Range } from 'brighterscript';
import { SourceMapConsumer } from 'source-map';
import type { Script } from './input';

export interface ScriptScope {
  range: Range;
  name?: string;
}

function plain(value: string) {
  return stripVTControlCharacters(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
}

function frame(source: string, lines: string[], position: Position, scopes: ScriptScope[]) {
  const { line, character } = position;
  // BrighterScript records outer functions first. A nested anonymous
  // function must not acquire the enclosing function's name.
  const scope = [...scopes].reverse().find(fn => fn.range && util.rangeContains(fn.range, position));
  const location = plain(source) + ':' + (line + 1) + ':' + (character + 1);
  const header = '  at ' + (scope?.name ? plain(scope.name) + ' (' + location + ')' : location);
  const excerpt = lines[line];
  if (!excerpt || character > excerpt.length) return header;
  const indent = Math.min(character, excerpt.length - excerpt.trimStart().length);
  const start = Math.max(indent, character - 100);
  const code = plain(excerpt.slice(start, start + 220));
  return header + '\n     ' + code + '\n     ' + ' '.repeat(character - start) + '^';
}

export class PreviewCompileError extends Error {
  constructor(script: Script, message: string, range?: Range, scopes: ScriptScope[] = []) {
    const source = script.url ?? 'pkg:/' + script.path;
    // SGParser uses a whole-line sentinel when the missing token has no location.
    const details =
      range && range.end.character !== Number.MAX_VALUE
        ? frame(source, (script.original ?? script.source).split(/\r\n?|\n/), range.start, scopes)
        : plain(source);
    super(plain(message) + '\n\n' + details);
  }
}

// Resolve only positions from this preview's exact script. Never open a URL
// or a file named by a browser error. V8 reports one-based UTF-16 columns.
export async function runtimeDiagnostic(
  message: string,
  stack: string,
  bundle: string,
  map: string | undefined,
  scopes: Map<string, ScriptScope[]>
) {
  const generated: { line: number; column: number }[] = [];
  for (const line of stack.split('\n')) {
    const match = /^ +at (?:[^()]* \()?(https?:\/\/[^()\s?#]+\/app\.js):([1-9]\d{0,8}):([1-9]\d{0,8})\)?$/.exec(
      line
    );
    if (match?.[1] === bundle) generated.push({ line: Number(match[2]), column: Number(match[3]) - 1 });
  }
  const frames: string[] = [];
  if (map && generated.length) {
    try {
      await SourceMapConsumer.with(map, undefined, consumer => {
        const files = new Map<string, string[]>();
        for (const pos of generated) {
          const { source, line, column } = consumer.originalPositionFor(pos);
          if (!source) continue;
          const functions = scopes.get(source);
          if (!functions || !line || column == null) continue;
          if (!files.has(source)) files.set(source, consumer.sourceContentFor(source, true)?.split(/\r\n?|\n/) ?? []);
          frames.push(frame(source, files.get(source)!, { line: line - 1, character: column }, functions));
        }
      });
    } catch {
      // An unavailable or malformed map must not hide the underlying failure.
      frames.length = 0;
    }
  }
  if (!frames.length) {
    const locations = generated.map(pos => '  at ' + bundle + ':' + pos.line + ':' + (pos.column + 1));
    frames.push(['No original location available.', ...locations].join('\n'));
  }
  return [plain(message), ...frames].join('\n\n');
}
