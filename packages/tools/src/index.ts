import { prepareAppArtwork } from './artwork/app-artwork.js';
export * from './artwork/app-artwork.js';
import path from 'path';
import * as chokidar from 'chokidar';
import {
  ChangeType,
  cleanGeneratedFiles,
  cleanGeneratedFolder,
  debounceHandler,
  generateAll,
  generateStructsForFiles,
  handleFileChange,
} from './generation/generation-utils.js';
import { GenerationMode } from './generation/struct-generator.js';
import { findAllTSFiles } from './lib/hosanna-tools-utils.js';
import {
  explainBuildConfig,
  resolveBuildConfig,
  resolveBuildConfigCommandArgs,
  writeResolvedBuildConfig,
  type BuildConfigCommandArgs,
  type BuildConfigOverlayInput,
  type BuildConfigOverlayProvenance,
  type BuildConfigResolveOptions,
  type BuildConfigResolveResult,
  type BuildConfigWriteOptions,
} from './support-tools/build-config-resolver.js';
import {
  restoreBuildConfigSecrets,
  type RestoreBuildConfigSecretsOptions,
  type RestoreBuildConfigSecretsResult,
} from './support-tools/build-config-secrets.js';
import {
  resolveAppConfig,
  resolveAppConfigInput,
  type ResolveAppConfigOptions,
  type ResolvedAppConfig,
} from './lib/app-config-resolver.js';
import {
  cleanAppConfigCompiler,
  compileAppConfig,
  type CleanAppConfigCompilerResult,
  type CompileAppConfigOptions,
  type CompileAppConfigResult,
} from './lib/app-config-compiler.js';
import {
  compileShapes,
  type CompileShapesOptions,
  type CompileShapesResult,
} from './generation/shapes/shape-compiler.js';
import { publishRoku, type PublishRokuOptions } from './support-tools/publish-roku.js';
import { runRoku, type RunRokuOptions } from './support-tools/run-roku.js';
import { createCiPkg, type CreateCiPkgOptions } from './support-tools/create-ci-pkg.js';
import {
  secretsCheck,
  secretsExec,
  secretsInit,
  secretsList,
  type SecretsCheckOptions,
  type SecretsCheckResult,
  type SecretsExecOptions,
  type SecretsInitOptions,
  type SecretsListOptions,
} from './support-tools/secrets.js';
import {
  allEnvChecksPass,
  collectEnvInfo,
  evaluateEnv,
  fixAllEnvironmentIssues,
  type ComprehensiveFixResult,
  type EnvCheck,
  type EnvInfo,
} from './lib/env-info.js';
import {
  auditProjectDependencies,
  ensureProjectDependencies,
  reconcileProjectDependencies,
  type ProjectDependencyAudit,
  type ProjectDependencyReconcileResult,
  type ProjectDependencyRunner,
  type ReconcileProjectDependenciesOptions,
} from './lib/project-dependencies.js';
import {
  getCompilerStatus,
  installCompiler,
  listCompilerVersions,
  listCompilerVersionsWithCatalog,
  type CompilerListEntry,
  type CompilerStatus,
  type InstallResult,
} from './updater/compiler-installer.js';
import {
  createTemplateApp,
  type CreateTemplateAppOptions,
  installSdk,
  prepareGitIgnore as prepareProjectGitIgnore,
  migrateSdk,
  type InstallSdkOptions,
  type MigrateSdkOptions,
  type InstalledFramework,
} from './updater/sdk-manager.js';
import { startCommandDebugger, type StartDebuggerOptions } from './support-tools/command-debugger.js';
import {
  startMcpServer,
  stopMcpByLock,
  type McpStartResult,
  type McpServerOptions,
  type StopMcpByLockOptions,
  type StopMcpByLockResult,
} from './support-tools/mcp-server/index.js';
import { runDevProcesses } from './support-tools/dev-runner.js';
import { runHosanna, type RunHosannaOptions } from './run/run-controller.js';
import { createRunPlan, type CreateRunPlanInput, type RunPlan } from './run/planner.js';
import { executeRunPlan, type ExecuteRunPlanOptions } from './run/executor.js';
import {
  collectRunTargets,
  formatRunTargetsJson,
  type CollectRunTargetsOptions,
} from './run/targets.js';
import type { RunResult, RunTarget } from './run/types.js';
import type { RaspInputCapture } from './support-tools/mcp-server/rasp-input-capture.js';
import {
  exportRaspFromCapture,
  validateRaspYaml,
  type ExportRaspOptions,
  type ExportRaspResult,
  type RaspValidationResult,
} from './support-tools/mcp-server/rasp-exporter.js';
import { generate9Patch, type Generate9PatchOptions } from './support-tools/9patch-generator.js';
import {
  DEFAULT_HOSANNA_CONFIG_CATALOG,
  formatHosannaConfig,
  loadHosannaConfigCatalog,
  runHosannaConfig,
  type HosannaConfigAction,
  type HosannaConfigCatalog,
  type HosannaConfigUpdates,
  type RunHosannaConfigResult,
} from './lib/hosanna-config.js';
import {
  startVideoCapture,
  type StartVideoCaptureOptions,
  type VideoCaptureSession,
} from './capture/video-capture.js';
export {
  changedProjectFiles,
  loadProjectActionConfig,
  matchesProjectPath,
  runSelectedNpmActions,
  selectProjectActions,
  writeProjectActionGitHubOutputs,
  type MatchedProjectActionRule,
  type NpmProjectAction,
  type ProjectAction,
  type ProjectActionRule,
  type ProjectActionSelection,
} from './support-tools/project-actions.js';

export { ChangeType, GenerationMode };
export {
  getBuildConfigEnv,
  getViteBuildConfigEnv,
  getImportedBuildConfigUrl,
  hosannaBuildConfigHotReloadPlugin,
  hosannaBuildConfigPlugin,
  hosannaInjectPlugin,
  resolveLazyInjectFromHsconfig,
  transformEagerInjectSource,
  type HosannaBuildConfigPluginOptions,
  type HosannaInjectPluginOptions,
  type TransformEagerInjectOptions,
} from './vite.js';

export type GenerateModeName = 'runtime' | 'types' | 'both';

export type GenerateAllOptions = {
  rootFolder?: string;
  generatedFolder?: string;
  mode?: GenerateModeName | GenerationMode;
  fileFilter?: string;
  watch?: boolean;
};

export type GenerateAllResult = {
  rootFolder: string;
  generatedFolder: string;
  mode: GenerationMode;
  watching: boolean;
  watcher?: chokidar.FSWatcher;
};

export type GenerateStructsOptions = {
  files?: string[];
  rootFolder?: string;
  generatedFolder?: string;
  mode?: GenerateModeName | GenerationMode;
};

export type GenerateStructsResult = {
  rootFolder: string;
  generatedFolder: string;
  mode: GenerationMode;
  count: number;
};

export type EnvCheckOptions = {
  cwd?: string;
  fix?: boolean;
  dependencyRunner?: ProjectDependencyRunner;
};

export type EnvCheckResult = {
  info: EnvInfo;
  checks: EnvCheck[];
  ok: boolean;
  fixResult?: ComprehensiveFixResult;
};

export type InstallCompilerOptions = {
  version: string;
  force?: boolean;
  sudo?: boolean;
};

export type { CreateTemplateAppOptions, InstallSdkOptions, MigrateSdkOptions, InstalledFramework };

export type RunDevOptions = Parameters<typeof runDevProcesses>[0];
export type RunOptions = RunHosannaOptions;
export type RunPlanOptions = CreateRunPlanInput;
export type RunPlanExecuteOptions = ExecuteRunPlanOptions;
export type TargetListOptions = CollectRunTargetsOptions;

export type RaspExportCommandOptions = {
  capture: RaspInputCapture;
  options?: ExportRaspOptions;
};

export type HosannaConfigOptions = {
  cwd?: string;
  action?: HosannaConfigAction;
  updates?: HosannaConfigUpdates;
  catalogUrl?: string;
};

function parseGenerationMode(mode: GenerateModeName | GenerationMode | undefined): GenerationMode {
  if (mode === undefined) {
    return GenerationMode.Runtime;
  }
  if (typeof mode !== 'string') {
    return mode;
  }
  switch (mode) {
    case 'runtime': return GenerationMode.Runtime;
    case 'types': return GenerationMode.Types;
    case 'both': return GenerationMode.Both;
    default: throw new Error(`Invalid generation mode: ${mode}`);
  }
}

function resolveProjectPath(input: string | undefined, fallback: string): string {
  return path.resolve(process.cwd(), input ?? fallback);
}

function withoutConsoleOutput<T>(callback: () => T): T {
  const originalLog = console.log;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const originalError = console.error;
  try {
    console.log = () => undefined;
    console.info = () => undefined;
    console.warn = () => undefined;
    console.error = () => undefined;
    return callback();
  } finally {
    console.log = originalLog;
    console.info = originalInfo;
    console.warn = originalWarn;
    console.error = originalError;
  }
}

export const generate = {
  async all(options: GenerateAllOptions = {}): Promise<GenerateAllResult> {
    const rootFolder = resolveProjectPath(options.rootFolder, 'src');
    const generatedFolder = resolveProjectPath(options.generatedFolder, 'src-generated');
    const mode = parseGenerationMode(options.mode);
    generateAll(rootFolder, generatedFolder, {
      mode,
      fileFilter: options.fileFilter,
    });

    if (!options.watch) {
      return { rootFolder, generatedFolder, mode, watching: false };
    }

    const watcher = chokidar.watch(rootFolder, {
      persistent: true,
      ignoreInitial: true,
      ignored: [
        /(^|[/\\])\../,
        /(^|[/\\])node_modules[/\\]/,
        /(^|[/\\])dist[/\\]/,
        /(^|[/\\])coverage[/\\]/,
        /(^|[/\\])\.git[/\\]/,
        /(^|[/\\])\.DS_Store$/,
        /\.d\.ts$/,
      ],
    });
    const watchOptions = { mode, generatedFolder, fileFilter: options.fileFilter };
    watcher.on('add', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Add, rootFolder, watchOptions));
    watcher.on('change', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Change, rootFolder, watchOptions));
    watcher.on('unlink', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Unlink, rootFolder, watchOptions));

    return { rootFolder, generatedFolder, mode, watching: true, watcher };
  },

  async structs(options: GenerateStructsOptions = {}): Promise<GenerateStructsResult> {
    const rootFolder = resolveProjectPath(options.rootFolder, 'src');
    const generatedFolder = resolveProjectPath(options.generatedFolder, 'src-generated');
    const mode = parseGenerationMode(options.mode);
    const files = options.files && options.files.length > 0
      ? options.files
      : findAllTSFiles(rootFolder);
    const count = generateStructsForFiles(files, rootFolder, generatedFolder, { mode });
    return { rootFolder, generatedFolder, mode, count };
  },

  clean(options: { generatedFolder?: string; rootFolder?: string } = {}): Promise<void> {
    return cleanGeneratedFolder(
      resolveProjectPath(options.generatedFolder, 'src-generated'),
      resolveProjectPath(options.rootFolder, 'src'),
    );
  },

  cleanFiles(options: { rootFolder?: string } = {}): Promise<void> {
    return cleanGeneratedFiles(resolveProjectPath(options.rootFolder, 'src'));
  },

  ninePatch(options: Generate9PatchOptions): Promise<void> {
    return generate9Patch(options);
  },
};

export const buildConfig = {
  resolve(options: BuildConfigResolveOptions | BuildConfigWriteOptions): BuildConfigResolveResult {
    return 'out' in options && options.out
      ? writeResolvedBuildConfig(options as BuildConfigWriteOptions)
      : resolveBuildConfig(options as BuildConfigResolveOptions);
  },
  restoreSecrets(options: RestoreBuildConfigSecretsOptions = {}): RestoreBuildConfigSecretsResult {
    return restoreBuildConfigSecrets(options);
  },
  resolveArgs(args: BuildConfigCommandArgs, env?: NodeJS.ProcessEnv): Omit<BuildConfigResolveOptions, 'cwd'> {
    return resolveBuildConfigCommandArgs(args, env);
  },
  explain(result: BuildConfigResolveResult): string {
    return explainBuildConfig(result);
  },
};

export const appConfig = {
  resolve(options: ResolveAppConfigOptions = {}): ResolvedAppConfig {
    return resolveAppConfig(options);
  },
  resolveInput(cwd: string, input?: string): string {
    return resolveAppConfigInput(cwd, input);
  },
  compile(options: CompileAppConfigOptions = {}): Promise<CompileAppConfigResult> {
    return compileAppConfig(options);
  },
  clean(options: CompileAppConfigOptions = {}): CleanAppConfigCompilerResult {
    return cleanAppConfigCompiler(options);
  },
};

export const generation = {
  shapes: {
    compile(options: CompileShapesOptions): Promise<CompileShapesResult> {
      return compileShapes(options);
    },
  },
};

export const config = {
  catalog: DEFAULT_HOSANNA_CONFIG_CATALOG as HosannaConfigCatalog,
  async loadCatalog(options: { cwd?: string; catalogUrl?: string } = {}) {
    return loadHosannaConfigCatalog(options);
  },
  async run(options: HosannaConfigOptions = {}): Promise<RunHosannaConfigResult> {
    return runHosannaConfig({
      ...options,
      writeStdout: () => undefined,
    });
  },
  format(configValue: Record<string, unknown>): string {
    return formatHosannaConfig(configValue);
  },
};

export const roku = {
  run(options: RunRokuOptions): Promise<void> {
    return runRoku(options);
  },
  package(options: PublishRokuOptions): Promise<{ outPath: string }> {
    return publishRoku(options);
  },
};

export const ci = {
  extractPkgKey(options: CreateCiPkgOptions): Promise<{ pkgPath: string; base64: string }> {
    return createCiPkg(options);
  },

};

export const secrets = {
  async list(options: SecretsListOptions): Promise<string[]> {
    return withoutConsoleOutput(() => secretsList(options));
  },
  async check(options: SecretsCheckOptions): Promise<SecretsCheckResult> {
    return withoutConsoleOutput(() => secretsCheck(options));
  },
  exec(options: SecretsExecOptions): number {
    return secretsExec(options);
  },
  async init(options: SecretsInitOptions): Promise<string[]> {
    return secretsInit(options);
  },
};

export const env = {
  async check(options: EnvCheckOptions = {}): Promise<EnvCheckResult> {
    const cwd = options.cwd ?? process.cwd();
    const info = collectEnvInfo(cwd);
    const checks = evaluateEnv(info);
    const ok = allEnvChecksPass(info);
    if (!options.fix || ok) {
      return { info, checks, ok };
    }
    const fixResult = await fixAllEnvironmentIssues(cwd, {
      dependencyRunner: options.dependencyRunner,
    });
    const fixedInfo = collectEnvInfo(cwd);
    const fixedChecks = evaluateEnv(fixedInfo);
    return {
      info: fixedInfo,
      checks: fixedChecks,
      ok: allEnvChecksPass(fixedInfo),
      fixResult,
    };
  },
  prepareGitIgnore(): void {
    prepareProjectGitIgnore();
  },
  dependencies: {
    audit(options: { projectRoot?: string; frameworkRoot?: string } = {}): ProjectDependencyAudit {
      return auditProjectDependencies(options.projectRoot, options.frameworkRoot);
    },
    reconcile(options: ReconcileProjectDependenciesOptions = {}): ProjectDependencyReconcileResult {
      return reconcileProjectDependencies(options);
    },
  },
};

export const compiler = {
  install(options: InstallCompilerOptions): Promise<InstallResult> {
    return installCompiler(options.version, {
      force: options.force,
      sudo: options.sudo,
    });
  },
  status(options: { cwd?: string } = {}): CompilerStatus {
    return getCompilerStatus(options.cwd ?? process.cwd());
  },
  list(options: { cwd?: string } = {}): CompilerListEntry[] {
    return listCompilerVersions(options.cwd ?? process.cwd());
  },
  listWithCatalog(options: { cwd?: string } = {}): Promise<CompilerListEntry[]> {
    return listCompilerVersionsWithCatalog(options.cwd ?? process.cwd());
  },
};

export const install = {
  compiler(options: InstallCompilerOptions): Promise<InstallResult> {
    return compiler.install(options);
  },
  sdk(options: InstallSdkOptions = {}): Promise<InstalledFramework> {
    return installSdk(options);
  },
  migrate(options: MigrateSdkOptions = {}): Promise<InstalledFramework> {
    return migrateSdk(options);
  },
  template(options: CreateTemplateAppOptions = {}): Promise<void> {
    return createTemplateApp(options);
  },
};

export const debuggerApi = {
  start(options: StartDebuggerOptions = {}): ReturnType<typeof startCommandDebugger> {
    return startCommandDebugger(options);
  },
};

export { debuggerApi as debugger };

export const mcp = {
  start(options: McpServerOptions = {}): Promise<McpStartResult> {
    return startMcpServer({ ...options, exitOnCompletion: false });
  },
  stop(options: StopMcpByLockOptions): Promise<StopMcpByLockResult> {
    return stopMcpByLock(options);
  },
};

export const dev = {
  run(options?: RunDevOptions): Promise<void> {
    return runDevProcesses({ ...options, exitOnCompletion: false });
  },
};

export const run = {
  plan(options: RunPlanOptions): RunPlan {
    return createRunPlan(options);
  },
  executePlan(plan: RunPlan, options?: RunPlanExecuteOptions): Promise<RunResult> {
    return executeRunPlan(plan, options);
  },
  start(options: RunOptions): Promise<RunResult> {
    return runHosanna({
      ...options,
      startDev: devOptions => runDevProcesses({ ...devOptions, exitOnCompletion: false }),
    });
  },
};

export const appArtwork = { prepare: prepareAppArtwork };


export const capture = {
  start(options: StartVideoCaptureOptions): Promise<VideoCaptureSession> {
    return startVideoCapture(options);
  },
};

export const target = {
  async list(options: TargetListOptions): Promise<RunTarget[]> {
    return collectRunTargets(options);
  },
  formatJson(targets: RunTarget[]) {
    return formatRunTargetsJson(targets);
  },
};

export const rasp = {
  export(options: RaspExportCommandOptions): ExportRaspResult {
    return exportRaspFromCapture(options.capture, options.options);
  },
  validate(yaml: string): RaspValidationResult {
    return validateRaspYaml(yaml);
  },
};

export {
  resolveBuildConfig,
  writeResolvedBuildConfig,
  resolveAppConfig,
  publishRoku,
  runRoku,
  installCompiler,
  createRunPlan,
  executeRunPlan,
  startVideoCapture,
  auditProjectDependencies,
  reconcileProjectDependencies,
  ensureProjectDependencies,
};

export type {
  BuildConfigOverlayInput,
  BuildConfigOverlayProvenance,
  ProjectDependencyAudit,
  ProjectDependencyReconcileResult,
  ProjectDependencyRunner,
  ReconcileProjectDependenciesOptions,
};
