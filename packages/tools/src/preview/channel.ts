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
  const zip =
    archive ??
    zipSync(Object.fromEntries(paths.map(path => [path, files[path]])), {
      level: 1,
      mtime: new Date(2000, 0, 1),
    });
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
    containsDebugFiles: paths.length !== packaged.length,
    search: build.search,
    // Buffer.slice() aliases memory for supplied ZIPs.
    zip: () => Uint8Array.from(zip),
  });
}
