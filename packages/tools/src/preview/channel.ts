import { createHash } from 'node:crypto';
import { strFromU8, type Unzipped, zipSync } from 'fflate';
import type { PreviewInput } from './input';
import type { ProjectMap } from './upstream';

export function isChannelSource(path: string) {
  return /\.brs$/i.test(path) || /^components\/.*\.xml$/i.test(path);
}

function packageUrl(path: string) {
  return 'pkg:/' + path.split('/').map(encodeURIComponent).join('/');
}

// MPEG transport streams also use .ts. A composed map identifies TypeScript.
export function isDebugFile(path: string, sources?: ReadonlySet<string>, workspace?: ReadonlyMap<string, string>) {
  return (
    /\.(?:bs|tsx|map)$/i.test(path) || (/\.ts$/i.test(path) && !!sources?.has(workspace?.get(path) ?? packageUrl(path)))
  );
}

// Source map links can expose a local path or inline map. Leave the originals
// available for composition and remove only the final generated comment from
// built channels. Latin-1 makes the match index a byte offset even after UTF-8.
function deviceSource(bytes: Unzipped[string]) {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const link = /(?:\r\n?|\n)[ \t]*(?:'|<!--)(?:\/\/)?[#@][ \t]*sourceMappingURL=[^<\r\n]+[\r\n]*$/i.exec(
    buffer.toString('latin1')
  );
  return link ? bytes.subarray(0, link.index) : bytes;
}

interface ChannelBuild {
  selected: PreviewInput;
  files: Unzipped;
  archive?: Uint8Array;
  workspace?: ReadonlyMap<string, string>;
  maps?: ReadonlyMap<string, ProjectMap>;
  originals: ReadonlySet<string>;
  sourceMap?: string;
  diagnostics: string[];
  search: string;
}

export type ChannelSnapshot = ReturnType<typeof channelSnapshot>;

// Capture only bytes read by this build. Never reopen a workspace path to
// deploy, or reconstruct a supplied ZIP from its uncompressed entries.
export function channelSnapshot(build: ChannelBuild) {
  const { archive, files, originals, workspace, maps } = build;
  const entries = Object.keys(files)
    .filter(path => !path.endsWith('/'))
    .sort();
  const packaged = entries.filter(path => !isDebugFile(path, originals, workspace));
  const paths = archive ? entries : packaged;
  let containsDebugFiles = paths.length !== packaged.length;
  const output: Unzipped = Object.create(null);
  for (const path of packaged) {
    const bytes = files[path];
    output[path] = isChannelSource(path) ? deviceSource(bytes) : bytes;
    if (archive && output[path] !== bytes) containsDebugFiles = true;
  }
  const zip = archive ?? zipSync(output, { level: 1, mtime: new Date(2000, 0, 1) });
  const sources = packaged
    .filter(isChannelSource)
    .map(path => [path, maps?.get(path)?.source.url ?? workspace?.get(path) ?? packageUrl(path)] as const);
  // A device stack refers to the built .brs. Preserve its upstream map in
  // addition to the browser's composed JS map, even if the workspace changes.
  const localMaps: Record<string, string> = {};
  for (const path of entries) {
    if (/\.map$/i.test(path)) localMaps[path] = strFromU8(files[path]);
  }
  for (const [path, link] of maps ?? []) localMaps[path + '.map'] = JSON.stringify(link.map);
  return Object.freeze({
    input: Object.freeze({ ...build.selected }),
    sha256: createHash('sha256').update(zip).digest('hex'),
    paths: Object.freeze(paths),
    manifest: files.manifest && strFromU8(files.manifest),
    assets: Object.freeze(packaged.filter(path => path !== 'manifest' && !isChannelSource(path))),
    sources: Object.freeze(Object.fromEntries(sources)),
    maps: Object.freeze(localMaps),
    sourceMap: build.sourceMap,
    diagnostics: Object.freeze(build.diagnostics),
    containsDebugFiles,
    search: build.search,
    // Buffer.slice() aliases memory for supplied ZIPs.
    zip: () => Uint8Array.from(zip),
  });
}
