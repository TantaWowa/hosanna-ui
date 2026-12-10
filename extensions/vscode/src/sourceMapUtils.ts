import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
const { SourceMapConsumer, MappingItem } = require('source-map');
import * as vscode from 'vscode';

const sourceNodesByFilePath: { [filePath: string]: typeof SourceMapConsumer.prototype } = {};
const loadedSourceMaps: { [filePath: string]: typeof SourceMapConsumer.prototype } = {};
let isSourceMapsLoaded: boolean = false;
let sourceMapProjectRoot: string | null = null;
let sourceMapBuildPath: string | null = null;
let lastSourceMapLoadTime: number | null = null;

export function areSourceMapsLoaded(): boolean {
  return isSourceMapsLoaded;
}

export interface SourceMapSearchOptions {
  hintFilePath?: string;
}

interface SourceMapBuildCandidate {
  buildPath: string;
  projectRoot: string;
}

export async function _createSourceNodes(buildFolder: string, options?: SourceMapSearchOptions): Promise<void> {
  await createSourceNodes(buildFolder, options);
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value) {
      continue;
    }
    const normalized = path.resolve(value);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

function isAbsolutePath(value: string): boolean {
  return path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value);
}

function getActiveEditorFilePath(): string | undefined {
  const document = vscode.window.activeTextEditor?.document;
  return document?.uri?.fsPath || document?.fileName;
}

function getWorkspaceRootPaths(): string[] {
  return (vscode.workspace.workspaceFolders || [])
    .map((folder) => folder.uri.fsPath)
    .filter(Boolean);
}

function getConfigurationString(key: string): string | undefined {
  return (vscode.workspace.getConfiguration('vsc-hosanna-ui').get(key) as string | undefined)?.trim() || undefined;
}

function resolveConfiguredPaths(configuredPath: string, hintFilePath?: string): string[] {
  if (isAbsolutePath(configuredPath)) {
    return [configuredPath];
  }

  const workspaceRoots = getWorkspaceRootPaths();
  const hintDirectory = hintFilePath ? path.dirname(hintFilePath) : undefined;

  return uniqueStrings([
    ...workspaceRoots.map((workspaceRoot) => path.resolve(workspaceRoot, configuredPath)),
    hintDirectory ? path.resolve(hintDirectory, configuredPath) : undefined,
    path.resolve(configuredPath)
  ]);
}

function getAncestorPaths(filePath: string | undefined): string[] {
  if (!filePath) {
    return [];
  }

  const ancestors: string[] = [];
  let current = path.dirname(filePath);
  while (current && current !== path.dirname(current)) {
    ancestors.push(current);
    current = path.dirname(current);
  }
  if (current) {
    ancestors.push(current);
  }
  return ancestors;
}

function getConfiguredSourceMapRoots(hintFilePath?: string): string[] {
  const configuredRoot = getConfigurationString('sourceMapRoot');
  if (!configuredRoot) {
    return [];
  }

  return resolveConfiguredPaths(configuredRoot, hintFilePath);
}

function getProjectRootCandidates(options?: SourceMapSearchOptions): string[] {
  const hintFilePath = options?.hintFilePath || getActiveEditorFilePath();
  const configuredRoots = getConfiguredSourceMapRoots(hintFilePath);
  const hintAncestors = getAncestorPaths(hintFilePath);
  const workspaceRoots = getWorkspaceRootPaths();
  const rememberedRoot = !hintFilePath ? sourceMapProjectRoot || undefined : undefined;

  return uniqueStrings([
    ...configuredRoots,
    ...hintAncestors,
    rememberedRoot,
    ...workspaceRoots,
    process.cwd()
  ]);
}

function getBuildPathCandidates(buildFolder: string, options?: SourceMapSearchOptions): SourceMapBuildCandidate[] {
  const configuredBuildFolder = (buildFolder || '').trim();
  const candidates: SourceMapBuildCandidate[] = [];
  const hintFilePath = options?.hintFilePath || getActiveEditorFilePath();
  const defaultMapLocation = getConfigurationString('defaultMapLocation') || getConfigurationString('default_map_location');

  if (defaultMapLocation) {
    candidates.push(...resolveConfiguredPaths(defaultMapLocation, hintFilePath).map((buildPath) => ({
      buildPath,
      projectRoot: inferProjectRootFromBuildPath(buildPath, configuredBuildFolder)
    })));
  }

  if (isAbsolutePath(configuredBuildFolder)) {
    const absoluteBuildPath = path.resolve(configuredBuildFolder);
    candidates.push({ buildPath: absoluteBuildPath, projectRoot: inferProjectRootFromBuildPath(absoluteBuildPath, configuredBuildFolder) });
  } else {
    if (sourceMapBuildPath && !options?.hintFilePath) {
      candidates.push({
        buildPath: sourceMapBuildPath,
        projectRoot: sourceMapProjectRoot || path.dirname(sourceMapBuildPath)
      });
    }

    for (const projectRoot of getProjectRootCandidates(options)) {
      candidates.push({
        buildPath: path.resolve(projectRoot, configuredBuildFolder),
        projectRoot
      });
    }
  }

  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const normalized = path.resolve(candidate.buildPath);
    if (seen.has(normalized)) {
      return false;
    }
    seen.add(normalized);
    candidate.buildPath = normalized;
    candidate.projectRoot = path.resolve(candidate.projectRoot);
    return true;
  });
}

function inferProjectRootFromBuildPath(buildPath: string, buildFolder: string): string {
  if (!buildFolder || isAbsolutePath(buildFolder)) {
    return path.dirname(buildPath);
  }

  const buildFolderParts = buildFolder.split(/[\\/]+/).filter(Boolean);
  let currentPath = path.resolve(buildPath);

  for (let i = buildFolderParts.length - 1; i >= 0; i--) {
    if (path.basename(currentPath) !== buildFolderParts[i]) {
      return path.dirname(buildPath);
    }
    currentPath = path.dirname(currentPath);
  }

  return currentPath || path.dirname(buildPath);
}

function getSourcePathCandidates(source: string, consumer: typeof SourceMapConsumer.prototype): string[] {
  const mapFilePath = (consumer as any).mapFilePath as string | undefined;
  const projectRoot = (consumer as any).projectRoot as string | undefined;
  const sourceRoot = consumer.sourceRoot as string | undefined;
  const isFileUri = source.startsWith('file://');
  const candidates: Array<string | undefined> = isFileUri ? [] : [source];

  if (isFileUri) {
    try {
      candidates.push(vscode.Uri.parse(source).fsPath);
    } catch {
      // Keep the original source path below.
    }
  }

  if (!isFileUri && !isAbsolutePath(source)) {
    if (sourceRoot) {
      candidates.push(isAbsolutePath(sourceRoot) ? path.resolve(sourceRoot, source) : undefined);
      candidates.push(projectRoot ? path.resolve(projectRoot, sourceRoot, source) : undefined);
    }
    candidates.push(projectRoot ? path.resolve(projectRoot, source) : undefined);
    candidates.push(mapFilePath ? path.resolve(path.dirname(mapFilePath), source) : undefined);
  }

  const existingCandidates: string[] = [];
  const unresolvedCandidates: string[] = [];
  for (const candidate of uniqueStrings(candidates)) {
    try {
      const resolved = fsSync.realpathSync(candidate);
      existingCandidates.push(candidate);
      if (resolved !== candidate) {
        existingCandidates.push(resolved);
      }
    } catch {
      // Missing source files can still be opened through their unresolved path if VS Code can resolve them.
      unresolvedCandidates.push(candidate);
    }
  }

  // A SourceMapConsumer applies sourceRoot to entries returned by `sources` and
  // `originalPositionFor`. When a portable map lives below the project root,
  // that value can look like ../../../../src/Foo.ts. Resolving it against the
  // map directory is correct, while resolving it against the extension process
  // cwd (the first historical fallback) is not. Prefer candidates that exist on
  // disk, while retaining the legacy fallbacks used for reverse lookup and
  // not-yet-created files after those known-good candidates.
  return uniqueStrings([...existingCandidates, ...unresolvedCandidates]);
}

function registerSourcePath(consumer: typeof SourceMapConsumer.prototype, source: string) {
  for (const sourcePath of getSourcePathCandidates(source, consumer)) {
    sourceNodesByFilePath[sourcePath] = consumer;
  }
}

function findConsumerForSourcePath(filePath: string): typeof SourceMapConsumer.prototype | undefined {
  let resolvedFilePath = filePath;
  try {
    resolvedFilePath = fsSync.realpathSync(filePath);
  } catch {
    // If resolving fails, use the original path
  }

  let consumer = sourceNodesByFilePath[resolvedFilePath] || sourceNodesByFilePath[filePath];

  if (!consumer) {
    const normalizedFilePath = filePath.replace(/\/$/, '');
    const normalizedResolved = resolvedFilePath.replace(/\/$/, '');
    for (const key of Object.keys(sourceNodesByFilePath)) {
      const normalizedKey = key.replace(/\/$/, '');
      if (
        normalizedKey === normalizedFilePath ||
        normalizedKey === normalizedResolved ||
        normalizedKey.endsWith(normalizedFilePath) ||
        normalizedKey.endsWith(normalizedResolved)
      ) {
        consumer = sourceNodesByFilePath[key];
        break;
      }
    }
  }

  return consumer;
}

export function hasSourceMapForFile(filePath: string): boolean {
  const mapFilePath = filePath.endsWith('.map') ? filePath : filePath + '.map';
  return Boolean(loadedSourceMaps[mapFilePath] || findConsumerForSourcePath(filePath));
}

function resolveSourceForNavigation(source: string, consumer: typeof SourceMapConsumer.prototype): string {
  return getSourcePathCandidates(source, consumer)[0] || source;
}

export async function createSourceNodes(buildFolder: string, options?: SourceMapSearchOptions): Promise<void> {
  let isMapFound = false;
  let mapWatchPath = '';
  let mapProjectRoot = '';
  const buildPathCandidates = getBuildPathCandidates(buildFolder, options);

  for (const candidate of buildPathCandidates) {
    const { buildPath, projectRoot } = candidate;
    let files: string[];
    try {
      files = await fs.readdir(buildPath); // Async readdir
    } catch {
      // Candidate roots are speculative; missing build paths are expected while auto-detecting.
      continue;
    }

    try {
      const batchSize = 10; // Reduce batch size to limit open files
      for (let i = 0; i < files.length; i += batchSize) {
        const batch = files.slice(i, i + batchSize);
        await Promise.all(batch.map(async (file: any) => {
          if (file.endsWith('.brs.map')) {
            const filePath = path.join(buildPath, file);
            const mapContent = await fs.readFile(filePath, 'utf-8'); // Async readFile
            const consumer = await new SourceMapConsumer(mapContent);
            let brsPath = filePath.replace('.map', '');
            (consumer as any).filePath = brsPath;
            (consumer as any).mapFilePath = filePath;
            (consumer as any).projectRoot = projectRoot;
            console.log(`Loaded source map for ${filePath}:`, {
              sources: consumer.sources,
              sourceRoot: consumer.sourceRoot,
              file: consumer.file,
              hasMappings: !!consumer._mappings,
              hasSourceLookupCache: '_sourceLookupCache' in consumer,
              sourceLookupCacheSize: (consumer as any)._sourceLookupCache?.size ? (consumer as any)._sourceLookupCache.size : 'N/A',
              absoluteSourcesLength: (consumer as any)._absoluteSources?.size ? (consumer as any)._absoluteSources.size : 'N/A'
            });
            loadedSourceMaps[filePath] = consumer;

            if (!isMapFound) {
              mapWatchPath = buildPath;
              mapProjectRoot = projectRoot;
              isMapFound = true;
            }
            consumer.sources.forEach((source: string) => {
              registerSourcePath(consumer, source);
            });
          }
        }));
      }
      if (isMapFound) {
        break;
      }
    } catch (error) {
      console.error(`Error loading source maps from ${buildPath}:`, error);
    }
  }

  if (isMapFound) {
    sourceMapBuildPath = mapWatchPath;
    sourceMapProjectRoot = mapProjectRoot;
    setupFileWatcher(mapWatchPath);
    isSourceMapsLoaded = true;
    vscode.window.showInformationMessage('Source map loaded successfully from: ' + mapWatchPath);
  } else {
    vscode.window.showErrorMessage('No source maps found. Open a Hosanna project folder/file, or set vsc-hosanna-ui.sourceMapRoot.');
    cancelFileWatcher();
    isSourceMapsLoaded = false;
    sourceMapBuildPath = null;
    sourceMapProjectRoot = null;
  }
}

export interface LoadSourceMapsOptions {
  forceReload?: boolean;
  hintFilePath?: string;
}

export async function loadSourceMaps(buildFolder: string, options?: LoadSourceMapsOptions): Promise<void> {
  const forceReload = options?.forceReload ?? false;
  if (!isSourceMapsLoaded || forceReload) {
    if (forceReload) {
      cleanupSourceMaps({ preserveSearchContext: !options?.hintFilePath });
    }
    await createSourceNodes(buildFolder, { hintFilePath: options?.hintFilePath });
    lastSourceMapLoadTime = Date.now();
    // Only show the message if source maps were actually loaded
    if (isSourceMapsLoaded) {
      vscode.window.showInformationMessage('Source maps loaded successfully.');
    }
  }
}

export async function getOriginalPosition(filePath: string, line: number, column: number): Promise<typeof MappingItem | null> {
  const mapFilePath = filePath + '.map';
  // If the map file on disk is newer than our last load, the watcher may have missed the change (e.g. during build). Reload.
  if (lastSourceMapLoadTime !== null && sourceMapBuildPath) {
    try {
      const stat = await fs.stat(mapFilePath);
      if (stat.mtimeMs > lastSourceMapLoadTime) {
        await loadSourceMaps(sourceMapBuildPath, { forceReload: true });
      }
    } catch {
      // Map file missing or stat failed; proceed with cached consumer
    }
  }
  const consumer = loadedSourceMaps[mapFilePath];
  if (!consumer) {
    throw new Error('Source map not found for the file: ' + filePath);
  }
  const position = consumer.originalPositionFor({ line: line + 1, column });
  if (position && position.source !== null) {
    return {
      source: resolveSourceForNavigation(position.source, consumer),
      line: position.line,
      column: position.column,
      name: position.name,
      generatedLine: line,
      generatedColumn: column,
      originalLine: position.line,
      originalColumn: position.column,
      lastGeneratedColumn: null
    } as typeof MappingItem;
  }
  return null;
}

export async function getRokuPosition(filePath: string, line: number, column: number) {
  let resolvedFilePath = filePath;
  try {
    resolvedFilePath = fsSync.realpathSync(filePath);
  } catch {
    // If resolving fails, use the original path
  }

  let consumer = findConsumerForSourcePath(filePath);

  if (!consumer) {
    console.error(`Source map not found for file: ${filePath}. Available keys:`, Object.keys(sourceNodesByFilePath));
    throw new Error(`Source map not found for file: ${filePath}`);
  }

  // If this consumer's map file is newer on disk, reload before lookup (covers TS->BRS navigation after rebuild)
  const mapFilePath = (consumer as any).filePath + '.map';
  if (lastSourceMapLoadTime !== null && sourceMapBuildPath) {
    try {
      const stat = await fs.stat(mapFilePath);
      if (stat.mtimeMs > lastSourceMapLoadTime) {
        await loadSourceMaps(sourceMapBuildPath, { forceReload: true });
        consumer = findConsumerForSourcePath(filePath);
        if (!consumer) {
          throw new Error(`Source map not found for file after reload: ${filePath}`);
        }
      }
    } catch {
      /* skip */
    }
  }

  // For generatedPositionFor, we need to use the source path as it appears in the source map.
  // Iterate over consumer.sources and try each matching one until we get a position.
  let position: { line: number; column: number } | null = null;

  const normalizedFilePath = filePath.replace(/\/$/, '');
  const normalizedResolved = resolvedFilePath.replace(/\/$/, '');

  for (const source of consumer.sources) {
    const isMatch = getSourcePathCandidates(source, consumer).some((sourcePath) => {
      const normalizedSource = sourcePath.replace(/\/$/, '');
      return (
        normalizedSource === normalizedFilePath ||
        normalizedSource === normalizedResolved ||
        normalizedSource.endsWith(normalizedFilePath) ||
        normalizedSource.endsWith(normalizedResolved)
      );
    });

    if (isMatch) {
      position = consumer.generatedPositionFor({
        line: line + 1,
        column: column,
        source
      });
      if (position) {
        break;
      }
    }
  }

  if (!position) {
    const fileName = path.basename(filePath);
    for (const source of consumer.sources) {
      if (path.basename(source) === fileName) {
        position = consumer.generatedPositionFor({
          line: line + 1,
          column: column,
          source
        });
        if (position) {
          break;
        }
      }
    }
  }

  if (!position) {
    console.error(
      `No position found for ${filePath}:${line + 1}:${column}. Available sources:`,
      consumer.sources
    );
    return null;
  }

  return {
    source: (consumer as any).filePath,
    line: position.line,
    column: position.column,
    name: (consumer as any).filePath,
    generatedLine: line,
    generatedColumn: column,
    originalLine: position.line,
    originalColumn: position.column,
    lastGeneratedColumn: null
  } as typeof MappingItem;
}

let fileWatcher: vscode.FileSystemWatcher | undefined;
let debounceTimeout: NodeJS.Timeout | null = null;

export function setupFileWatcher(fullBuildPath: string) {
  cancelFileWatcher();
  const builderPath = vscode.Uri.file(fullBuildPath);
  fileWatcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(builderPath, '**/*.brs.map'));

  const debouncedLoadSourceMaps = async () => {
    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }
    debounceTimeout = setTimeout(async () => {
      if (sourceMapBuildPath) {
        await loadSourceMaps(sourceMapBuildPath, { forceReload: true });
      } else {
        await loadSourceMaps(fullBuildPath, { forceReload: true });
      }
    }, 500); // 500ms debounce
  };

  fileWatcher.onDidChange(async (uri) => {
    console.log(`File changed: ${uri.fsPath}`);
    await debouncedLoadSourceMaps();
  });

  fileWatcher.onDidCreate(async (uri) => {
    console.log(`File created: ${uri.fsPath}`);
    await debouncedLoadSourceMaps();
  });

  fileWatcher.onDidDelete(async (uri) => {
    console.log(`File deleted: ${uri.fsPath} - reloading source maps`);
    await debouncedLoadSourceMaps();
  });
}

export function cancelFileWatcher() {
  if (fileWatcher) {
    fileWatcher.dispose();
    fileWatcher = undefined;
  }
  if (debounceTimeout) {
    clearTimeout(debounceTimeout);
    debounceTimeout = null;
  }
}


export interface CleanupSourceMapsOptions {
  preserveSearchContext?: boolean;
}

export function cleanupSourceMaps(options?: CleanupSourceMapsOptions) {
  for (const filePath in loadedSourceMaps) {
    loadedSourceMaps[filePath].destroy();
    delete loadedSourceMaps[filePath];
  }
  for (const source in sourceNodesByFilePath) {
    delete sourceNodesByFilePath[source];
  }
  isSourceMapsLoaded = false;
  lastSourceMapLoadTime = null;
  if (!options?.preserveSearchContext) {
    sourceMapProjectRoot = null;
    sourceMapBuildPath = null;
  }
}
