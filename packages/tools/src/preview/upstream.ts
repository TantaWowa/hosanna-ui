import { posix } from 'node:path';
import { Parser, ParseMode } from 'brighterscript';
import { strFromU8, type Unzipped } from 'fflate';
import { SourceMapConsumer, type Mapping, type RawSourceMap, type SourceMapGenerator } from 'source-map';
import type { ScriptScope } from './diagnostics';

export interface PreviewSource {
  path: string;
  text: string;
  url: string;
}

// A fresh compiler map is linked to the exact input read by HST. Never grant a
// workspace URL to a filename taken from a sidecar or generated map.
export interface ProjectMap {
  source: PreviewSource;
  map: RawSourceMap;
}

// A source name is a package identity, never a filesystem or network request.
function relativePath(folder: string, reference: string) {
  if (typeof reference !== 'string') return;
  const path = decodeURIComponent(reference);
  const local = path.replace(/^pkg:\//i, '');
  if (/^\/|[\\:?#\p{Cc}]/u.test(local)) return;
  return posix.join(local === path ? folder : '', local);
}

function originalSource(map: RawSourceMap, folder: string, index: number, files: Unzipped) {
  const root = relativePath(folder, map.sourceRoot ?? '');
  if (!root) return;
  // HSC emits paths relative to the project above the staged channel. Preserve
  // the embedded project path even when the ZIP drops the channel directory.
  const embedded = map.sourcesContent?.[index];
  if ((root === '..' || root.startsWith('../')) && typeof embedded !== 'string') return;
  const path = relativePath(root.replace(/^(?:\.\.(?:\/|$))+/, ''), map.sources[index]);
  if (!path || path.startsWith('../') || !/\.(?:bs|tsx?)$/i.test(path)) return;
  const packaged = Object.hasOwn(files, path) ? strFromU8(files[path]) : undefined;
  if (packaged !== undefined && embedded != null && packaged !== embedded) return;
  const text = embedded ?? packaged;
  if (typeof text !== 'string' || !text) return;
  return { path, text, url: 'pkg:/' + path.split('/').map(encodeURIComponent).join('/') };
}

// Compiler-generated function names (or anonymous HSC methods) need not match
// the upstream function. Read only syntax, without resolving any imports.
async function scopesFor(source: PreviewSource): Promise<ScriptScope[]> {
  if (/\.br?s$/i.test(source.path)) {
    const parser = Parser.parse(source.text.replace(/\r\n?/g, '\n'), { mode: ParseMode.BrighterScript });
    return parser.references.functionExpressions.map(fn => ({
      range: fn.range,
      name: fn.functionStatement?.name?.text,
    }));
  }
  const ts = await import('typescript');
  const file = ts.createSourceFile(source.path, source.text, ts.ScriptTarget.Latest, true);
  const scopes: ScriptScope[] = [];
  function visit(node: import('typescript').Node) {
    if (ts.isFunctionLike(node)) {
      const name = node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined);
      scopes.push({
        name: name?.getText(file),
        range: {
          start: file.getLineAndCharacterOfPosition(node.getStart(file)),
          end: file.getLineAndCharacterOfPosition(node.end),
        },
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return scopes;
}

interface Input extends PreviewSource {
  locations: Mapping[];
}

// Resolve the whole link before changing any locations. A stale or malformed
// sidecar must never erase the last usable mapping.
function sidecarMap(input: Input, files: Unzipped) {
  const { path, text } = input;
  const folder = posix.dirname(path);
  const directive = /(?:^|[\r\n])[ \t]*'?(?:\/\/)?[#@]\s*sourceMappingURL=(\S+)\s*$/i.exec(text);
  const sidecar = directive ? relativePath(folder, directive[1]) : path + '.map';
  if (!sidecar || sidecar.startsWith('../') || !/\.map$/i.test(sidecar) || !Object.hasOwn(files, sidecar)) return;
  const raw: RawSourceMap = JSON.parse(strFromU8(files[sidecar]));
  const dir = posix.dirname(sidecar);
  if (raw.version !== 3 || typeof raw.mappings !== 'string' || !Array.isArray(raw.sources)) return;
  if (raw.sourcesContent != null && !Array.isArray(raw.sourcesContent)) return;
  if (raw.file !== undefined && relativePath(dir, raw.file) !== path) return;
  const originals = raw.sources.map((_, i) => originalSource(raw, dir, i, files));
  return { raw, originals };
}

async function trace(input: Input, files: Unzipped, built?: ProjectMap) {
  const maps = built ? { raw: built.map, originals: [built.source] } : sidecarMap(input, files);
  if (!maps) return [];
  const { raw, originals } = maps;
  const { text } = input;
  const lines = text.split(/\r\n?|\n/);
  const sources = originals.map(source => source?.text.split(/\r\n?|\n/));
  // Resolve local identities above. Numeric IDs keep a consumer from combining
  // same-named sources or normalizing untrusted URLs a second time.
  const map = { ...raw, sourceRoot: '', sources: raw.sources.map((_, i) => String(i)) };
  return SourceMapConsumer.with(map, undefined, consumer => {
    consumer.eachMapping(m => {
      if (!(m.generatedColumn <= lines[m.generatedLine - 1]?.length)) throw Error('Stale generated location');
      const content = m.source != null && sources[Number(m.source)];
      if (content && !(m.originalColumn <= content[m.originalLine - 1]?.length)) throw Error('Stale original location');
    });
    return input.locations.flatMap(location => {
      const pos = consumer.originalPositionFor(location.original);
      const source = pos.source != null && originals[Number(pos.source)];
      if (!source || !pos.line || pos.column == null) return [];
      return [{ source, location, original: { line: pos.line, column: pos.column }, name: pos.name }];
    });
  });
}

export async function composeUpstream(
  files: Unzipped,
  sources: Iterable<PreviewSource>,
  locations: Iterable<Mapping>,
  output: SourceMapGenerator,
  scopes: Map<string, ScriptScope[]>,
  workspace?: ReadonlyMap<string, string>,
  project?: ReadonlyMap<string, ProjectMap>
) {
  if (!project?.size && !Object.keys(files).some(path => /\.map$/i.test(path))) return;
  let inputs = new Map<string, Input>();
  for (const source of sources) {
    if (/\.brs$/i.test(source.path)) inputs.set(source.url, { ...source, locations: [] });
  }
  for (const location of locations) inputs.get(location.source)?.locations.push(location);
  // BRS -> BrighterScript/TypeScript/TSX, then generated TypeScript -> TSX.
  const texts = new Map<string, string | undefined>();
  for (let step = 0; step < 2 && inputs.size; step++) {
    const changes: Awaited<ReturnType<typeof trace>> = [];
    for (const input of inputs.values()) {
      // Invalid JSON, VLQ or source paths leave the current locations intact.
      const built = project?.get(input.path);
      const links = await trace(input, files, built).catch(() => []);
      for (const link of links) {
        // Only files read from the staged tree have a workspace identity.
        // An embedded-only snapshot still belongs to the package.
        if (!built) link.source.url = workspace?.get(link.source.path) ?? link.source.url;
        const { text, url, path } = link.source;
        if (step && !/\.tsx$/i.test(path)) continue;
        // Conflicting embedded snapshots cannot share one debugger identity.
        if (!texts.has(url)) texts.set(url, text);
        else if (texts.get(url) !== text) texts.set(url, undefined);
        changes.push(link);
      }
    }
    inputs = new Map();
    for (const { source, location, original, name } of changes) {
      if (texts.get(source.url) !== source.text) continue;
      if (!scopes.has(source.url)) {
        scopes.set(source.url, await scopesFor(source).catch(() => []));
        output.setSourceContent(source.url, source.text);
      }
      location.source = source.url;
      location.original = original;
      location.name = name ?? location.name;
      if (/\.ts$/i.test(source.path)) {
        if (!inputs.has(source.url)) inputs.set(source.url, { ...source, locations: [] });
        inputs.get(source.url)!.locations.push(location);
      }
    }
  }
}
