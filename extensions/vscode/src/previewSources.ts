import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SourceMapConsumer, type RawSourceMap } from 'source-map';

interface PreviewSource {
  name: string;
  path: string;
  packaged: boolean;
  source: string;
  content: string;
}

interface SavedFile {
  fileName: string;
  isDirty?: boolean;
  getText(): string;
}

export function previewURL(input: string): URL {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?(?:\?[^\s#]*)?$/.test(input)) {
    throw new Error('Paste the http://127.0.0.1:port/ URL printed by hst preview --debug.');
  }
  // Treat launch values as data, including VS Code variable syntax in a query.
  return new URL(input.replaceAll('$', '%24'));
}

function packagePath(source: string): string[] {
  if (!source.startsWith('pkg:/')) { throw new Error('Unexpected preview source.'); }
  const parts = source.slice(5).split('/').map(decodeURIComponent);
  for (const part of parts) {
    if (!part || part.includes('${') || /[\\/:*?"<>|\u0000-\u001f]|[. ]$/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)) {
      throw new Error('Unsafe preview package path.');
    }
  }
  return parts;
}

export async function fetchPreviewMap(url: URL) {
  const options = { redirect: 'error' as const, signal: AbortSignal.timeout(15000) };
  const page = await fetch(url, { ...options, method: 'HEAD' });
  if (!page.ok || !page.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error('Expected the local URL printed by hst preview --debug.');
  }
  const response = await fetch(new URL('/app.js.map', url), options);
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
    throw new Error('Missing BrightScript source map. Start hst preview with --debug.');
  }
  return await response.json() as RawSourceMap;
}

interface WorkspaceSources {
  target: { workspace: string };
  files: Set<string>;
}

export function checkSavedSource(source: string, content: string, documents: SavedFile[]) {
  const match = documents.find(file => pathToFileURL(file.fileName).href === source);
  if (match && (match.isDirty || match.getText().replace(/\r\n?/g, '\n') !== content.replace(/\r\n?/g, '\n'))) {
    throw new Error('The saved source differs from the editor. Save your edits and reload the preview.');
  }
  return match;
}

async function workspaceFile(source: string, content: string, owned: WorkspaceSources) {
  // Only HST's independent inventory of actual files from the selected tree
  // grants access. A map, including a manually attached one, never can.
  if (!owned.files.has(source)) { throw new Error('Unknown workspace source in the preview map.'); }
  const file = fileURLToPath(source);
  const root = owned.target.workspace;
  const name = relative(root, file);
  if (pathToFileURL(file).href !== source || isAbsolute(name) || name === '..' || name.startsWith('..' + sep) ||
    await fs.realpath(file) !== join(await fs.realpath(root), name) || !(await fs.lstat(file)).isFile()) {
    throw new Error('Expected a workspace source without symbolic links.');
  }
  if (await fs.readFile(file, 'utf8') !== content) {
    throw new Error('Source changed after the preview was built. Save and reload the preview.');
  }
  return { name, path: file };
}

// The Edge adapter needs local paths to bind gutter breakpoints and open frames
// in the same tab. Never open a host path on the authority of a source map.
export async function preparePreview(input: unknown, saved: SavedFile[], ownedSources?: WorkspaceSources) {
  const map = input as RawSourceMap & { ignoreList?: number[] };
  const runtime = Array.isArray(map?.sources) ? map.sources.indexOf('hst:/preview-runtime.js') : -1;
  if (map?.version !== 3 || map.file !== 'app.js' || runtime < 0 || map.sourceRoot ||
    !Array.isArray(map.sourcesContent) || !Array.isArray(map.ignoreList) || !map.ignoreList.includes(runtime)) {
    throw new Error('Expected a BrightScript preview started with --debug.');
  }

  const root = await fs.mkdtemp(join(tmpdir(), 'hosanna-preview-'));
  const owned = await fs.lstat(root);
  const files: PreviewSource[] = [];
  const webRoot = join(root, 'channel');
  const overrides: Record<string, string> = { 'pkg:/*': webRoot + '/*', 'pkg:///*': webRoot + '/*' };
  async function dispose() {
    const current = await fs.lstat(root).catch(() => undefined);
    if (current?.isDirectory() && current.dev === owned.dev && current.ino === owned.ino) {
      await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  try {
    await fs.mkdir(webRoot);
    const seen = new Set<string>();
    for (const [i, source] of map.sources.entries()) {
      if (i === runtime) { continue; }
      const content = map.sourcesContent[i];
      if (typeof source !== 'string' || typeof content !== 'string' || !/\.(?:brs|xml|bs|tsx?)$/i.test(source)) {
        throw new Error('Missing or invalid original BrightScript source.');
      }
      if (source.startsWith('file:')) {
        const match = checkSavedSource(source, content, saved);
        if (!match && !ownedSources) {
          throw new Error('Open the saved source in VS Code and reload the preview after edits.');
        }
        const entry = ownedSources ? await workspaceFile(source, content, ownedSources) :
          { name: source, path: match!.fileName };
        files.push({ ...entry, packaged: false, source, content });
      } else {
        const parts = packagePath(source);
        const path = join(webRoot, ...parts);
        const key = path.normalize('NFC').toLowerCase();
        if (seen.has(key)) { throw new Error('Ambiguous preview package path.'); }
        seen.add(key);
        // Each directory must be ours. Never follow a symlink placed between
        // this preview's temporary root and a nested package file.
        let directory = webRoot;
        for (const part of parts.slice(0, -1)) {
          directory = join(directory, part);
          try {
            await fs.mkdir(directory);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !(await fs.lstat(directory)).isDirectory()) {
              throw error;
            }
          }
        }
        await fs.writeFile(path, content, { flag: 'wx', mode: 0o400 });
        const name = 'pkg:/' + parts.join('/');
        // js-debug leaves percent escapes in pkg: wildcard substitutions.
        if (name !== source) {
          overrides[source] = overrides[source.replace('pkg:/', 'pkg:///')] = path;
        }
        files.push({ name, path, packaged: true, source, content });
      }
    }
    if (!files.length) { throw new Error('No original BrightScript sources in this preview.'); }
    return { files, overrides, webRoot, profile: join(root, 'edge'), dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

// Only relocate package copies. VS Code already tracks edits and breakpoint
// settings in saved workspace files. Never match a basename or guess which of
// several identical statements the user meant after a rebuild.
export async function rebindLocations(
  previous: PreviewSource[], next: PreviewSource[], map: RawSourceMap,
  points: { path: string; line: number; column: number }[]
) {
  if (!points.length) { return []; }
  const before = new Map(previous.filter(file => file.packaged).map(file => [file.path, file]));
  const after = new Map(next.filter(file => file.packaged).map(file => [file.name, file]));
  return SourceMapConsumer.with(map, undefined, consumer => points.map(point => {
    const old = before.get(point.path);
    const current = old && after.get(old.name);
    if (!old || !current) { return; }
    const lines = old.content.split(/\r\n?|\n/);
    const text = lines[point.line];
    if (!text?.trim() || point.column > text.length) { return; }
    let line = point.line;
    if (old.content !== current.content) {
      const revised = current.content.split(/\r\n?|\n/);
      line = revised.indexOf(text);
      if (line < 0 || revised.lastIndexOf(text) !== line || lines.indexOf(text) !== lines.lastIndexOf(text)) {
        return;
      }
    }
    // An unchanged line might now be excluded by a manifest flag. A reverse
    // map lookup alone can silently advance to the next executable statement.
    const target = consumer.generatedPositionFor({
      source: current.source, line: line + 1, column: 0, bias: SourceMapConsumer.LEAST_UPPER_BOUND
    });
    if (!target.line || target.column == null) { return; }
    const at = consumer.originalPositionFor({ line: target.line, column: target.column });
    if (at.source !== current.source || at.line !== line + 1) { return; }
    return { path: current.path, line, column: point.column };
  }));
}
