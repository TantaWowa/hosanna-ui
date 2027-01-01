import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { RawSourceMap } from 'source-map';

interface PreviewSource {
  name: string;
  path: string;
  packaged: boolean;
}

interface SavedFile {
  fileName: string;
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
  return response.json();
}

// The Edge adapter needs local paths to bind gutter breakpoints and open frames
// in the same tab. Never open a host path on the authority of a source map.
export async function preparePreview(input: unknown, saved: SavedFile[]) {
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
        const match = saved.find(file => pathToFileURL(file.fileName).href === source);
        if (!match || match.getText().replace(/\r\n?/g, '\n') !== content.replace(/\r\n?/g, '\n')) {
          throw new Error('Open the saved .brs file in VS Code and restart hst preview after any edits.');
        }
        files.push({ name: source, path: match.fileName, packaged: false });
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
        files.push({ name, path, packaged: true });
      }
    }
    if (!files.length) { throw new Error('No original BrightScript sources in this preview.'); }
    return { files, overrides, webRoot, profile: join(root, 'edge'), dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}
