import { basename, isAbsolute } from 'node:path';
import type { Unzipped } from 'fflate';
import { SourceMapConsumer, SourceMapGenerator, SourceNode, type Mapping } from 'source-map';
import type { Script } from './compiler';
import type { ScriptScope } from './diagnostics';
import { composeUpstream, type PreviewSource, type ProjectMap } from './upstream';

const helper = 'hst:/preview-runtime.js';
const internal = 'hst:/preview-internal';

// A file URL passed through esbuild becomes relative to the output directory.
// Give each input a build-local identity and restore its exact URL after bundling.
export class PreviewSourceMap {
  constructor(readonly debug = false) {}

  private readonly sources = new Map<string, PreviewSource>();
  private readonly fragments: SourceNode[] = [];

  // The direct compiler composes strings, including nested calls and tagged
  // values. Hold each mapped fragment in a SourceNode until its parent is
  // assembled. A NUL cannot occur in an identifier or a JSON-escaped literal.
  private expand(code: string) {
    if (!code.includes('\0')) return code;
    return code.split('\0').map((part, i) => (i % 2 ? this.fragments[Number(part)] : part));
  }

  // Mark generated setup as ignored, and prevent the last mapped parameter
  // from being displayed as the name of every generated local in DevTools.
  generated(code: string, mode: 'ignore' | 'unmapped' = 'ignore') {
    if (!this.debug) return code;
    const fragment = new SourceNode(1, 0, mode === 'unmapped' ? internal : helper, this.expand(code));
    return '\0' + (this.fragments.push(fragment) - 1) + '\0';
  }

  readonly scopes = new Map<string, ScriptScope[]>();
  backtrace?: { files: string[]; lines: number[][] };

  includeBacktrace() {
    this.backtrace ??= { files: [], lines: [] };
  }

  addScript(script: Script, scopes: ScriptScope[] = []) {
    const source = 'hst-preview:/' + this.sources.size;
    const parts = script.path.split('/');
    if (!script.url && parts.some(p => !p || p === '.' || p === '..'))
      throw Error('Invalid package path: ' + script.path);
    const url = script.url ?? 'pkg:/' + parts.map(encodeURIComponent).join('/');
    this.scopes.set(url, [...(this.scopes.get(url) ?? []), ...scopes]);
    this.sources.set(source, {
      url,
      path: isAbsolute(script.path) ? basename(script.path) : script.path,
      text: script.original ?? script.source,
    });
    return (node: { range: { start: { line: number; character: number } } }, code: string, name?: string) => {
      const { line, character } = node.range.start;
      const fragment = new SourceNode(line + 1, character, source, this.expand(code), name);
      return '\0' + (this.fragments.push(fragment) - 1) + '\0';
    };
  }

  entry(contents: string) {
    const entry = new SourceNode().add(this.expand(contents));
    this.fragments.length = 0;
    const { code, map } = entry.toStringWithSourceMap();
    return (
      code + '\n//# sourceMappingURL=data:application/json;base64,' + Buffer.from(map.toString()).toString('base64')
    );
  }

  // Only expose the original preview inputs. The SDK, generated launch
  // wrapper and local dependency tree are not BrightScript source files.
  async bundle(
    map: string,
    files: Unzipped = {},
    workspace?: ReadonlyMap<string, string>,
    project?: ReadonlyMap<string, ProjectMap>
  ) {
    return SourceMapConsumer.with(map, undefined, async consumer => {
      const output = new SourceMapGenerator({ file: 'app.js' });
      for (const { url, text } of this.sources.values()) output.setSourceContent(url, text);
      // esbuild can repeat a source position on every helper token, even
      // after its arguments. Some consumers bind the last hit (e.g. the
      // closing parenthesis) and Edge advances to the next statement. Each
      // script is emitted once, so retain the first token and its source name.
      const locations = new Map<string, Mapping>();
      // A caught exception is synchronous. Save only package locations,
      // before remapping a generated .brs to upstream TypeScript or BS.
      const ids = new Map<string, number>();
      if (this.backtrace) {
        for (const [name, source] of this.sources) {
          ids.set(name, this.backtrace.files.push('pkg:/' + source.path) - 1);
        }
      }
      const ignore = (line: number, column: number) =>
        output.addMapping({
          generated: { line, column },
          original: { line: 1, column: 0 },
          source: helper,
        });
      if (this.debug) ignore(1, 0);
      let previous = helper;
      consumer.eachMapping(m => {
        if (this.debug) {
          const generated = { line: m.generatedLine, column: m.generatedColumn };
          if (m.source === helper && previous !== helper) ignore(generated.line, generated.column);
          if (m.source === internal && previous !== internal)
            output.addMapping({ generated, original: undefined, source: undefined });
          previous = m.source;
        }
        const source = this.sources.get(m.source);
        if (!source) return;
        if (this.backtrace) {
          // One [column, file, line] per change, not per token.
          const row = (this.backtrace.lines[m.generatedLine] ??= []);
          const id = ids.get(m.source)!;
          if (row.at(-2) !== id || row.at(-1) !== m.originalLine) row.push(m.generatedColumn, id, m.originalLine);
        }
        const key = m.source + ':' + m.originalLine + ':' + m.originalColumn;
        const first = locations.get(key);
        if (first) {
          first.name ??= m.name;
          return;
        }
        locations.set(key, {
          source: source.url,
          original: { line: m.originalLine, column: m.originalColumn },
          generated: { line: m.generatedLine, column: m.generatedColumn },
          name: m.name,
        });
      });
      await composeUpstream(files, this.sources.values(), locations.values(), output, this.scopes, workspace, project);
      // One upstream statement can cover several BRS tokens. Keep its first
      // token for breakpoint binding, and a new mapping on each generated line.
      let prior: Mapping | undefined;
      for (const location of locations.values()) {
        if (
          prior?.generated.line === location.generated.line &&
          prior.source === location.source &&
          prior.original.line === location.original.line &&
          prior.original.column === location.original.column
        )
          continue;
        output.addMapping(location);
        prior = location;
      }
      if (!this.debug) return output.toString();
      output.setSourceContent(helper, '// Generated preview code');
      const result = JSON.parse(output.toString());
      result.ignoreList = result.x_google_ignoreList = [result.sources.indexOf(helper)];
      return JSON.stringify(result);
    });
  }
}
