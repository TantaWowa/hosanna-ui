import fs from 'fs';
import path from 'path';

export type StaticFileEntry =
  | string
  | {
    src: string | string[];
    dest?: string;
  };

export interface StageHsconfigStaticFilesOptions {
  cwd: string;
  hsconfig: string | null | undefined;
  defaultOutDir?: string;
  logger?: (src: string, dest: string) => void;
}

export interface StaticCopyOperation {
  src: string;
  dest: string;
}

export interface StageHsconfigStaticFilesResult {
  staged: boolean;
  operations: StaticCopyOperation[];
}

export interface CleanHsconfigGeneratedOutputsOptions {
  cwd: string;
  hsconfig: string | null | undefined;
  outDir?: string;
  defaultOutDir?: string;
  logger?: (target: string) => void;
}

export interface CleanHsconfigGeneratedOutputsResult {
  cleaned: string[];
  skipped: string[];
}

interface StaticFileRule {
  sources: string[];
  dest: string;
  excludes: string[];
  preserveRootRelativePaths: boolean;
  useExactCopy: boolean;
}

interface NormalizedStaticConfig {
  rootDir: string;
  outDir: string;
  bundleDir?: string;
  staticFiles: StaticFileEntry[];
}

export function selectedHsconfigFromEnv(env: NodeJS.ProcessEnv | Record<string, string | undefined> | undefined): string | null {
  return normalizeString(env?.HS_HSCONFIG) ?? normalizeString(env?.HOSANNA_HSCONFIG) ?? null;
}

export function stageHsconfigStaticFiles(options: StageHsconfigStaticFilesOptions): StageHsconfigStaticFilesResult {
  const hsconfig = normalizeString(options.hsconfig);
  if (!hsconfig) {
    return { staged: false, operations: [] };
  }

  const config = loadStaticConfig(options.cwd, hsconfig, options.defaultOutDir);
  const operations = getStaticCopyOperations(config);
  for (const operation of operations) {
    options.logger?.(operation.src, operation.dest);
    copyStaticPath(operation.src, operation.dest);
  }
  return { staged: true, operations };
}

export function cleanHsconfigGeneratedOutputs(
  options: CleanHsconfigGeneratedOutputsOptions,
): CleanHsconfigGeneratedOutputsResult {
  const hsconfig = normalizeString(options.hsconfig);
  if (!hsconfig) {
    return { cleaned: [], skipped: [] };
  }

  const projectRoot = path.resolve(options.cwd);
  const config = loadStaticConfig(projectRoot, hsconfig, options.defaultOutDir, options.outDir);
  const partitioned = partitionSafeCleanupTargets(projectRoot, config.outDir, [
    ...getGeneratedOutputTargets(config),
    ...obsoleteSolidBundles(projectRoot, config),
  ]);
  const safe = uniqueCleanupTargets(partitioned.safe);
  const skipped = [...new Set(partitioned.skipped.map(target => path.resolve(target)))];
  const cleaned: string[] = [];
  for (const target of safe) {
    if (!fs.existsSync(target)) continue;
    const relativeTarget = normalizePath(path.relative(projectRoot, target));
    options.logger?.(relativeTarget);
    fs.rmSync(target, { recursive: true, force: true });
    cleaned.push(relativeTarget);
  }
  return {
    cleaned,
    skipped: skipped.map(target => normalizePath(path.relative(projectRoot, target))),
  };
}

export function loadStaticConfig(
  cwd: string,
  hsconfig: string,
  defaultOutDir: string | undefined,
  outDirOverride?: string,
): NormalizedStaticConfig {
  const configPath = path.resolve(cwd, hsconfig);
  if (!fs.existsSync(configPath)) {
    throw new Error(`hsconfig file not found: ${configPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    cwd?: unknown;
    rootDir?: unknown;
    outDir?: unknown;
    sourceGenerationOptions?: { sourceMode?: unknown; bundlePath?: unknown; bundleFileTemplate?: unknown };
    staticFiles?: unknown;
  };
  const configDir = path.dirname(configPath);
  const configCwd = typeof raw.cwd === 'string' && raw.cwd.trim()
    ? path.resolve(configDir, raw.cwd.trim())
    : configDir;
  const rootDir = typeof raw.rootDir === 'string' && raw.rootDir.trim()
    ? path.resolve(configDir, raw.rootDir.trim())
    : configCwd;
  const outDir = typeof outDirOverride === 'string' && outDirOverride.trim()
    ? path.resolve(cwd, outDirOverride.trim())
    : typeof raw.outDir === 'string' && raw.outDir.trim()
    ? path.resolve(configCwd, raw.outDir.trim())
    : defaultOutDir;
  if (!outDir) {
    throw new Error(`hsconfig ${configPath} must set outDir or the caller must provide a defaultOutDir.`);
  }
  const source = raw.sourceGenerationOptions;
  return {
    rootDir,
    outDir,
    bundleDir: source?.sourceMode === 'bundle' && source.bundleFileTemplate === 'source_${index}.brs' &&
      typeof source.bundlePath === 'string' ? path.resolve(outDir, source.bundlePath) : undefined,
    staticFiles: normalizeStaticFiles(raw.staticFiles),
  };
}

// Removing a Solid extension can shrink the bundle count. HSC writes numbered
// files beside main.brs, outside the components directory it replaces.
function obsoleteSolidBundles(root: string, { outDir, rootDir, bundleDir }: NormalizedStaticConfig): string[] {
  if (!bundleDir || isPathInside(outDir, bundleDir) || isPathInside(bundleDir, outDir) || !isPathInside(root, bundleDir) ||
    !fs.lstatSync(bundleDir, { throwIfNoEntry: false })?.isDirectory() ||
    fs.realpathSync(bundleDir) !== path.resolve(fs.realpathSync(root), path.relative(root, bundleDir))) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(bundleDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^source_\d+\.brs$/.test(entry.name)) continue;
    const file = path.join(bundleDir, entry.name);
    const map = file + '.map';
    if (fs.lstatSync(map, { throwIfNoEntry: false })?.isFile() && hasRemovedSolidInput(map, rootDir) &&
      fs.readFileSync(file, 'utf8').trimStart().startsWith('function __hs_m_create_')) files.push(file, map);
  }
  return files;
}

function hasRemovedSolidInput(map: string, rootDir: string) {
  const prefix = 'src-generated/runtime/solid/';
  const text = fs.readFileSync(map, 'utf8');
  if (!text.includes(prefix)) return false;
  try {
    const { version, sources } = JSON.parse(text);
    const solid = path.resolve(rootDir, prefix);
    return version === 3 && Array.isArray(sources) && sources.some(source =>
      typeof source === 'string' && source.startsWith(prefix) && isPathInside(solid, path.resolve(rootDir, source)) &&
      !fs.existsSync(path.resolve(rootDir, source)));
  } catch {
    // An unrecognized map cannot prove the bundle is ours.
    return false;
  }
}

function normalizeStaticFiles(value: unknown): StaticFileEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is StaticFileEntry => {
    if (typeof entry === 'string') return entry.trim().length > 0;
    if (!entry || typeof entry !== 'object') return false;
    const src = (entry as { src?: unknown }).src;
    return typeof src === 'string' || (Array.isArray(src) && src.some(item => typeof item === 'string'));
  });
}

function getStaticCopyOperations(config: NormalizedStaticConfig): StaticCopyOperation[] {
  const operations: StaticCopyOperation[] = [];
  for (const rule of getStaticFileRules(config.staticFiles)) {
    operations.push(...getStaticCopyOperationsForRule(config, rule));
  }
  return uniqueOperations(operations);
}

function getGeneratedOutputTargets(config: NormalizedStaticConfig): string[] {
  const targets = [config.outDir];
  for (const rule of getStaticFileRules(config.staticFiles)) {
    if (rule.preserveRootRelativePaths) continue;

    if (rule.useExactCopy) {
      const source = rule.sources[0];
      const sourcePath = path.resolve(config.rootDir, source);
      // A missing exact source is ambiguous: it may be a temporarily absent file
      // whose destination is tracked, so only clean destinations proven to map
      // from directories.
      if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isDirectory()) continue;
    }

    targets.push(path.resolve(config.outDir, rule.dest));
  }
  return [...new Set(targets.map(target => path.resolve(target)))];
}

function partitionSafeCleanupTargets(
  projectRoot: string,
  outDir: string,
  targets: string[],
): { safe: string[]; skipped: string[] } {
  const safe: string[] = [];
  const skipped: string[] = [];
  for (const target of targets) {
    const isProjectRoot = path.resolve(target) === projectRoot;
    const isInsideProject = isPathInside(projectRoot, target);
    const isOutDir = path.resolve(target) === path.resolve(outDir);
    const containsOutDir = !isOutDir && isPathInside(target, outDir);
    if (isProjectRoot || !isInsideProject || containsOutDir) {
      skipped.push(target);
      continue;
    }
    safe.push(target);
  }
  return { safe, skipped };
}

function uniqueCleanupTargets(targets: string[]): string[] {
  const sorted = [...new Set(targets.map(target => path.resolve(target)))]
    .sort((left, right) => left.length - right.length || left.localeCompare(right));
  const result: string[] = [];
  for (const target of sorted) {
    if (result.some(parent => isPathInside(parent, target))) continue;
    result.push(target);
  }
  return result;
}

function isPathInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function getStaticFileRules(staticFiles: StaticFileEntry[]): StaticFileRule[] {
  const globalExcludes = staticFiles
    .filter((entry): entry is string => typeof entry === 'string' && isNegativeGlob(entry))
    .map(stripNegativeGlob);

  const rules: StaticFileRule[] = [];
  for (const entry of staticFiles) {
    if (typeof entry === 'string') {
      if (isNegativeGlob(entry)) continue;
      rules.push({
        sources: [entry],
        dest: '.',
        excludes: globalExcludes,
        preserveRootRelativePaths: true,
        useExactCopy: false,
      });
      continue;
    }

    const srcEntries = (Array.isArray(entry.src) ? entry.src : [entry.src])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map(item => item.trim());
    const sources = srcEntries.filter(src => !isNegativeGlob(src));
    if (sources.length === 0) continue;
    rules.push({
      sources,
      dest: entry.dest ?? '.',
      excludes: [
        ...globalExcludes,
        ...srcEntries.filter(isNegativeGlob).map(stripNegativeGlob),
      ],
      preserveRootRelativePaths: false,
      useExactCopy: sources.length === 1 && !hasGlobMagic(sources[0]),
    });
  }
  return rules;
}

function getStaticCopyOperationsForRule(config: NormalizedStaticConfig, rule: StaticFileRule): StaticCopyOperation[] {
  if (rule.useExactCopy) {
    return getExactCopyOperations(config, rule);
  }
  const baseDir = rule.preserveRootRelativePaths ? '' : getCommonBaseDirectory(rule.sources);
  return getSourceFilePathsForRule(config, rule).map(src => {
    const rootRelativePath = getRootRelativePath(config, src);
    const relativePath = rule.preserveRootRelativePaths
      ? rootRelativePath
      : normalizePath(path.posix.relative(baseDir, rootRelativePath));
    return {
      src,
      dest: path.resolve(config.outDir, rule.dest, relativePath),
    };
  });
}

function getExactCopyOperations(config: NormalizedStaticConfig, rule: StaticFileRule): StaticCopyOperation[] {
  const source = rule.sources[0];
  const srcPath = path.resolve(config.rootDir, source);
  if (!fs.existsSync(srcPath) || isStaticPathExcluded(config, srcPath, rule.excludes)) {
    return [];
  }
  const stats = fs.statSync(srcPath);
  const destPath = path.resolve(config.outDir, rule.dest || source);
  if (stats.isFile()) {
    return [{ src: srcPath, dest: destPath }];
  }
  if (!stats.isDirectory()) {
    return [];
  }
  return getLiteralSourceFiles(srcPath)
    .filter(filePath => !isStaticPathExcluded(config, filePath, rule.excludes))
    .map(filePath => ({
      src: filePath,
      dest: path.resolve(destPath, path.relative(srcPath, filePath)),
    }));
}

function getSourceFilePathsForRule(config: NormalizedStaticConfig, rule: StaticFileRule): string[] {
  const files = rule.sources.some(hasGlobMagic)
    ? getGlobbedSourceFiles(config, rule.sources)
    : rule.sources.flatMap(source => getLiteralSourceFiles(path.resolve(config.rootDir, source)));
  return files
    .filter(filePath => !isStaticPathExcluded(config, filePath, rule.excludes))
    .sort();
}

function getGlobbedSourceFiles(config: NormalizedStaticConfig, sources: string[]): string[] {
  const files = listFiles(config.rootDir);
  return files.filter(filePath => {
    const relativePath = getRootRelativePath(config, filePath);
    return sources.some(source => globMatches(relativePath, source));
  });
}

function getLiteralSourceFiles(srcPath: string): string[] {
  if (!fs.existsSync(srcPath)) {
    return [];
  }
  const stats = fs.statSync(srcPath);
  if (stats.isFile()) {
    return [srcPath];
  }
  if (!stats.isDirectory()) {
    return [];
  }
  return listFiles(srcPath);
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const result: string[] = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (entry.isFile()) {
        result.push(fullPath);
      }
    }
  }
  return result.sort();
}

function copyStaticPath(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function isStaticPathExcluded(config: NormalizedStaticConfig, srcPath: string, excludes: string[]): boolean {
  if (excludes.length === 0) {
    return false;
  }
  const rootRelativePath = getRootRelativePath(config, srcPath);
  return excludes.some(pattern => globMatches(rootRelativePath, pattern));
}

function getRootRelativePath(config: NormalizedStaticConfig, srcPath: string): string {
  return normalizePath(path.relative(config.rootDir, srcPath));
}

function getCommonBaseDirectory(sources: string[]): string {
  const sourceBases = sources.map(getSourceBaseDirectory);
  if (sourceBases.length === 0) {
    return '';
  }
  const commonSegments = sourceBases[0].split('/').filter(Boolean);
  for (const sourceBase of sourceBases.slice(1)) {
    const segments = sourceBase.split('/').filter(Boolean);
    let i = 0;
    while (i < commonSegments.length && commonSegments[i] === segments[i]) {
      i++;
    }
    commonSegments.length = i;
  }
  return commonSegments.join('/');
}

function getSourceBaseDirectory(source: string): string {
  const normalizedSource = normalizePath(source);
  if (!hasGlobMagic(normalizedSource)) {
    return normalizePath(path.posix.dirname(normalizedSource));
  }

  const segments: string[] = [];
  for (const segment of normalizedSource.split('/')) {
    if (hasGlobMagic(segment)) break;
    segments.push(segment);
  }
  return segments.join('/');
}

function globMatches(value: string, pattern: string): boolean {
  const normalizedPattern = normalizePath(stripNegativeGlob(pattern));
  if (normalizedPattern.endsWith('/**')) {
    const basePath = normalizedPattern.slice(0, -3);
    if (value === basePath || value.startsWith(`${basePath}/`)) {
      return true;
    }
  }
  return globToRegExp(normalizedPattern).test(value);
}

function globToRegExp(pattern: string): RegExp {
  let source = '^';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    const next = pattern[i + 1];
    if (char === '*' && next === '*') {
      source += '.*';
      i++;
      continue;
    }
    if (char === '*') {
      source += '[^/]*';
      continue;
    }
    if (char === '?') {
      source += '[^/]';
      continue;
    }
    source += escapeRegExp(char);
  }
  return new RegExp(`${source}$`);
}

function uniqueOperations(operations: StaticCopyOperation[]): StaticCopyOperation[] {
  const seen = new Set<string>();
  const result: StaticCopyOperation[] = [];
  for (const operation of operations) {
    const key = `${operation.src}\0${operation.dest}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(operation);
  }
  return result;
}

function hasGlobMagic(value: string): boolean {
  return /[*?[\]{}]/.test(value);
}

function isNegativeGlob(value: string): boolean {
  return value.startsWith('!');
}

function stripNegativeGlob(value: string): string {
  return value.startsWith('!') ? value.slice(1) : value;
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/^\.\//, '');
}

function normalizeString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}
