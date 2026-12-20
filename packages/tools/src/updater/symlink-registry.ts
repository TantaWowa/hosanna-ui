import fs from 'fs';
import path from 'path';

export type ParsedVersion = { major: number; minor: number; patch: number };

export type SymlinkRegistry = Record<string, string[]>;

export type RegistrySource = 'built-in' | 'hosanna.json';

// Default set for app projects. Projects that also need 'src/hosanna-game',
// 'src/hosanna-game-examples', or 'src/hosanna-ui-examples' opt in via the
// "symlink-registry" override in their hosanna.json rather than every app
// project carrying them (apps typically stub example imports instead).
//
// hosanna-bridge-core belongs in the base set: it has shipped in every
// hosanna-ui tag since 0.1.0. It was briefly version-gated behind '1.31.0',
// which broke tag-pinned installs — a tag checkout's package.json can lag the
// tag itself (v1.28.3 reads "1.28.1-next"), so the resolved version fell below
// the gate, the folder was not linked, and the obsolete-symlink cleanup then
// removed any pre-existing link, breaking @hs-src/hosanna-bridge-core imports.
// The skip-if-missing safeguard at sync time is the correct gate for any
// checkout that genuinely lacks a folder.
const BASE_FOLDERS = [
  'src/hosanna-bridge-core',
  'src/hosanna-bridge-http',
  'src/hosanna-bridge-lib',
  'src/hosanna-bridge-targets',
  'src/hosanna-list',
  'src/hosanna-ui',
];

// Semver-keyed registry of framework source folders to symlink into a project.
// An entry applies when the installed hosanna-ui version is >= its key; the
// highest applicable key wins. Folders that do not exist in the checkout are
// skipped at sync time, so listing a folder here is safe even for versions
// that predate it. Prefer the skip-if-missing behavior over version gates:
// installed package.json versions are not a reliable signal of the checkout's
// folder shape (tags can ship a stale version field).
//
// A project can override this registry by adding a "symlink-registry" key with
// the same structure to its hosanna.json (see loadEffectiveRegistry).
export const SYMLINK_FOLDER_REGISTRY: SymlinkRegistry = {
  '1.0.0': BASE_FOLDERS,
};

// Framework folders that are NOT in the defaults but are known to the tooling.
// Used only for obsolete-symlink detection: a stray symlink at one of these
// paths (not declared via extras/override) is cleaned up by sync. Never used
// for .gitignore or symlink creation.
export const RETIRED_REGISTRY_FOLDERS = [
  'src/hosanna-game',
  'src/hosanna-solid',
  'src/hosanna-game-examples',
  'src/hosanna-ui-examples',
];

// Strips a leading 'v' and any prerelease/build suffix: 'v1.31.0-next' -> {1,31,0}.
// Returns null when no x.y.z core version can be found.
export function coerceVersion(raw: string | null | undefined): ParsedVersion | null {
  if (!raw) {
    return null;
  }
  const match = raw.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

export type ResolvedSymlinkFolders = {
  folders: string[];
  matchedKey: string | null; // null when the fallback (latest entry) was used
  warning?: string;
};

function sortedRegistryKeys(registry: SymlinkRegistry): { key: string; parsed: ParsedVersion }[] {
  return Object.keys(registry)
    .map(key => ({ key, parsed: coerceVersion(key) }))
    .filter((e): e is { key: string; parsed: ParsedVersion } => e.parsed != null)
    .sort((a, b) => compareVersions(a.parsed, b.parsed));
}

export function resolveSymlinkFolders(
  rawVersion: string | null | undefined,
  registry: SymlinkRegistry = SYMLINK_FOLDER_REGISTRY
): ResolvedSymlinkFolders {
  const keys = sortedRegistryKeys(registry);
  const version = coerceVersion(rawVersion);

  if (version == null) {
    // Unknown/unparseable version: fall back to the latest entry. Combined with
    // the skip-if-missing safeguard this degrades gracefully (non-existent
    // folders are skipped) and never misclassifies a needed symlink as obsolete.
    const latest = keys[keys.length - 1];
    return {
      folders: registry[latest.key].slice(),
      matchedKey: null,
      warning: `Could not determine hosanna-ui version${rawVersion ? ` from "${rawVersion}"` : ''}; using the symlink set for >= ${latest.key}.`,
    };
  }

  let matched = keys[0]; // versions below the lowest key use the lowest entry
  for (const entry of keys) {
    if (compareVersions(entry.parsed, version) <= 0) {
      matched = entry;
    }
  }
  return { folders: registry[matched.key].slice(), matchedKey: matched.key };
}

export function resolveLatestSymlinkFolders(
  registry: SymlinkRegistry = SYMLINK_FOLDER_REGISTRY
): ResolvedSymlinkFolders {
  const keys = sortedRegistryKeys(registry);
  const latest = keys[keys.length - 1];
  return { folders: registry[latest.key].slice(), matchedKey: latest.key };
}

// Sorted union of all entries of a registry.
export function getAllRegistryFolders(registry: SymlinkRegistry = SYMLINK_FOLDER_REGISTRY): string[] {
  const all = new Set<string>();
  for (const folders of Object.values(registry)) {
    for (const folder of folders) {
      all.add(folder);
    }
  }
  return Array.from(all).sort();
}

// Normalizes a folder entry from a hosanna.json override. Accepts forgiving
// forms like "hosanna-ui/" or "/src/hosanna-ui" and yields "src/hosanna-ui".
// Rejects anything that could escape the project's src/ tree ('..', '.',
// empty segments, Windows separators are normalized first) — these values
// flow into path.join/rmSync/symlinkSync against the project directory.
export function normalizeFolderEntry(entry: string): string | null {
  let normalized = entry.trim().replace(/\\/g, '/').replace(/\/+$/, '').replace(/^\/+/, '');
  if (!normalized) {
    return null;
  }
  if (!normalized.startsWith('src/')) {
    normalized = `src/${normalized}`;
  }
  const segments = normalized.split('/');
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) {
    return null;
  }
  return normalized;
}

function normalizeRegistry(raw: unknown): SymlinkRegistry | null {
  if (typeof raw !== 'object' || raw == null || Array.isArray(raw)) {
    return null;
  }
  const out: SymlinkRegistry = {};
  let entryCount = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (coerceVersion(key) == null || !Array.isArray(value)) {
      return null;
    }
    const folders: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') {
        return null;
      }
      const normalized = normalizeFolderEntry(item);
      if (normalized) {
        folders.push(normalized);
      }
    }
    out[key] = folders;
    entryCount++;
  }
  return entryCount > 0 ? out : null;
}

export type EffectiveRegistry = {
  registry: SymlinkRegistry;
  source: RegistrySource;
  solidEntry?: string;
  solidExtensions?: string[];
  extraFolders: string[]; // from "symlink-extra-folders", appended to the resolved set
  warning?: string; // set when a "symlink-registry"/"symlink-extra-folders" key exists but is invalid
};

function normalizeExtraFolders(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  const folders: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      return null;
    }
    const normalized = normalizeFolderEntry(item);
    if (normalized) {
      folders.push(normalized);
    }
  }
  return folders;
}

// Hybrid resolution from the project's hosanna.json:
// - "symlink-extra-folders": ["hosanna-ui-examples/"] — ADDS folders to the
//   resolved set (the common customization; cannot break the defaults).
// - "symlink-registry": { "x.y.z": [...] } — fully REPLACES the built-in
//   registry (rare; total control). Extras still append on top if both exist.
export function loadEffectiveRegistry(projectDir: string): EffectiveRegistry {
  let registry: SymlinkRegistry = SYMLINK_FOLDER_REGISTRY;
  let source: RegistrySource = 'built-in';
  let extraFolders: string[] = [];
  let entry: unknown;
  let extensions: unknown;
  const warnings: string[] = [];

  try {
    const hosannaJsonPath = path.join(projectDir, 'hosanna.json');
    if (fs.existsSync(hosannaJsonPath)) {
      const cfg = JSON.parse(fs.readFileSync(hosannaJsonPath, 'utf8')) as Record<string, unknown>;

      const rawRegistry = cfg['symlink-registry'];
      if (rawRegistry != null) {
        const normalized = normalizeRegistry(rawRegistry);
        if (normalized) {
          registry = normalized;
          source = 'hosanna.json';
        } else {
          warnings.push('hosanna.json "symlink-registry" is invalid (expected { "x.y.z": ["folder", ...] } with at least one entry); using the built-in registry.');
        }
      }

      const rawExtras = cfg['symlink-extra-folders'];
      if (rawExtras != null) {
        const normalized = normalizeExtraFolders(rawExtras);
        if (normalized) {
          extraFolders = normalized;
        } else {
          warnings.push('hosanna.json "symlink-extra-folders" is invalid (expected ["folder", ...]); ignoring it.');
        }
      }
      entry = cfg['solid-entry'];
      extensions = cfg['solid-extensions'];
    }
  } catch {
    // unreadable/invalid hosanna.json -> built-in (other env checks cover that)
  }

  let solidEntry: string | undefined;
  if (entry !== undefined) {
    if (typeof entry !== 'string' || path.isAbsolute(entry) || !entry.endsWith('.tsx') ||
      path.normalize(entry).startsWith('..' + path.sep) || path.dirname(path.normalize(entry)) === '.') {
      throw new Error('hosanna.json "solid-entry" must point to a TSX file in a project folder, e.g. "solid/Counter.tsx"');
    }
    solidEntry = path.resolve(projectDir, entry);
    if (!extraFolders.includes('src/hosanna-solid')) extraFolders.push('src/hosanna-solid');
  }
  let solidExtensions: string[] | undefined;
  if (extensions !== undefined) {
    if (!Array.isArray(extensions) || extensions.some(name => typeof name !== 'string' ||
      !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name) || name.startsWith('@roku-sdk/'))) {
      throw new Error('hosanna.json "solid-extensions" must be an array of installed extension package names');
    }
    if (extensions.length && !solidEntry) throw new Error('hosanna.json "solid-extensions" requires a "solid-entry"');
    solidExtensions = extensions;
  }
  return {
    registry,
    source,
    extraFolders,
    solidEntry,
    solidExtensions,
    warning: warnings.length ? warnings.join(' ') : undefined,
  };
}

// Union of the built-in registry, any project override, and any extra folders.
// Used for obsolete-symlink detection and .gitignore entries so switching
// versions or toggling an override never leaves un-ignored or
// stale-but-undetected paths.
export function getCombinedRegistryFolders(projectDir: string): string[] {
  const all = new Set<string>(getAllRegistryFolders());
  const effective = loadEffectiveRegistry(projectDir);
  for (const folder of getAllRegistryFolders(effective.registry)) {
    all.add(folder);
  }
  for (const folder of effective.extraFolders) {
    all.add(folder);
  }
  return Array.from(all).sort();
}

// Reads the installed framework version from <repoDir>/package.json.
export function readFrameworkVersion(repoDir: string): string | null {
  try {
    const pkgPath = path.join(repoDir, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      return null;
    }
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version || null;
  } catch {
    return null;
  }
}
