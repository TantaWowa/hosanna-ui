import { createComponentLibraryBundle } from './component-library-bundle.js';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import fetch from 'node-fetch';
import { resolveAppConfig, type JsonObject } from './app-config-resolver.js';
import {
  compileShapes,
  SHAPE_RENDERER_CONTRACT_VERSION,
  type CompiledShapeAsset,
  type ShapeDelivery,
  type ShapeStyleEntry,
} from '../generation/shapes/shape-compiler.js';

export interface AppConfigCompilerSettings {
  enabled?: boolean;
  input?: string;
  expression?: string;
  platform?: string;
  out?: string;
  generatedDir?: string;
  shapeDelivery?: ShapeDelivery;
  fontDelivery?: FontDelivery;
  bundleId?: string;
  bundleRevision?: string;
  bundleConfigKey?: string;
  bundleOutputDir?: string;
  bundleOutputFormat?: 'files' | 'compLib';
  assetUrlRoot?: string;
  staticBundleManifest?: string;
  force?: boolean;
  rebuild?: boolean;
}

export interface CompileAppConfigOptions extends AppConfigCompilerSettings {
  cwd?: string;
}

export interface AssetBundleAssetConfig {
  key: string;
  url: string;
  fileName: string;
  required: boolean;
  size?: number;
  crc32?: number;
}

export interface AssetBundleConfig {
  bundleId: string;
  version: string;
  assets: AssetBundleAssetConfig[];
  compLib?: { uri: string; libraryName: string };
}

export interface StaticAssetBundleConfig extends AssetBundleConfig {
  cacheBundleId: string;
}

export interface CompileAppConfigResult {
  config: JsonObject;
  selectedFile: string;
  dependencyFiles: string[];
  outputFile: string;
  generatedDir: string;
  packageDir: string;
  bundleDir: string;
  bundleManifestFile: string;
  bundle: AssetBundleConfig;
  staticBundles: StaticAssetBundleConfig[];
  writtenFiles: string[];
  unchangedFiles: string[];
  removedFiles: string[];
  renderedShapeAssetCount: number;
  reusedShapeAssetCount: number;
}

export interface CleanAppConfigCompilerResult {
  removed: string[];
}

export type FontDelivery = 'embedded' | 'bundled';

interface FontObject {
  uri: string;
  size: number;
  delivery?: FontDelivery;
}

interface MaterializedAsset {
  path: string;
  buffer: Buffer;
  digest: string;
  kind: 'font' | 'shape';
}

interface StaticAssetBundleManifest {
  schemaVersion: number;
  bundles: StaticAssetBundleInput[];
}

interface StaticAssetBundleInput {
  bundleId: string;
  cacheBundleId?: string;
  sourceDir: string;
  outputFormat?: 'files' | 'compLib';
  revision?: string;
  assets?: Array<string | StaticAssetBundleAssetInput>;
  assetsFile?: string;
}

interface StaticAssetBundleAssetInput {
  source: string;
  fileName?: string;
  key?: string;
  required?: boolean;
}

interface StaticBundleCompilationPlan {
  bundles: StaticAssetBundleConfig[];
  files: Map<string, Buffer>;
}

interface PreparedStaticAssetBundle {
  bundleId: string;
  cacheBundleId: string;
  revision: string;
  outputFormat?: 'files' | 'compLib';
  assets: Array<AssetBundleAssetConfig & { digest: string }>;
}

interface WriteSummary {
  written: string[];
  unchanged: string[];
  removed: string[];
}

const LEDGER_FILE = '.hosanna-app-config-compiler.json';
const STATIC_BUNDLE_LEDGER_FILE = '.hosanna-static-asset-bundle-compiler.json';

export async function compileAppConfig(options: CompileAppConfigOptions = {}): Promise<CompileAppConfigResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const platform = cleanSegment(options.platform ?? 'roku', 'roku');
  const resolved = resolveAppConfig({
    cwd,
    input: options.input,
    expression: options.expression,
    platform: options.platform,
  });
  const selector = cleanSegment(options.expression ?? selectorFromFile(resolved.selectedFile), 'default');
  const generatedDir = resolveFromCwd(cwd, options.generatedDir ?? `src-generated/app-config/${platform}/${selector}`);
  const stateRoot = compilerStateRoot(cwd, options, generatedDir);
  const packageDir = path.join(generatedDir, 'package');
  const bundleId = cleanBundleId(options.bundleId ?? `${projectName(cwd)}-${platform}-${selector}`);
  const bundleConfigKey = options.bundleConfigKey?.trim() || 'compiledTheme';
  const bundleOutputRoot = resolveFromCwd(cwd, options.bundleOutputDir ?? 'public/asset-bundles');
  const bundleDir = path.join(bundleOutputRoot, bundleId);
  const assetCacheDir = path.join(stateRoot, '.asset-cache', 'shapes');
  const httpCacheDir = path.join(stateRoot, '.http-cache');
  const assetUrlRoot = normalizeUrlRoot(options.assetUrlRoot ?? '/asset-bundles');
  const finalConfig = deepClone(resolved.config);
  const dependencies = [...resolved.dependencyFiles];
  const bundleAssets: MaterializedAsset[] = [];

  const theme = ensureObject(finalConfig, 'theme');
  const fonts = ensureOptionalRecord(theme.fonts, 'theme.fonts');
  if (fonts) {
    theme.fonts = await materializeFonts(fonts, {
      cwd,
      bundleId,
      defaultDelivery: options.fontDelivery ?? 'embedded',
      dependencies,
      assets: bundleAssets,
      httpCacheDir,
    });
  }

  const shapes = ensureOptionalRecord(theme.shapes, 'theme.shapes') as Record<string, ShapeStyleEntry> | undefined;
  const compiledShapes: Record<string, CompiledShapeAsset> = {
    ...(ensureOptionalRecord(theme.compiledShapes, 'theme.compiledShapes') as Record<string, CompiledShapeAsset> | undefined ?? {}),
  };
  const packageAssets: MaterializedAsset[] = [];
  let renderedShapeAssetCount = 0;
  let reusedShapeAssetCount = 0;
  if (shapes) {
    const shapeResult = await compileShapes({
      shapes,
      defaultDelivery: options.shapeDelivery ?? 'runtime',
      bundleId,
      cacheDir: assetCacheDir,
      rebuild: options.rebuild === true,
      resolveStyle: styleKey => shapes[styleKey]
        ?? getPath(finalConfig, styleKey) as Partial<ShapeStyleEntry> | undefined,
    });
    renderedShapeAssetCount = shapeResult.renderedAssetCount;
    reusedShapeAssetCount = shapeResult.reusedAssetCount;
    const materializedShapes: Record<string, ShapeStyleEntry> = {};
    for (const key of Object.keys(shapes)) {
      materializedShapes[key] = { ...shapes[key], delivery: shapeResult.resolvedDeliveries[key] };
    }
    theme.shapes = materializedShapes;
    Object.assign(compiledShapes, shapeResult.compiledShapes);
    for (const asset of shapeResult.generatedAssets) {
      if (asset.deliveries.includes('bundled')) {
        bundleAssets.push({ path: asset.path, buffer: asset.buffer, digest: asset.contentDigest, kind: 'shape' });
      }
      if (asset.deliveries.includes('embedded')) {
        packageAssets.push({
          path: `assets/generated/shapes/${path.posix.basename(asset.path)}`,
          buffer: asset.buffer,
          digest: asset.contentDigest,
          kind: 'shape',
        });
      }
    }
  }
  theme.compiledShapes = compiledShapes;

  const descriptorAssets = bundleAssets
    .sort((left, right) => compareStrings(left.path, right.path))
    .map(asset => ({
      key: asset.path,
      url: `${assetUrlRoot}/${bundleId}/${asset.path}`,
      fileName: asset.path,
      required: true,
    }));
  const bundle: AssetBundleConfig = {
    bundleId,
    version: `sha256:${hashJson({
      rendererContractVersion: SHAPE_RENDERER_CONTRACT_VERSION,
      bundleRevision: options.bundleRevision ?? '',
      assets: bundleAssets.map(asset => ({ path: asset.path, digest: asset.digest, kind: asset.kind })),
    })}`,
    assets: descriptorAssets,
  };
  const componentLibraryFiles = options.bundleOutputFormat === 'compLib'
    ? createComponentLibraryBundle(bundle, new Map(bundleAssets.map(asset => [asset.path, asset.buffer])), `${assetUrlRoot}/${bundleId}`)
    : undefined;
  const existingBundles = ensureOptionalRecord(finalConfig.assetBundles, 'assetBundles') ?? {};
  finalConfig.assetBundles = {
    ...existingBundles,
    [bundleConfigKey]: mergeBundleDescriptor(existingBundles[bundleConfigKey], bundle),
  };

  const staticBundlePlan = options.staticBundleManifest
    ? prepareStaticAssetBundles({
      cwd,
      manifestFile: options.staticBundleManifest,
      assetUrlRoot,
      bundleRevision: options.bundleRevision ?? '',
      dependencies,
      outputFormat: options.bundleOutputFormat,
    })
    : undefined;

  const configFileName = path.basename(resolved.selectedFile);
  const defaultOutputFile = path.join(packageDir, 'assets', 'meta', configFileName);
  const outputFile = options.out ? resolveFromCwd(cwd, options.out) : defaultOutputFile;
  const packageFiles = new Map<string, Buffer>();
  for (const asset of packageAssets) packageFiles.set(asset.path, asset.buffer);
  if (isInside(packageDir, outputFile)) {
    packageFiles.set(toPosix(path.relative(packageDir, outputFile)), jsonBuffer(finalConfig));
  }
  const packageSummary = writeOwnedTree(packageDir, packageFiles, options.force === true);
  if (!isInside(packageDir, outputFile)) writeBuffer(outputFile, jsonBuffer(finalConfig), options.force === true, packageSummary);

  const bundleFiles = new Map<string, Buffer>();
  if (componentLibraryFiles) {
    for (const [name, bytes] of componentLibraryFiles) bundleFiles.set(name, bytes);
  } else {
    for (const asset of bundleAssets) bundleFiles.set(asset.path, asset.buffer);
  }
  bundleFiles.set('asset-bundle.json', jsonBuffer(bundle));
  const bundleSummary = writeOwnedTree(bundleDir, bundleFiles, options.force === true);
  const bundleManifestFile = path.join(bundleDir, 'asset-bundle.json');
  const staticBundleSummary = staticBundlePlan
    ? writeOwnedTree(
      bundleOutputRoot,
      staticBundlePlan.files,
      options.force === true,
      STATIC_BUNDLE_LEDGER_FILE,
    )
    : emptySummary();
  writeActivePackagePointer(stateRoot, packageDir, outputFile);

  const combined = combineSummaries(packageSummary, bundleSummary, staticBundleSummary);
  return {
    config: finalConfig,
    selectedFile: resolved.selectedFile,
    dependencyFiles: dependencies,
    outputFile,
    generatedDir,
    packageDir,
    bundleDir,
    bundleManifestFile,
    bundle,
    staticBundles: staticBundlePlan?.bundles ?? [],
    writtenFiles: combined.written,
    unchangedFiles: combined.unchanged,
    removedFiles: combined.removed,
    renderedShapeAssetCount,
    reusedShapeAssetCount,
  };
}

async function materializeFonts(
  fonts: Record<string, unknown>,
  context: {
    cwd: string;
    bundleId: string;
    defaultDelivery: FontDelivery;
    dependencies: string[];
    assets: MaterializedAsset[];
    httpCacheDir: string;
  },
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(fonts)) {
    const value = fonts[key];
    const legacyUri = typeof value === 'string' ? value.split(',')[0].trim() : undefined;
    if (legacyUri !== undefined && (context.defaultDelivery !== 'bundled' || !/^(pkg:\/|https?:\/\/)/i.test(legacyUri))) {
      result[key] = value;
      continue;
    }
    const font = legacyUri !== undefined ? { uri: legacyUri, delivery: context.defaultDelivery } : validateFontObject(value, `theme.fonts.${key}`);
    const delivery = font.delivery ?? context.defaultDelivery;
    if (delivery === 'embedded') {
      result[key] = deepClone(font);
      continue;
    }
    const source = await readFontSource(context.cwd, font.uri, context.dependencies, context.httpCacheDir);
    const digestValue = digest(source.buffer);
    const extension = safeExtension(source.fileName);
    const assetPath = `fonts/${digestValue}${extension}`;
    if (!context.assets.some(asset => asset.path === assetPath)) {
      context.assets.push({ path: assetPath, buffer: source.buffer, digest: digestValue, kind: 'font' });
    }
    const uri = `cachefs:/hosanna-assets/${context.bundleId}/${assetPath}`;
    result[key] = typeof value === 'string' ? value.replace(font.uri, uri) : {
      ...font,
      delivery: 'bundled',
      uri,
    };
  }
  return result;
}

export function cleanAppConfigCompiler(options: CompileAppConfigOptions = {}): CleanAppConfigCompilerResult {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const platform = cleanSegment(options.platform ?? 'roku', 'roku');
  const selector = cleanSegment(cleanSelector(options), 'default');
  const generatedDir = resolveFromCwd(cwd, options.generatedDir ?? `src-generated/app-config/${platform}/${selector}`);
  const stateRoot = compilerStateRoot(cwd, options, generatedDir);
  const packageDir = path.join(generatedDir, 'package');
  const bundleId = cleanBundleId(options.bundleId ?? `${projectName(cwd)}-${platform}-${selector}`);
  const bundleOutputRoot = resolveFromCwd(cwd, options.bundleOutputDir ?? 'public/asset-bundles');
  const bundleDir = path.join(bundleOutputRoot, bundleId);
  const assetCacheDir = path.join(stateRoot, '.asset-cache');
  const httpCacheDir = path.join(stateRoot, '.http-cache');
  const pointer = path.join(stateRoot, '.active-package.json');
  const removed: string[] = [];

  for (const target of [packageDir, bundleDir, assetCacheDir, httpCacheDir]) {
    if (!fs.existsSync(target)) continue;
    fs.rmSync(target, { recursive: true, force: true });
    removed.push(target);
  }
  if (activePointerTargets(pointer, packageDir)) {
    fs.rmSync(pointer, { force: true });
    removed.push(pointer);
  }
  if (options.staticBundleManifest) {
    removed.push(...cleanOwnedTree(bundleOutputRoot, STATIC_BUNDLE_LEDGER_FILE));
  }
  return { removed };
}

function prepareStaticAssetBundles(options: {
  cwd: string;
  manifestFile: string;
  assetUrlRoot: string;
  bundleRevision: string;
  dependencies: string[];
  outputFormat?: 'files' | 'compLib';
}): StaticBundleCompilationPlan {
  const manifestFile = resolveFromCwd(options.cwd, options.manifestFile);
  if (!fs.existsSync(manifestFile)) {
    throw new Error(`Static asset-bundle manifest not found: ${manifestFile}`);
  }
  if (!options.dependencies.includes(manifestFile)) options.dependencies.push(manifestFile);
  const manifest = parseStaticBundleManifest(manifestFile);
  const manifestDir = path.dirname(manifestFile);
  const ownedFiles = new Map<string, Buffer>();
  const preparedBundles: PreparedStaticAssetBundle[] = [];
  const seenBundleIds = new Set<string>();

  for (const input of [...manifest.bundles].sort((left, right) => compareStrings(left.bundleId, right.bundleId))) {
    const bundleId = cleanBundleId(input.bundleId);
    const cacheBundleId = cleanBundleId(input.cacheBundleId ?? bundleId);
    if (seenBundleIds.has(bundleId)) throw new Error(`Static asset-bundle manifest contains duplicate bundleId: ${bundleId}`);
    seenBundleIds.add(bundleId);
    const sourceDir = path.resolve(manifestDir, input.sourceDir);
    if (!isInside(options.cwd, sourceDir)) {
      throw new Error(`Static asset-bundle sourceDir must stay inside the project: ${input.sourceDir}`);
    }
    const assets: Array<AssetBundleAssetConfig & { digest: string }> = [];
    const seenAssetKeys = new Set<string>();

    for (const rawAsset of loadStaticAssetInputs(input, manifestDir, options.cwd, options.dependencies)) {
      const asset = normalizeStaticAssetInput(rawAsset);
      const required = asset.required !== false;
      const sourceRelative = safeRelativeAssetPath(asset.source, `${bundleId} source`);
      const fileName = safeRelativeAssetPath(asset.fileName ?? asset.source, `${bundleId} fileName`);
      const key = asset.key?.trim() || fileName;
      if (seenAssetKeys.has(key)) throw new Error(`Static asset bundle ${bundleId} contains duplicate asset key: ${key}`);
      seenAssetKeys.add(key);
      const sourceFile = path.resolve(sourceDir, sourceRelative);
      if (!isInside(sourceDir, sourceFile)) throw new Error(`Static asset source escapes sourceDir: ${asset.source}`);
      if (!fs.existsSync(sourceFile)) {
        if (required) throw new Error(`Required static asset-bundle source not found for ${bundleId}: ${sourceFile}`);
        continue;
      }
      const stat = fs.statSync(sourceFile);
      if (!stat.isFile()) throw new Error(`Static asset-bundle source is not a file for ${bundleId}: ${sourceFile}`);
      if (!options.dependencies.includes(sourceFile)) options.dependencies.push(sourceFile);
      const buffer = fs.readFileSync(sourceFile);
      const contentDigest = digest(buffer);
      addOwnedFile(ownedFiles, `${cacheBundleId}/${fileName}`, buffer);
      assets.push({
        key,
        url: `${options.assetUrlRoot}/${cacheBundleId}/${fileName}`,
        fileName,
        required,
        digest: contentDigest,
      });
    }

    assets.sort((left, right) => compareStrings(left.key, right.key));
    preparedBundles.push({
      bundleId,
      cacheBundleId,
      revision: input.revision ?? '',
      outputFormat: input.outputFormat ?? options.outputFormat,
      assets,
    });
  }

  const cacheVersions = new Map<string, string>();
  for (const cacheBundleId of [...new Set(preparedBundles.map(bundle => bundle.cacheBundleId))].sort()) {
    const cacheBundles = preparedBundles.filter(bundle => bundle.cacheBundleId === cacheBundleId);
    cacheVersions.set(cacheBundleId, `sha256:${hashJson({
      cacheBundleId,
      bundleRevision: options.bundleRevision,
      bundles: cacheBundles.map(bundle => ({
        bundleId: bundle.bundleId,
        revision: bundle.revision,
        assets: bundle.assets.map(({ key, fileName, required, digest: contentDigest }) => ({
          key,
          fileName,
          required,
          digest: contentDigest,
        })),
      })),
    })}`);
  }

  const bundles = preparedBundles.map((prepared): StaticAssetBundleConfig => {
    const bundle: StaticAssetBundleConfig = {
      bundleId: prepared.bundleId,
      cacheBundleId: prepared.cacheBundleId,
      version: cacheVersions.get(prepared.cacheBundleId) ?? '',
      assets: prepared.assets.map(({ digest: _digest, ...asset }) => asset),
    };
    if (prepared.outputFormat === 'compLib') {
      const inputs = new Map(bundle.assets.map(asset => [asset.fileName, ownedFiles.get(`${prepared.cacheBundleId}/${asset.fileName}`)!]));
      const archive = createComponentLibraryBundle(bundle, inputs, `${options.assetUrlRoot}/${bundle.bundleId}`);
      for (const [name, bytes] of archive) addOwnedFile(ownedFiles, `${bundle.bundleId}/${name}`, bytes);
    }
    addOwnedFile(ownedFiles, `${bundle.bundleId}/asset-bundle.json`, jsonBuffer(bundle));
    return bundle;
  });

  for (const prepared of preparedBundles) {
    if (prepared.outputFormat !== 'compLib') continue;
    for (const asset of prepared.assets) {
      const sharedByFiles = preparedBundles.some(other => other.outputFormat !== 'compLib' && other.cacheBundleId === prepared.cacheBundleId && other.assets.some(candidate => candidate.fileName === asset.fileName));
      if (!sharedByFiles) ownedFiles.delete(`${prepared.cacheBundleId}/${asset.fileName}`);
    }
  }
  return {
    bundles,
    files: ownedFiles,
  };
}

function parseStaticBundleManifest(filePath: string): StaticAssetBundleManifest {
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Failed to parse static asset-bundle manifest ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(value)) throw new Error(`Static asset-bundle manifest must be an object: ${filePath}`);
  if (value.schemaVersion !== 1) throw new Error(`Static asset-bundle manifest schemaVersion must be 1: ${filePath}`);
  if (!Array.isArray(value.bundles)) throw new Error(`Static asset-bundle manifest bundles must be an array: ${filePath}`);
  for (const [index, bundle] of value.bundles.entries()) {
    if (!isRecord(bundle)) throw new Error(`Static asset-bundle manifest bundles[${index}] must be an object`);
    if (typeof bundle.bundleId !== 'string' || !bundle.bundleId.trim()) {
      throw new Error(`Static asset-bundle manifest bundles[${index}].bundleId must be a non-empty string`);
    }
    if (bundle.cacheBundleId !== undefined && (typeof bundle.cacheBundleId !== 'string' || !bundle.cacheBundleId.trim())) {
      throw new Error(`Static asset-bundle manifest bundles[${index}].cacheBundleId must be a non-empty string`);
    }
    if (bundle.outputFormat !== undefined && bundle.outputFormat !== 'files' && bundle.outputFormat !== 'compLib') throw new Error('Static asset-bundle outputFormat must be files or compLib');
    if (typeof bundle.sourceDir !== 'string' || !bundle.sourceDir.trim()) {
      throw new Error(`Static asset-bundle manifest bundles[${index}].sourceDir must be a non-empty string`);
    }
    if (bundle.assets !== undefined && !Array.isArray(bundle.assets)) {
      throw new Error(`Static asset-bundle manifest bundles[${index}].assets must be an array`);
    }
    if (bundle.assetsFile !== undefined && (typeof bundle.assetsFile !== 'string' || !bundle.assetsFile.trim())) {
      throw new Error(`Static asset-bundle manifest bundles[${index}].assetsFile must be a non-empty string`);
    }
    if (bundle.assets === undefined && bundle.assetsFile === undefined) {
      throw new Error(`Static asset-bundle manifest bundles[${index}] must define assets or assetsFile`);
    }
  }
  return deepClone(value) as unknown as StaticAssetBundleManifest;
}

function loadStaticAssetInputs(
  input: StaticAssetBundleInput,
  manifestDir: string,
  cwd: string,
  dependencies: string[],
): Array<string | StaticAssetBundleAssetInput> {
  const inlineAssets = input.assets ?? [];
  if (!input.assetsFile) return inlineAssets;
  const assetsFile = path.resolve(manifestDir, input.assetsFile);
  if (!isInside(cwd, assetsFile)) {
    throw new Error(`Static asset-bundle assetsFile must stay inside the project: ${input.assetsFile}`);
  }
  if (!fs.existsSync(assetsFile)) {
    throw new Error(`Static asset-bundle assetsFile not found for ${input.bundleId}: ${assetsFile}`);
  }
  if (!dependencies.includes(assetsFile)) dependencies.push(assetsFile);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(assetsFile, 'utf8'));
  } catch (error) {
    throw new Error(`Failed to parse static asset-bundle assetsFile ${assetsFile}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const values = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.assets)
      ? parsed.assets
      : undefined;
  if (!values) throw new Error(`Static asset-bundle assetsFile must be an array or an object with assets: ${assetsFile}`);
  const fileAssets = values.map((value, index): string | StaticAssetBundleAssetInput => {
    if (typeof value === 'string') return value;
    if (!isRecord(value)) throw new Error(`Static asset-bundle assetsFile ${assetsFile} asset ${index} must be a path or object`);
    const source = typeof value.source === 'string'
      ? value.source
      : typeof value.fileName === 'string'
        ? value.fileName
        : undefined;
    if (!source) throw new Error(`Static asset-bundle assetsFile ${assetsFile} asset ${index} requires source or fileName`);
    return {
      source,
      ...(typeof value.fileName === 'string' ? { fileName: value.fileName } : {}),
      ...(typeof value.key === 'string' ? { key: value.key } : {}),
      ...(typeof value.required === 'boolean' ? { required: value.required } : {}),
    };
  });
  return [...inlineAssets, ...fileAssets];
}

function normalizeStaticAssetInput(value: string | StaticAssetBundleAssetInput): StaticAssetBundleAssetInput {
  if (typeof value === 'string') {
    if (!value.trim()) throw new Error('Static asset-bundle asset path must be non-empty');
    return { source: value };
  }
  if (!isRecord(value) || typeof value.source !== 'string' || !value.source.trim()) {
    throw new Error('Static asset-bundle asset must be a path or { source, fileName?, key?, required? }');
  }
  if (value.fileName !== undefined && (typeof value.fileName !== 'string' || !value.fileName.trim())) {
    throw new Error('Static asset-bundle asset fileName must be a non-empty string');
  }
  if (value.key !== undefined && (typeof value.key !== 'string' || !value.key.trim())) {
    throw new Error('Static asset-bundle asset key must be a non-empty string');
  }
  if (value.required !== undefined && typeof value.required !== 'boolean') {
    throw new Error('Static asset-bundle asset required must be boolean');
  }
  return deepClone(value) as unknown as StaticAssetBundleAssetInput;
}

function safeRelativeAssetPath(value: string, label: string): string {
  const relative = toPosix(value.trim()).replace(/^\/+/, '');
  if (!relative || relative.split('/').includes('..')) {
    throw new Error(`${label} must be a safe project-relative path: ${value}`);
  }
  const normalized = path.posix.normalize(relative);
  if (normalized === '.') throw new Error(`${label} must be a safe project-relative path: ${value}`);
  return normalized;
}

function addOwnedFile(files: Map<string, Buffer>, relativePath: string, contents: Buffer): void {
  const existing = files.get(relativePath);
  if (existing && !existing.equals(contents)) {
    throw new Error(`Static asset-bundle outputs collide with different contents: ${relativePath}`);
  }
  files.set(relativePath, contents);
}

function cleanSelector(options: CompileAppConfigOptions): string {
  if (options.expression?.trim()) return options.expression;
  if (!options.input?.trim()) return 'default';
  const selectedFromFile = selectorFromFile(options.input);
  if (selectedFromFile !== 'default') return selectedFromFile;
  const input = options.input.trim();
  if (!input.includes('/') && !input.includes(path.sep) && path.extname(input) === '') return input;
  return 'default';
}

function activePointerTargets(pointer: string, packageDir: string): boolean {
  if (!fs.existsSync(pointer)) return false;
  try {
    const value = JSON.parse(fs.readFileSync(pointer, 'utf8')) as { packageDir?: unknown };
    return typeof value.packageDir === 'string' && path.resolve(value.packageDir) === path.resolve(packageDir);
  } catch {
    return false;
  }
}

async function readFontSource(
  cwd: string,
  uri: string,
  dependencies: string[],
  httpCacheDir: string,
): Promise<{ buffer: Buffer; fileName: string }> {
  if (uri.startsWith('pkg:/')) {
    const relative = uri.slice('pkg:/'.length).replace(/^\/+/, '');
    const candidates = [path.resolve(cwd, relative), path.resolve(cwd, 'public', relative)]
      .filter(candidate => isInside(cwd, candidate));
    const selected = candidates.find(candidate => fs.existsSync(candidate));
    if (!selected) throw new Error(`Bundled font source not found: ${uri}`);
    if (!dependencies.includes(selected)) dependencies.push(selected);
    return { buffer: fs.readFileSync(selected), fileName: selected };
  }
  if (/^https?:\/\//i.test(uri)) {
    const cacheKey = createHash('sha256').update(uri).digest('hex');
    const bodyPath = path.join(httpCacheDir, `${cacheKey}.bin`);
    const metadataPath = path.join(httpCacheDir, `${cacheKey}.json`);
    const cached = readHttpCacheMetadata(metadataPath);
    const headers: Record<string, string> = {};
    if (cached.etag) headers['If-None-Match'] = cached.etag;
    if (cached.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    const response = await fetch(uri, { headers });
    if (response.status === 304) {
      if (!fs.existsSync(bodyPath)) throw new Error(`Bundled font download returned 304 without a cached body: ${uri}`);
      return { buffer: fs.readFileSync(bodyPath), fileName: cached.fileName || new URL(uri).pathname };
    }
    if (!response.ok) throw new Error(`Bundled font download failed (${response.status} ${response.statusText}): ${uri}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const fileName = new URL(uri).pathname;
    const summary: WriteSummary = { written: [], unchanged: [], removed: [] };
    writeBuffer(bodyPath, buffer, false, summary);
    writeBuffer(metadataPath, jsonBuffer({
      schemaVersion: 1,
      uri,
      fileName,
      etag: response.headers?.get('etag') || undefined,
      lastModified: response.headers?.get('last-modified') || undefined,
    }), false, summary);
    return { buffer, fileName };
  }
  throw new Error(`Unsupported bundled font URI: ${uri}`);
}

function readHttpCacheMetadata(filePath: string): { etag?: string; lastModified?: string; fileName?: string } {
  if (!fs.existsSync(filePath)) return {};
  try {
    const value = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    return {
      etag: typeof value.etag === 'string' ? value.etag : undefined,
      lastModified: typeof value.lastModified === 'string' ? value.lastModified : undefined,
      fileName: typeof value.fileName === 'string' ? value.fileName : undefined,
    };
  } catch {
    return {};
  }
}

function validateFontObject(value: unknown, jsonPath: string): FontObject {
  if (!isRecord(value)) throw new Error(`${jsonPath} must be a legacy string or { uri, size, delivery? }`);
  if (typeof value.uri !== 'string' || value.uri.trim() === '') throw new Error(`${jsonPath}.uri must be a non-empty string`);
  if (typeof value.size !== 'number' || !Number.isFinite(value.size) || value.size <= 0) throw new Error(`${jsonPath}.size must be a positive number`);
  if (value.delivery !== undefined && value.delivery !== 'embedded' && value.delivery !== 'bundled') {
    throw new Error(`${jsonPath}.delivery must be embedded or bundled`);
  }
  return deepClone(value) as unknown as FontObject;
}

function mergeBundleDescriptor(existing: unknown, generated: AssetBundleConfig): AssetBundleConfig {
  if (!isRecord(existing)) return generated;
  if (typeof existing.bundleId === 'string' && existing.bundleId !== generated.bundleId) {
    throw new Error(`assetBundles entry already uses bundleId ${existing.bundleId}; expected ${generated.bundleId}`);
  }
  const existingAssets = Array.isArray(existing.assets) ? existing.assets.filter(isRecord) : [];
  const byKey = new Map<string, AssetBundleAssetConfig>();
  for (const asset of existingAssets) {
    if (typeof asset.key === 'string' && typeof asset.url === 'string') {
      byKey.set(asset.key, asset as unknown as AssetBundleAssetConfig);
    }
  }
  for (const asset of generated.assets) byKey.set(asset.key, asset);
  return { ...generated, assets: [...byKey.values()].sort((left, right) => compareStrings(left.key, right.key)) };
}

function writeOwnedTree(
  root: string,
  files: Map<string, Buffer>,
  force: boolean,
  ledgerFile = LEDGER_FILE,
): WriteSummary {
  const summary: WriteSummary = { written: [], unchanged: [], removed: [] };
  const ledgerPath = path.join(root, ledgerFile);
  const previous = readLedger(ledgerPath);
  const current = [...files.keys()].sort();
  for (const oldRelative of previous) {
    if (current.includes(oldRelative)) continue;
    const oldPath = path.resolve(root, oldRelative);
    if (!isInside(root, oldPath) || !fs.existsSync(oldPath)) continue;
    fs.rmSync(oldPath, { force: true });
    summary.removed.push(oldPath);
  }
  for (const [relative, contents] of files) {
    const destination = path.resolve(root, relative);
    if (!isInside(root, destination)) throw new Error(`Refusing to write compiler output outside ${root}: ${relative}`);
    writeBuffer(destination, contents, force, summary);
  }
  writeBuffer(ledgerPath, jsonBuffer({ schemaVersion: 1, files: current }), force, summary);
  return summary;
}

function cleanOwnedTree(root: string, ledgerFile: string): string[] {
  const ledgerPath = path.join(root, ledgerFile);
  const removed: string[] = [];
  for (const relative of readLedger(ledgerPath)) {
    const target = path.resolve(root, relative);
    if (!isInside(root, target) || !fs.existsSync(target)) continue;
    fs.rmSync(target, { force: true });
    removed.push(target);
  }
  if (fs.existsSync(ledgerPath)) {
    fs.rmSync(ledgerPath, { force: true });
    removed.push(ledgerPath);
  }
  return removed;
}

function writeBuffer(destination: string, contents: Buffer, force: boolean, summary: WriteSummary): void {
  if (!force && fs.existsSync(destination) && fs.readFileSync(destination).equals(contents)) {
    summary.unchanged.push(destination);
    return;
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temp = `${destination}.tmp-${process.pid}`;
  fs.writeFileSync(temp, contents);
  fs.renameSync(temp, destination);
  summary.written.push(destination);
}

function writeActivePackagePointer(stateRoot: string, packageDir: string, outputFile: string): void {
  const pointer = path.join(stateRoot, '.active-package.json');
  const summary: WriteSummary = { written: [], unchanged: [], removed: [] };
  writeBuffer(pointer, jsonBuffer({ schemaVersion: 1, packageDir, outputFile }), false, summary);
}

function compilerStateRoot(
  cwd: string,
  options: CompileAppConfigOptions,
  generatedDir: string,
): string {
  return options.generatedDir
    ? generatedDir
    : path.join(cwd, 'src-generated', 'app-config');
}

function readLedger(filePath: string): string[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { files?: unknown };
    return Array.isArray(parsed.files) ? parsed.files.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function combineSummaries(...summaries: WriteSummary[]): WriteSummary {
  return {
    written: summaries.flatMap(summary => summary.written),
    unchanged: summaries.flatMap(summary => summary.unchanged),
    removed: summaries.flatMap(summary => summary.removed),
  };
}

function emptySummary(): WriteSummary {
  return { written: [], unchanged: [], removed: [] };
}

function ensureObject(parent: JsonObject, key: string): JsonObject {
  const value = parent[key];
  if (value === undefined) {
    const created: JsonObject = {};
    parent[key] = created;
    return created;
  }
  if (!isRecord(value)) throw new Error(`${key} must be an object`);
  return value;
}

function ensureOptionalRecord(value: unknown, jsonPath: string): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`${jsonPath} must be an object`);
  return value;
}

function getPath(root: unknown, dottedPath: string): unknown {
  let value = root;
  for (const part of dottedPath.replace(/^~/, '').split('.')) {
    if (!isRecord(value)) return undefined;
    value = value[part];
  }
  return value;
}

function selectorFromFile(filePath: string): string {
  const match = path.basename(filePath).match(/^app\.config\.([^.]+)\.json$/);
  return match?.[1] ?? 'default';
}

function projectName(cwd: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8')) as { name?: string };
    if (typeof pkg.name === 'string') return cleanSegment(pkg.name.split('/').pop() ?? '', 'app');
  } catch { /* use folder */ }
  return cleanSegment(path.basename(cwd), 'app');
}

function cleanBundleId(value: string): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  if (!cleaned) throw new Error('bundleId must contain at least one safe character');
  return cleaned;
}

function cleanSegment(value: string, fallback: string): string {
  return value.trim().replace(/[^a-zA-Z0-9._-]+/g, '-') || fallback;
}

function normalizeUrlRoot(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  return trimmed || '/asset-bundles';
}

function safeExtension(fileName: string): string {
  const extension = path.extname(fileName).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : '.ttf';
}

function resolveFromCwd(cwd: string, value: string): string { return path.isAbsolute(value) ? path.normalize(value) : path.resolve(cwd, value); }
function toPosix(value: string): string { return value.split(path.sep).join('/'); }
function isInside(root: string, candidate: string): boolean { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function isRecord(value: unknown): value is JsonObject { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function deepClone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function jsonBuffer(value: unknown): Buffer { return Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
function digest(value: Buffer): string { return createHash('sha256').update(value).digest('hex').slice(0, 24); }
function hashJson(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
function compareStrings(left: string, right: string): number { return left < right ? -1 : left > right ? 1 : 0; }
