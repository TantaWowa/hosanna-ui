import { spawn } from 'child_process';
import { resolveCompilerCommand } from '../updater/compiler-project.js';
import fs from 'fs';
import path from 'path';
import {
  writeResolvedBuildConfig,
  type BuildConfigOverlayInput,
  type BuildConfigWriteOptions,
} from '../support-tools/build-config-resolver.js';
import { runHosanna, type RunHosannaOptions } from './run-controller.js';
import { canonicalizeRunTargetKind, isRunPlatform, type RunResult } from './types.js';
import { publicTargetToRunTargetInput, type RunPlan } from './planner.js';
import { compileAppConfig, type CompileAppConfigOptions, type CompileAppConfigResult } from '../lib/app-config-compiler.js';
import {
  cleanHsconfigGeneratedOutputs,
  type CleanHsconfigGeneratedOutputsOptions,
  type CleanHsconfigGeneratedOutputsResult,
} from './hsconfig-static-assets.js';
import { resolveAppLocalViteExecutable } from './web-build.js';
import { bundleWebApp, type BundleWebAppOptions } from './web-build.js';
import { prepareAppArtwork, type PreparedAppArtwork } from '../artwork/app-artwork.js';
import { rokuFrameworkNotices } from '../lib/roku-framework-notices.js';

export interface ExecuteRunPlanOptions {
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  /** In-memory release overlays. Kept out of the serializable run plan to avoid leaking values. */
  buildConfigOverlays?: readonly BuildConfigOverlayInput[];
  /** Execute configuration and compilation actions without starting the platform runner. */
  prepareOnly?: boolean;
  prepareArtwork?: typeof prepareAppArtwork;
  runHosanna?: (options: RunHosannaOptions) => Promise<RunResult>;
  writeBuildConfig?: (options: BuildConfigWriteOptions) => unknown;
  cleanRuntime?: (options: { cwd: string; paths: string[] }) => unknown;
  cleanOutputRoot?: (options: { cwd: string; path: string }) => unknown;
  stageWebAssets?: (options: StageWebAssetsOptions) => unknown;
  stageRokuShell?: (options: StageRokuShellOptions) => unknown;
  bundleWebApp?: (options: BundleWebAppOptions) => Promise<void>;
  stageBuildConfigRuntime?: (options: BuildConfigRuntimeStageOptions) => unknown;
  compileAppConfig?: (options: CompileAppConfigOptions) => Promise<CompileAppConfigResult>;
  stageAppConfigPackage?: (options: AppConfigPackageStageOptions) => unknown;
  cleanHsconfigGeneratedOutputs?: (
    options: CleanHsconfigGeneratedOutputsOptions,
  ) => CleanHsconfigGeneratedOutputsResult | unknown;
  runCommand?: (command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv | Record<string, string | undefined> }) => Promise<void>;
  resolveViteExecutable?: (cwd: string) => string;
}

export interface BuildConfigRuntimeStageOptions {
  cwd: string;
  source: string;
  destination: string;
}

export interface AppConfigPackageStageOptions {
  cwd: string;
  packageDir: string;
  destination: string;
  ledgerDir?: string;
}

export interface StageWebAssetsOptions {
  cwd: string;
  source: string;
  destination: string;
}

export interface StageRokuShellOptions {
  cwd: string;
  source: string;
  destination: string;
}

export async function executeRunPlan(plan: RunPlan, options: ExecuteRunPlanOptions = {}): Promise<RunResult> {
  if (!isRunPlatform(plan.resolved.platform) ||
      (plan.resolved.target !== 'emulator' && !(plan.resolved.platform === 'roku' && plan.resolved.target === 'device'))) {
    throw new Error('Hosanna launches only Roku or Roku emulated in web.');
  }
  const env = createExecutionEnv(plan, options.env ?? process.env);
  let artwork: PreparedAppArtwork | undefined;
  let sourceRoot = plan.resolved.sourceRoot ?? undefined;
  let compiledAppConfig: CompileAppConfigResult | undefined;
  let artifactPath = plan.resolved.isolation?.webOutDir
    ?? plan.resolved.isolation?.sourceRoot
    ?? plan.resolved.appPackage
    ?? undefined;

  for (const action of plan.actions) {
    if (action.type === 'artwork:prepare') {
      const platform = plan.resolved.target === 'emulator' ? 'browser' : plan.resolved.platform;
      {
        artwork = await (options.prepareArtwork ?? prepareAppArtwork)({
          cwd: plan.cwd, app: plan.resolved.appKey ?? 'default', platform,
          manifest: plan.resolved.artwork!,
        });
        env.HST_APP_ARTWORK_MANIFEST = artwork.manifestPath;
        env.HST_APP_ARTWORK_RECEIPT = artwork.receiptPath;
      }
      continue;
    }
    if (action.type === 'clean-output-root') {
      (options.cleanOutputRoot ?? cleanIsolatedOutputRoot)({
        cwd: plan.cwd,
        path: stringOption(action.options?.path, ''),
      });
      continue;
    }
    if (action.type === 'web:stage-assets') {
      (options.stageWebAssets ?? stageWebAssets)({
        cwd: plan.cwd,
        source: stringOption(action.options?.source, 'assets'),
        destination: stringOption(action.options?.destination, ''),
      });
      continue;
    }
    if (action.type === 'roku:stage-shell') {
      (options.stageRokuShell ?? stageRokuShell)({
        cwd: plan.cwd,
        source: stringOption(action.options?.source, 'platforms/roku/src'),
        destination: stringOption(action.options?.destination, ''),
      });
      continue;
    }
    if (action.type === 'clean-runtime') {
      (options.cleanRuntime ?? cleanRuntimeOutputs)({
        cwd: plan.cwd,
        paths: cleanRuntimePaths(action),
      });
      continue;
    }
    if (action.type === 'build-config:resolve') {
      (options.writeBuildConfig ?? writeResolvedBuildConfig)({
        cwd: plan.cwd,
        env: plan.resolved.env,
        platform: plan.resolved.buildConfigPlatform,
        profile: plan.resolved.profile ?? undefined,
        allowProfileInProd: plan.resolved.env === 'prod' && Boolean(plan.resolved.profile),
        out: stringOption(action.options?.out, 'assets/meta/build-config.json'),
        processEnv: env,
        overlays: options.buildConfigOverlays,
      });
      continue;
    }
    if (action.type === 'app-config:compile') {
      compiledAppConfig = await (options.compileAppConfig ?? compileAppConfig)({
        cwd: plan.cwd,
        ...(plan.resolved.appConfigCompiler ?? {}),
        platform: plan.resolved.appConfigCompiler?.platform ?? plan.resolved.buildConfigPlatform,
      });
      continue;
    }
    if (action.type === 'compiler:install') {
      await (options.runCommand ?? runCommand)('hst', ['compiler:install'], { cwd: plan.cwd, env });
      continue;
    }
    if (action.type === 'hsc') {
      const hscArgs = action.args ?? ['--project', plan.resolved.hscProject ?? 'platforms/hsconfig-roku.json'];
      (options.cleanHsconfigGeneratedOutputs ?? cleanHsconfigGeneratedOutputs)({
        cwd: plan.cwd,
        hsconfig: plan.resolved.hscProject ?? 'platforms/hsconfig-roku.json',
        ...(plan.resolved.isolation?.compilerOutDir ? { outDir: plan.resolved.isolation.compilerOutDir } : {}),
        logger: target => console.info(`Cleaning generated Roku output: ${target}`),
      });
      await (options.runCommand ?? runCommand)(resolveCompilerCommand(plan.cwd), hscArgs, { cwd: plan.cwd, env });
      continue;
    }
    if (action.type === 'build-config:stage-runtime') {
      (options.stageBuildConfigRuntime ?? stageBuildConfigRuntime)({
        cwd: plan.cwd,
        source: stringOption(action.options?.source, 'assets/meta/build-config.json'),
        destination: stringOption(action.options?.destination, 'platforms/roku/src/assets/meta/build-config.json'),
      });
      for (const { src, dest } of rokuFrameworkNotices(plan.cwd)) {
        const destination = path.resolve(plan.cwd, sourceRoot ?? 'platforms/roku/src', dest);
        assertInsideRoot(plan.cwd, destination, dest);
        assertNoSymlinkedParent(plan.cwd, destination);
        copyFileIfChanged(src, destination);
      }
      continue;
    }
    if (action.type === 'app-config:stage-package') {
      if (!compiledAppConfig) throw new Error('Cannot stage AppConfig package before app-config:compile completes.');
      (options.stageAppConfigPackage ?? stageAppConfigPackage)({
        cwd: plan.cwd,
        packageDir: compiledAppConfig.packageDir,
        destination: stringOption(action.options?.destination, 'platforms/roku/src'),
        ...(action.options?.ledgerDir ? { ledgerDir: stringOption(action.options.ledgerDir, '') } : {}),
      });
      continue;
    }
    if (action.type === 'web:bundle') {
      await (options.bundleWebApp ?? bundleWebApp)({
        cwd: plan.cwd,
        env,
        assetsRoot: stringOption(action.options?.assetsRoot, ''),
        outDir: stringOption(action.options?.outDir, ''),
        cacheDir: stringOption(action.options?.cacheDir, ''),
        viteConfig: plan.resolved.viteConfig ?? undefined,
        runCommand: options.runCommand ?? runCommand,
        resolveViteExecutable: options.resolveViteExecutable ?? resolveAppLocalViteExecutable,
      });
      continue;
    }
  }

  if (artwork?.roku) {
    sourceRoot = stageRokuAppArtwork(artwork, path.resolve(plan.cwd, sourceRoot ?? 'platforms/roku/src'));
    if (plan.resolved.buildOnly || options.prepareOnly) artifactPath = sourceRoot;
  }
  if (options.prepareOnly || plan.resolved.buildOnly) {
    return {
      status: 'started',
      platform: plan.resolved.platform,
      target: canonicalizeRunTargetKind(publicTargetToRunTargetInput(plan.resolved.target)),
      appName: plan.resolved.appName,
      artifactPath,
    };
  }

  const run = options.runHosanna ?? runHosanna;
  return run({
    cwd: plan.cwd,
    platform: plan.resolved.platform,
    target: publicTargetToRunTargetInput(plan.resolved.target),
    device: plan.resolved.deviceSelector ?? undefined,
    appName: plan.resolved.appName,
    appConfig: plan.resolved.appConfig ?? undefined,
    vitePort: plan.resolved.vitePort,
    webAppPort: plan.resolved.webAppPort,
    deviceAppPort: plan.resolved.deviceAppPort,
    extensionPort: plan.resolved.extensionPort,
    managementPort: plan.resolved.managementPort,
    replace: plan.resolved.replace,
    nonInteractive: plan.resolved.nonInteractive,
    buildOnly: plan.resolved.buildOnly,
    noBuild: plan.resolved.platform === 'roku'
      ? true
      : plan.resolved.noBuild,
    noLogs: plan.resolved.noLogs,
    logs: plan.resolved.logs,
    appPackage: artifactPath,
    appId: plan.resolved.appId ?? undefined,
    viteConfig: plan.resolved.viteConfig ?? undefined,
    devCommand: plan.resolved.target === 'emulator'
      ? plan.resolved.buildCommand ?? undefined
      : undefined,
    sourceRoot,
    files: plan.resolved.files.length > 0 ? plan.resolved.files : undefined,
    deployTimeoutMs: plan.resolved.deployTimeoutMs ?? undefined,
    passthroughArgs: plan.resolved.passthroughArgs,
    env,
  });
}

/** Copy complete build inputs, then select artwork without editing the source manifest. */
export function stageRokuAppArtwork(artwork: PreparedAppArtwork, sourceRoot: string): string {
  if (!artwork.roku) throw new Error('Roku artwork preparation is required.');
  const artworkRoot = path.dirname(path.dirname(path.dirname(artwork.outputDir)));
  const destination = path.join(artworkRoot, 'roku-packages', artwork.app, artwork.inputHash);
  const source = path.resolve(sourceRoot);
  if (isInside(source, destination) || isInside(destination, source)) throw new Error('Roku artwork staging source and destination must be separate directories.');
  const manifestPath = path.join(source, 'manifest');
  if (!fs.existsSync(manifestPath)) throw new Error(`Roku artwork cannot find package manifest: ${manifestPath}`);
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  manifest = manifest.replace(/^mm_icon_focus_(sd|hd|fhd)=.*(?:\r?\n|$)/gm, '');
  if (Object.keys(artwork.roku.manifestValues).some(key => key.startsWith('splash_screen_'))) {
    manifest = manifest.replace(/^splash_screen_(sd|hd|fhd)=.*(?:\r?\n|$)/gm, '');
  }
  for (const [key, value] of Object.entries(artwork.roku.manifestValues)) {
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    manifest = pattern.test(manifest) ? manifest.replace(pattern, `${key}=${value}`) : `${manifest.trimEnd()}\n${key}=${value}\n`;
  }
  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(source, destination, { recursive: true, dereference: true });
  for (const file of artwork.roku.files) {
    const target = path.join(destination, file.path);
    assertInsideRoot(destination, target, file.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file.source, target);
  }
  fs.writeFileSync(path.join(destination, 'manifest'), manifest);
  return destination;
}

function stageAppConfigPackage(options: AppConfigPackageStageOptions): void {
  const cwd = path.resolve(options.cwd);
  const sourceRoot = path.resolve(options.packageDir);
  const destinationRoot = path.resolve(cwd, options.destination);
  assertInsideRoot(cwd, sourceRoot, options.packageDir);
  assertInsideRoot(cwd, destinationRoot, options.destination);
  if (!fs.existsSync(sourceRoot)) throw new Error(`Compiled AppConfig package not found: ${sourceRoot}`);

  const files = listFiles(sourceRoot).filter(file => path.basename(file) !== '.hosanna-app-config-compiler.json');
  const relativeFiles = files.map(file => path.relative(sourceRoot, file)).sort();
  const ledgerRoot = options.ledgerDir
    ? path.resolve(cwd, options.ledgerDir)
    : path.join(cwd, 'src-generated', 'app-config');
  assertInsideRoot(cwd, ledgerRoot, options.ledgerDir ?? ledgerRoot);
  const ledgerPath = path.join(ledgerRoot, `.stage-${stablePathKey(destinationRoot)}.json`);
  const previous = readStageLedger(ledgerPath);
  for (const relative of previous) {
    if (relativeFiles.includes(relative)) continue;
    const target = path.resolve(destinationRoot, relative);
    if (isInside(destinationRoot, target)) fs.rmSync(target, { force: true });
  }
  for (const file of files) {
    copyFileIfChanged(file, path.resolve(destinationRoot, path.relative(sourceRoot, file)));
  }
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  fs.writeFileSync(ledgerPath, `${JSON.stringify({ schemaVersion: 1, files: relativeFiles }, null, 2)}\n`);
}

function listFiles(root: string): string[] {
  const result: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(fullPath);
      else if (entry.isFile()) result.push(fullPath);
    }
  }
  return result.sort();
}

function readStageLedger(filePath: string): string[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { files?: unknown };
    return Array.isArray(parsed.files) ? parsed.files.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function stablePathKey(value: string): string {
  let hash = 7;
  for (let index = 0; index < value.length; index++) hash = (hash * 31 + value.charCodeAt(index)) % 2147483647;
  return hash.toString(36);
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function createExecutionEnv(plan: RunPlan, baseEnv: NodeJS.ProcessEnv | Record<string, string | undefined>): Record<string, string | undefined> {
  const hasExplicitAssetServerPort = nonEmptyString(baseEnv.HS_ASSET_SERVER_PORT) ||
    nonEmptyString(baseEnv.HOSANNA_ASSET_SERVER_PORT);
  return {
    ...baseEnv,
    HOSANNA_RUN_PLATFORM: plan.resolved.platform,
    HOSANNA_RUN_ENV: plan.resolved.env,
    HOSANNA_RUN_TARGET: plan.resolved.target,
    HST_APP_ARTWORK_MANIFEST: undefined,
    HST_APP_ARTWORK_RECEIPT: undefined,
    HST_APP_ARTWORK_PREPARED: undefined,
    ...(plan.resolved.appKey ? { HOSANNA_RUN_APP: plan.resolved.appKey } : {}),
    HS_ENV: plan.resolved.env,
    HOSANNA_BUILD_ENV: plan.resolved.env,
    HS_PLATFORM: plan.resolved.buildConfigPlatform,
    HOSANNA_BUILD_PLATFORM: plan.resolved.buildConfigPlatform,
    ...(!hasExplicitAssetServerPort ? { HS_ASSET_SERVER_PORT: String(plan.resolved.vitePort) } : {}),
    ...(plan.resolved.profile ? { HS_BUILD_PROFILE: plan.resolved.profile } : {}),
    ...(plan.resolved.appConfig ? { HS_APP_CONFIG: plan.resolved.appConfig } : {}),
    ...(plan.resolved.hsconfig ? {
      HS_HSCONFIG: plan.resolved.hsconfig,
      HOSANNA_HSCONFIG: plan.resolved.hsconfig,
    } : {}),
    ...(plan.resolved.deviceSelector ? { HS_TARGET: plan.resolved.deviceSelector } : {}),
    ...(plan.resolved.isolation?.webAssetsRoot ? {
      HOSANNA_BUILD_ASSETS_ROOT: path.resolve(plan.cwd, plan.resolved.isolation.webAssetsRoot),
    } : {}),
    ...(plan.resolved.isolation?.webCacheDir ? {
      HOSANNA_BUILD_CACHE_DIR: path.resolve(plan.cwd, plan.resolved.isolation.webCacheDir),
    } : {}),
  };
}

function nonEmptyString(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function cleanRuntimePaths(action: RunPlan['actions'][number]): string[] {
  const paths = action.options?.paths;
  return Array.isArray(paths) ? paths.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
}

function cleanRuntimeOutputs(options: { cwd: string; paths: string[] }): void {
  for (const relativePath of options.paths) {
    if (relativePath.includes('*')) {
      cleanSimpleGlob(options.cwd, relativePath);
      continue;
    }
    fs.rmSync(path.resolve(options.cwd, relativePath), { force: true, recursive: true });
  }
}

function cleanIsolatedOutputRoot(options: { cwd: string; path: string }): void {
  const cwd = path.resolve(options.cwd);
  const target = path.resolve(cwd, options.path);
  assertInsideRoot(cwd, target, options.path);
  if (target === cwd || !options.path.trim()) {
    throw new Error('Refusing to clean the project root as an isolated build output.');
  }
  assertNoSymlinkedParent(cwd, target);
  fs.rmSync(target, { force: true, recursive: true });
}

function stageWebAssets(options: StageWebAssetsOptions): void {
  const cwd = path.resolve(options.cwd);
  const source = path.resolve(cwd, options.source);
  const destination = path.resolve(cwd, options.destination);
  assertInsideRoot(cwd, source, options.source);
  assertInsideRoot(cwd, destination, options.destination);
  assertNoSymlinkedParent(cwd, destination);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
    throw new Error(`Web assets directory not found: ${options.source}`);
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true });
}

function stageRokuShell(options: StageRokuShellOptions): void {
  const cwd = path.resolve(options.cwd);
  const source = path.resolve(cwd, options.source);
  const destination = path.resolve(cwd, options.destination);
  assertInsideRoot(cwd, source, options.source);
  assertInsideRoot(cwd, destination, options.destination);
  assertNoSymlinkedParent(cwd, destination);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
    throw new Error(`Roku shell directory not found: ${options.source}`);
  }
  const generatedRoots = new Set(['assets', 'asset-bundles', 'components', 'source']);
  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(source, destination, {
    recursive: true,
    filter: entry => {
      if (fs.lstatSync(entry).isSymbolicLink()) {
        throw new Error(`Refusing symbolic link in Roku shell: ${path.relative(source, entry)}`);
      }
      const relative = path.relative(source, entry);
      const topLevel = relative.split(path.sep)[0];
      return !topLevel || !generatedRoots.has(topLevel);
    },
  });
}

function assertNoSymlinkedParent(root: string, candidate: string): void {
  let current = path.resolve(root);
  const relative = path.relative(current, path.resolve(candidate));
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Refusing isolated build output through symbolic link: ${path.relative(root, current)}`);
    }
  }
}

function stageBuildConfigRuntime(options: BuildConfigRuntimeStageOptions): void {
  const cwd = path.resolve(options.cwd);
  const source = path.resolve(cwd, options.source);
  const destination = path.resolve(cwd, options.destination);
  assertInsideRoot(cwd, source, options.source);
  assertInsideRoot(cwd, destination, options.destination);
  if (!fs.existsSync(source)) {
    throw new Error(`Resolved build config file not found: ${options.source}`);
  }
  copyFileIfChanged(source, destination);
}

function copyFileIfChanged(source: string, destination: string): boolean {
  const sourceContents = fs.readFileSync(source);
  if (fs.existsSync(destination) && fs.readFileSync(destination).equals(sourceContents)) {
    return false;
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
  return true;
}

function assertInsideRoot(root: string, candidate: string, label: string): void {
  const relative = path.relative(root, candidate);
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    return;
  }
  throw new Error(`Refusing to stage build config outside project root: ${label}`);
}

function stringOption(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function cleanSimpleGlob(cwd: string, relativePattern: string): void {
  const directory = path.resolve(cwd, path.dirname(relativePattern));
  if (!fs.existsSync(directory)) return;
  const pattern = path.basename(relativePattern);
  const regex = new RegExp(`^${pattern.split('*').map(escapeRegex).join('.*')}$`);
  for (const entry of fs.readdirSync(directory)) {
    if (regex.test(entry)) {
      fs.rmSync(path.join(directory, entry), { force: true, recursive: true });
    }
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function runCommand(command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv | Record<string, string | undefined> }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: 'inherit',
      shell: false,
    });
    child.on('error', reject);
    child.on('exit', code => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} ${args.join(' ')} failed with exit code ${code ?? 'unknown'}.`));
    });
  });
}
