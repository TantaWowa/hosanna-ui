#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { appendFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBalancedJourneyShards, JOURNEY_DURATION_ESTIMATES_SECONDS, listSemanticJourneyFiles } from '../test/rigs/runner/run-semantic-journeys.mjs';

const DEFAULT_SHARDS = 4;
// Leave room in the 12-minute PR job for install, compilation and evidence upload.
const FAST_BROWSER_TEST_SECONDS = 300;
export const DEFAULT_NO_OUTPUT_TIMEOUT_MS = 900_000;
const INTEGRATION_ROOT = 'test/rigs/integration/';

const suiteDefinitions = [
  ['private-rig-contracts', 'Private rig runner contracts'],
  ['rig-unit-tests', 'Rig unit tests'],
  ['web-production-build', 'Web production build'],
  ['roku-production-build', 'Roku production build'],
  ['roku-style-resolution', 'Roku recursive style performance'],
  ['browser-semantic-journeys', 'Browser semantic journeys'],
  ['collection-view-runtime-contracts', 'CollectionView runtime contracts'],
  ['fragment-constraint-performance', 'Fragment constraint performance contract'],
].map(([id, label]) => ({ id, label }));

const suiteDefinitionById = new Map(suiteDefinitions.map((suite) => [suite.id, suite]));
const allSuiteIds = suiteDefinitions.map(({ id }) => id);

const collectionRuntimePaths = [
  'src/hosanna-list/',
  'src/hosanna-ui/lib/BaseApp.ts',
  'src/hosanna-ui/lib/FragmentUtils.ts',
  'src/hosanna-ui/lib/ViewManager.ts',
  'src/hosanna-ui/views/lib/AppConfig.ts',
  'src/hosanna-ui/views/lib/BaseView.ts',
  'src/hosanna-ui/views/lib/ViewFragmentProvider.ts',
  'src/hosanna-bridge-lib/decorators.ts',
  'src/hosanna-bridge-targets/web/sg/VirtualSGNode.ts',
  'test/collection-view-contracts/',
  'vitest.collection-view-runtime.config.ts',
];

const fragmentPerformancePaths = [
  'src/hosanna-ui/lib/FragmentConstraint',
  'src/hosanna-ui/views/lib/AppConfig.ts',
  'src/hosanna-ui/views/lib/BaseView.ts',
  'src/hosanna-ui/views/lib/ViewFragmentProvider.ts',
  'src/hosanna-bridge-lib/decorators.ts',
  'src/hosanna-bridge-targets/web/sg/VirtualSGNode.ts',
];

// The benchmark executes the rig's production BrightScript. Include changes
// to the compiler installed in the disposable rig, even with no UI source diff.
const styleResolutionInputs = new Set([
  'src/hosanna-ui/views/lib/AppConfig.ts',
  'src/hosanna-ui/views/lib/AppConfig.test.ts',
  'src/hosanna-ui/views/lib/utils.ts',
  'src/hosanna-ui/views/lib/utils.test.ts',
  'src/hosanna-ui/lib/locale.ts',
  'src/hosanna-ui/lib/fragment-constraint-datamap-split.ts',
  'rigs/platforms/hsconfig-roku.prod.json',
  'test/rigs/package.json',
  'test/rigs/package-lock.json',
]);

const fullMatrixFiles = new Set([
  '.github/workflows/ci.yml',
  '.github/workflows/pr-checks.yml',
  '.github/workflows/framework-regressions.yml',
  '.github/workflows/browser-journeys.yml',
  '.github/workflows/nightly.yml',
  'scripts/framework-regression-plan.mjs',
]);

const webPerformanceInputFiles = new Set([
  '.github/workflows/ci.yml',
  '.github/workflows/pr-checks.yml',
  '.npmrc',
  '.nvmrc',
  '.node-version',
  '.vite.env',
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'hosanna.json',
  'hst.json',
  'tsconfig.json',
  'tsconfig.browser.json',
  'tsconfig.web.json',
  'scripts/framework-regression-plan.mjs',
  'scripts/postprocess-core-imports.mjs',
]);

function matchesPath(file, candidate) {
  return candidate.endsWith('/') ? file.startsWith(candidate) : file === candidate || file.startsWith(candidate);
}

function matchesAny(file, candidates) {
  return candidates.some((candidate) => matchesPath(file, candidate));
}

function isTestSource(file) {
  return /(?:\.test|\.spec)\.[cm]?[jt]sx?$/.test(file);
}

function sourceTargets(file) {
  if (!file.startsWith('src/') || isTestSource(file)) return [];
  if (/^src\/hosanna-(?:ui\/targets|bridge-targets)\/roku\//.test(file)) return ['roku'];
  if (/^src\/hosanna-(?:ui\/targets|bridge-targets)\/(browser|web)\//.test(file)) return ['web'];
  if (/^src\/hosanna-(?:ui\/targets|bridge-targets)\/common\//.test(file)) return ['web', 'roku'];
  if (/^src\/hosanna-(?:ui\/targets|bridge-targets)\//.test(file)) return [];
  if (/^src\/hosanna-game\/(roku|(?:audio|control|assets)\/roku)\//.test(file)) return ['roku'];
  if (/^src\/hosanna-game\/(web|(?:assets|audio|control|input)\/web)\//.test(file)) return ['web'];
  return ['web', 'roku'];
}

function runtimeTargets(file) {
  if (file.startsWith('platforms/roku/')) return ['roku'];
  if (file.startsWith('platforms/web/')) return ['web'];
  return [];
}

function toolchainTargets(file) {
  if (file === 'scripts/monorepo.mjs' || file === 'monorepo.json') return ['web', 'roku'];
  const prefix = 'packages/tools/';
  if (!file.startsWith(prefix) || isTestSource(file) ||
      /(?:^|\/)(?:__tests?__|__mocks__)\//.test(file) || /\.(?:md|mdx|snap)$/.test(file)) return [];
  const local = file.slice(prefix.length);
  // These modules are also imported by the public testing runtime, despite
  // living beside debugger-only commands and capture tooling.
  if (/^src\/support-tools\/mcp-server\/(?:client|types|mcp-runtime-config|roku-device-client|roku-log-client|cv-diagnostic-engine|cv-recording-manager)\.ts$/.test(local) ||
      local === 'src/touch/touch-sequence.ts' || local === 'src/capture/video-capture.ts') return ['web', 'roku'];
  if (['package.json', 'package-lock.json', 'tsconfig.build.json'].includes(local)) return ['web', 'roku'];
  if (/^src\/support-tools\/(?:run-roku|roku-|publish-roku|minimal-roku-app|complib|create-ci-pkg)/.test(local) ||
      local === 'src/run/installed-roku-launch.ts') return ['roku'];
  if (/^src\/vite(?:-[\w-]+)?\.ts$/.test(local) || local === 'src/run/web-build.ts') return ['web'];
  // Shared generation, configuration and launch modules affect both supported
  // hosts. Debugger UI, capture tools and release scripts stay in package CI.
  if (/^src\/(?:generation|run|lib|updater|device|testing|artwork)\//.test(local) ||
      /^src\/support-tools\/(?:build-config-|command-debugger\.ts|dev-runner\.ts)/.test(local) ||
      ['src/cli.ts', 'src/index.ts'].includes(local)) return ['web', 'roku'];
  return [];
}

function affectsWebPerformance(file) {
  if (webPerformanceInputFiles.has(file) ||
      file.startsWith('test/performance/') ||
      file.startsWith('test/framework-regression-planner/') ||
      file.startsWith('assets/fonts-web/') ||
      /^vite(?:\.[^.]+)*\.config\.[cm]?[jt]s$/.test(file)) return true;
  if (isTestSource(file) || /(?:^|\/)(?:__tests?__|__mocks__)\//.test(file) ||
      /\.(?:md|mdx|snap)$/.test(file)) return false;
  // The web emulator also consumes Roku bridge libraries.
  if (file.startsWith('src/hosanna-bridge-targets/roku/lib/')) return true;
  const toolchainPerformance = toolchainTargets(file).includes('web') &&
    !/^packages\/tools\/src\/(?:testing|device|updater|touch|capture|support-tools\/mcp-server)\//.test(file) &&
    !/^packages\/tools\/src\/(?:support-tools\/command-debugger|lib\/(?:debugger-probe|port-utils))\.ts$/.test(file);
  return sourceTargets(file).includes('web') || runtimeTargets(file).includes('web') || toolchainPerformance;
}

// HST owns configured rule matching. This plan only supplies the broad Web
// fallback when HST has not selected project actions.
export function createWebPerformancePlan(changedFiles, { projectActionsMatched = false } = {}) {
  if (typeof projectActionsMatched !== 'boolean') {
    throw new Error('projectActionsMatched must be a boolean');
  }
  const files = [...new Set(changedFiles)].sort();
  const relevantFiles = files.filter(affectsWebPerformance);
  const mode = projectActionsMatched ? 'project-actions' : relevantFiles.length > 0 ? 'minimum' : 'skip';
  return { changedFiles: files, relevantFiles, mode, matched: mode !== 'skip' };
}

export function createWebPerformanceGitHubOutputs(plan) {
  return {
    matched: String(plan.matched),
    mode: plan.mode,
    full_suite_matched: String(plan.mode === 'project-actions'),
  };
}

export function formatWebPerformancePlan(plan) {
  const lines = [`Web performance plan: ${plan.mode}`, '', 'Relevant files:'];
  if (plan.relevantFiles.length === 0) lines.push('  (none)');
  else lines.push(...plan.relevantFiles.map((file) => `  - ${file}`));
  if (plan.mode === 'project-actions') lines.push('', 'Run the project actions selected by HST.');
  else if (plan.mode === 'minimum') lines.push('', 'Run the minimum Web performance comparison.');
  else lines.push('', 'No Web performance comparison is needed.');
  return `${lines.join('\n')}\n`;
}

function rigTargets(file) {
  if (!file.startsWith('rigs/') || isTestSource(file)) return [];
  if (/^rigs\/platforms\/(browser|web)\//.test(file)) return ['web'];
  if (file.startsWith('rigs/platforms/roku/') || /^rigs\/platforms\/hsconfig-roku/.test(file)) return ['roku'];
  if (file.startsWith('rigs/platforms/')) return [];
  return ['web', 'roku'];
}

function runnerTargets(file) {
  if (!file.startsWith('test/rigs/')) return [];
  if (file === 'test/rigs/package.json' || file === 'test/rigs/package-lock.json' ||
      file === 'test/rigs/runner/verify-builds.mjs' ||
      file === 'test/rigs/runner/verify-runtime.mjs') {
    return ['web', 'roku'];
  }
  if (file.startsWith('test/rigs/runner/') ||
      file === 'test/rigs/vitest.integration.config.ts' ||
      file === 'test/rigs/tsconfig.integration.json' ||
      file.endsWith('/integration/hosanna-test.config.ts') ||
      file.endsWith('/integration/fixture.ts') ||
      file.endsWith('/integration/global-setup.ts') ||
      (file.startsWith(`${INTEGRATION_ROOT}support/`) && !file.endsWith('/browser.ts'))) {
    return ['web', 'roku'];
  }
  if (file === `${INTEGRATION_ROOT}support/browser.ts`) return ['web'];
  return [];
}

function focusedJourneyFile(file) {
  if (!file.startsWith(INTEGRATION_ROOT) || !file.endsWith('.test.ts')) return undefined;
  return file.slice(INTEGRATION_ROOT.length);
}

function needsAllJourneysForIntegration(file) {
  return file.startsWith(INTEGRATION_ROOT) && !focusedJourneyFile(file);
}

function addTargetSuites(selected, target) {
  const suites = {
    web: ['web-production-build'],
    roku: ['roku-production-build'],
  }[target];
  for (const suite of suites ?? []) selected.add(suite);
}

function orderedSuites(selected, browserJourneyDetails = {}) {
  return suiteDefinitions
    .filter(({ id }) => selected.has(id))
    .map((suite) => suite.id === 'browser-semantic-journeys'
      ? { ...suite, ...browserJourneyDetails }
      : { ...suite });
}

export function createFrameworkRegressionPlan(changedFiles, { full = false, fast = false, shards = DEFAULT_SHARDS } = {}) {
  const files = [...new Set(changedFiles)].sort();
  const selected = new Set(full ? allSuiteIds : []);
  let fullBrowserJourneys = full;
  const browserJourneyFiles = new Set();

  for (const file of files) {
    if (fullMatrixFiles.has(file) || file.startsWith('test/framework-regression-planner/')) {
      allSuiteIds.forEach((id) => selected.add(id));
      fullBrowserJourneys = true;
      continue;
    }
    if (file.startsWith('rigs/') && isTestSource(file)) {
      selected.add('rig-unit-tests');
      continue;
    }

    const targets = [
      ...sourceTargets(file),
      ...runtimeTargets(file),
      ...toolchainTargets(file),
      ...rigTargets(file),
      ...runnerTargets(file),
    ];
    targets.forEach((target) => addTargetSuites(selected, target));

    if (file === 'package.json' || file === 'package-lock.json' || file.startsWith('distribution/')) {
      ['web', 'roku']
        .forEach((target) => addTargetSuites(selected, target));
    }

    const privateRigChanged = file.startsWith('test/rigs/') ||
      /^rigs\/(package(?:-lock)?\.json|hosanna\.json|hst\.json|tsconfig)/.test(file);
    if (privateRigChanged) selected.add('private-rig-contracts');
    if (/^rigs\/(package(?:-lock)?\.json|src\/.*(?:\.test|\.spec)\.[cm]?[jt]sx?$)/.test(file)) {
      selected.add('rig-unit-tests');
    }

    const journeyFile = focusedJourneyFile(file);
    if (journeyFile) {
      selected.add('browser-semantic-journeys');
      browserJourneyFiles.add(journeyFile);

    }
    if (needsAllJourneysForIntegration(file) ||
        file === 'test/rigs/runner/materialize-runtime.mjs' ||
        file === 'test/rigs/runner/run-semantic-journeys.mjs') {
      selected.add('browser-semantic-journeys');
      fullBrowserJourneys = true;
    }
    if (targets.includes('web') &&
        (sourceTargets(file).length > 0 || toolchainTargets(file).length > 0 ||
          file.startsWith('rigs/') || file.startsWith('distribution/'))) {
      selected.add('browser-semantic-journeys');
      fullBrowserJourneys = true;
    }
    if (matchesAny(file, collectionRuntimePaths)) selected.add('collection-view-runtime-contracts');
    if (matchesAny(file, fragmentPerformancePaths)) selected.add('fragment-constraint-performance');
    if (styleResolutionInputs.has(file) || (file.startsWith('test/roku-style-resolution/') && !file.endsWith('.md'))) {
      selected.add('roku-production-build');
      selected.add('roku-style-resolution');
    }
  }

  const nightlyJourneys = [];
  if (fast) {
    for (const file of browserJourneyFiles) {
      if (JOURNEY_DURATION_ESTIMATES_SECONDS[file] > FAST_BROWSER_TEST_SECONDS) {
        nightlyJourneys.push(file);
        browserJourneyFiles.delete(file);
      }
    }
    if (fullBrowserJourneys || nightlyJourneys.length) browserJourneyFiles.add('smoke/launch.test.ts');
  }
  const browserFiles = fullBrowserJourneys && !fast ? undefined : [...browserJourneyFiles].sort();
  return {
    changedFiles: files,
    full,
    ...(fast ? { fast, nightlyJourneys } : {}),
    suites: orderedSuites(selected, {
      shards: browserFiles ? Math.min(shards, browserFiles.length) : shards,
      ...(browserFiles ? { files: browserFiles } : {}),
    }),
  };
}

export function createSuiteExecutionPlan(suiteIds, { full = false, shards = DEFAULT_SHARDS } = {}) {
  const selected = new Set();
  for (const id of suiteIds) {
    if (!suiteDefinitionById.has(id)) throw new Error(`Unknown framework regression suite: ${id}`);
    selected.add(id);
  }
  return {
    changedFiles: [],
    full,
    suites: orderedSuites(selected, { shards }),
  };
}

export function filterFrameworkRegressionPlan(plan, suiteIds) {
  const requested = new Set();
  for (const id of suiteIds) {
    if (!suiteDefinitionById.has(id)) throw new Error(`Unknown framework regression suite: ${id}`);
    requested.add(id);
  }
  return {
    ...plan,
    suites: plan.suites.filter(({ id }) => requested.has(id)),
  };
}

export function createExecutionCommands(plan) {
  const commands = [];
  const hasSuite = (id) => plan.suites.some((suite) => suite.id === id);
  if (hasSuite('private-rig-contracts')) commands.push(['npm', '--prefix', 'test/rigs', 'test']);
  if (hasSuite('rig-unit-tests')) commands.push(['npm', '--prefix', 'rigs', 'test']);
  const buildTargets = [
    ...(hasSuite('web-production-build') ? ['web'] : []),
    ...(hasSuite('roku-production-build') ? ['roku'] : []),
  ];
  if (buildTargets.length > 0) {
    commands.push([
      'npm', '--prefix', 'test/rigs', 'run', 'verify:runtime', '--',
      `--build=${buildTargets.join(',')}`,
    ]);
  }

  if (hasSuite('roku-style-resolution')) {
    commands.push(['node', 'test/roku-style-resolution/run.mjs']);
  }

  const journeys = plan.suites.find(({ id }) => id === 'browser-semantic-journeys');
  if (journeys) {
    commands.push([
      'npm', '--prefix', 'test/rigs', 'run', 'test:journeys:web', '--',
      `--shards=${journeys.shards}`,
      ...(journeys.files ?? []),
    ]);
  }
  if (hasSuite('collection-view-runtime-contracts')) {
    commands.push(['npm', 'run', 'test:collection-view-contracts:runtime']);
  }
  if (hasSuite('fragment-constraint-performance')) {
    commands.push(['npm', 'run', 'test:perf:ci-safe']);
  }
  return commands;
}

function quoteArgument(argument) {
  return /^[A-Za-z0-9_./=,:-]+$/.test(argument) ? argument : JSON.stringify(argument);
}

export function formatFrameworkRegressionPlan(plan, { dryRun = true } = {}) {
  const lines = [`Framework regression plan (${dryRun ? 'dry run' : 'run'})`, ''];
  lines.push('Changed files:');
  if (plan.changedFiles.length === 0) lines.push('  (none)');
  else lines.push(...plan.changedFiles.map((file) => `  - ${file}`));
  lines.push('', 'Selected suites:');
  if (plan.suites.length === 0) lines.push('  (none)');
  for (const suite of plan.suites) {
    const detail = suite.id === 'browser-semantic-journeys'
      ? ` (${suite.shards} ${suite.shards === 1 ? 'shard' : 'shards'}${suite.files ? `; ${suite.files.join(', ')}` : ''})`
      : '';
    lines.push(`  - ${suite.label}${detail}`);
  }
  if (plan.nightlyJourneys?.length) lines.push('', 'Long journeys covered nightly:', ...plan.nightlyJourneys);
  lines.push('', 'Commands:');
  const commands = createExecutionCommands(plan);
  if (commands.length === 0) lines.push('  (none)');
  else lines.push(...commands.map((command) => `  $ ${command.map(quoteArgument).join(' ')}`));
  return `${lines.join('\n')}\n`;
}

export function createGitHubOutputs(plan) {
  const selected = new Set(plan.suites.map(({ id }) => id));
  return {
    matched: String(selected.size > 0),
    contract_suite_ids: [...selected].filter(id => id !== 'browser-semantic-journeys').join(','),
    selected_suite_ids: plan.suites.map(({ id }) => id).join(','),
    ...Object.fromEntries(allSuiteIds.map((id) => [id.replaceAll('-', '_'), String(selected.has(id))])),
  };
}

export function changedFilesBetween(base, head, execute = execFileSync) {
  // Treat a rename as a deletion and addition so moving a relevant file out of
  // its old directory cannot hide the affected runtime. NUL preserves filenames.
  const output = execute('git', ['diff', '--no-renames', '--name-only', '-z', '--diff-filter=ACMRDT', `${base}...${head}`, '--'], {
    encoding: 'utf8',
  });
  return output.split('\0').filter(Boolean);
}

export function parseArguments(argv, runnerEnvironment = process.env.RUNNER_ENVIRONMENT) {
  const options = {
    base: 'origin/main',
    head: 'HEAD',
    files: [],
    suites: [],
    onlySuites: [],
    shards: runnerEnvironment === 'github-hosted' ? 1 : DEFAULT_SHARDS,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--run') options.run = true;
    else if (argument === '--fast') options.fast = true;
    else if (argument === '--browser-matrix') options.browserMatrix = true;
    else if (argument.startsWith('--matrix-shard=')) options.matrixShard = Number(argument.slice('--matrix-shard='.length));
    else if (argument === '--full') options.full = true;
    else if (argument === '--web-performance') options.webPerformance = true;
    else if (argument.startsWith('--project-actions-matched=')) {
      const value = argument.slice('--project-actions-matched='.length);
      if (value !== 'true' && value !== 'false') throw new Error('--project-actions-matched must be true or false');
      options.projectActionsMatched = value === 'true';
    } else if (argument === '--github-output') options.githubOutput = true;
    else if (argument === '--json') options.json = true;
    else if (argument.startsWith('--base=')) options.base = argument.slice('--base='.length);
    else if (argument === '--base') options.base = argv[++index];
    else if (argument.startsWith('--head=')) options.head = argument.slice('--head='.length);
    else if (argument === '--head') options.head = argv[++index];
    else if (argument.startsWith('--file=')) options.files.push(argument.slice('--file='.length));
    else if (argument === '--file') options.files.push(argv[++index]);
    else if (argument.startsWith('--suite=')) options.suites.push(argument.slice('--suite='.length));
    else if (argument === '--suite') options.suites.push(argv[++index]);
    else if (argument.startsWith('--only-suite=')) options.onlySuites.push(argument.slice('--only-suite='.length));
    else if (argument === '--only-suite') options.onlySuites.push(argv[++index]);
    else if (argument.startsWith('--shards=')) options.shards = Number(argument.slice('--shards='.length));
    else if (argument === '--shards') options.shards = Number(argv[++index]);
    else throw new Error(`Unknown argument: ${argument}`);
  }
  if (!Number.isInteger(options.shards) || options.shards < 1) {
    throw new Error(`Expected --shards to be a positive integer; received "${options.shards}"`);
  }
  if (options.webPerformance && (options.run || options.full || options.suites.length > 0 || options.onlySuites.length > 0)) {
    throw new Error('--web-performance is selection only; do not combine it with --run, --full, --suite, or --only-suite');
  }
  if (options.projectActionsMatched !== undefined && !options.webPerformance) {
    throw new Error('--project-actions-matched requires --web-performance');
  }
  if (options.full && options.fast) throw new Error('--full and --fast select different lanes');
  if (options.matrixShard !== undefined && (!Number.isSafeInteger(options.matrixShard) || options.matrixShard < 1 ||
      options.onlySuites.length !== 1 || options.onlySuites[0] !== 'browser-semantic-journeys')) {
    throw new Error('--matrix-shard requires a positive index and --only-suite=browser-semantic-journeys');
  }
  const requiresChangedFiles = !options.full && options.files.length === 0 && options.suites.length === 0;
  if (requiresChangedFiles && (!options.base || !options.head)) {
    throw new Error('--base and --head must be non-empty when change selection is used.');
  }
  return options;
}

export function terminateProcessTree(
  child,
  signal,
  { platform = process.platform, kill = process.kill } = {},
) {
  if (!child.pid) return;
  try {
    if (platform === 'win32') child.kill(signal);
    else kill(-child.pid, signal);
  } catch (error) {
    if (error?.code !== 'ESRCH' && error?.code !== 'EPERM') throw error;
  }
}

function runCommand(command, { environment, logStream, noOutputTimeoutMs }) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command[0], command.slice(1), {
      stdio: ['inherit', 'pipe', 'pipe'],
      env: environment,
      detached: process.platform !== 'win32',
    });
    let timedOut = false;
    let timeout;
    let killTimeout;
    const resetTimeout = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        timedOut = true;
        const message = `\nNo output for ${noOutputTimeoutMs}ms; terminating ${command[0]}.\n`;
        process.stderr.write(message);
        logStream.write(message);
        terminateProcessTree(child, 'SIGTERM');
        killTimeout = setTimeout(() => terminateProcessTree(child, 'SIGKILL'), 5_000);
      }, noOutputTimeoutMs);
    };
    const forward = (stream, destination) => {
      stream.on('data', (chunk) => {
        resetTimeout();
        destination.write(chunk);
        logStream.write(chunk);
      });
    };
    forward(child.stdout, process.stdout);
    forward(child.stderr, process.stderr);
    resetTimeout();
    child.once('error', (error) => {
      clearTimeout(timeout);
      clearTimeout(killTimeout);
      resolve({
        command,
        status: 'failed',
        exitCode: undefined,
        signal: undefined,
        timedOut,
        durationMs: Date.now() - startedAt,
        error: error.message,
      });
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timeout);
      clearTimeout(killTimeout);
      resolve({
        command,
        status: code === 0 && !timedOut ? 'passed' : 'failed',
        exitCode: code,
        signal,
        timedOut,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

async function runSuiteWithEvidence(plan, suite, environment = process.env) {
  const evidenceRoot = path.resolve(
    environment.HS_REGRESSION_EVIDENCE_ROOT ?? 'test-results/framework-regressions',
  );
  const suiteRoot = path.join(evidenceRoot, suite.id);
  await rm(suiteRoot, { recursive: true, force: true });
  await mkdir(suiteRoot, { recursive: true });
  const logStream = createWriteStream(path.join(suiteRoot, 'run.log'), { flags: 'a' });
  const startedAt = Date.now();
  const commands = [];
  const noOutputTimeoutMs = Number(
    environment.HS_REGRESSION_NO_OUTPUT_TIMEOUT_MS ?? DEFAULT_NO_OUTPUT_TIMEOUT_MS,
  );
  if (!Number.isInteger(noOutputTimeoutMs) || noOutputTimeoutMs < 1) {
    throw new Error(`HS_REGRESSION_NO_OUTPUT_TIMEOUT_MS must be a positive integer; received ${noOutputTimeoutMs}`);
  }
  const suiteEnvironment = {
    ...environment,
    HS_REGRESSION_EVIDENCE_ROOT: evidenceRoot,
    HS_RIG_ARTIFACT_DIR: path.join(suiteRoot, 'hosanna'),
  };
  const suitePlan = { ...plan, suites: [suite] };
  logStream.write(`${formatFrameworkRegressionPlan(suitePlan, { dryRun: false })}\n`);

  for (const command of createExecutionCommands(suitePlan)) {
    const formatted = command.map(quoteArgument).join(' ');
    process.stdout.write(`\nEvidence command: ${formatted}\n`);
    logStream.write(`\n$ ${formatted}\n`);
    const result = await runCommand(command, {
      environment: suiteEnvironment,
      logStream,
      noOutputTimeoutMs,
    });
    commands.push(result);
    if (result.status !== 'passed') break;
  }

  const status = commands.length > 0 && commands.every((command) => command.status === 'passed')
    ? 'passed'
    : 'failed';
  const result = {
    version: 1,
    suite: suite.id,
    label: suite.label,
    status,
    startedAt,
    finishedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    commands,
  };
  await writeFile(path.join(suiteRoot, 'result.json'), `${JSON.stringify(result, undefined, 2)}\n`);
  await new Promise((resolve, reject) => logStream.end((error) => error ? reject(error) : resolve()));
  process.stdout.write(`Regression evidence: ${suiteRoot}\n`);
  if (status !== 'passed') {
    const failure = commands.find((command) => command.status !== 'passed');
    throw new Error(`${failure?.command?.[0] ?? suite.id} exited with ${failure?.signal ?? failure?.exitCode ?? failure?.error ?? 'failure'}`);
  }
}

export function browserMatrix(plan, availableFiles) {
  const journey = plan.suites.find(({ id }) => id === 'browser-semantic-journeys');
  if (!journey) return [];
  const files = journey.files ? journey.files.filter(file => availableFiles.includes(file)) : availableFiles;
  // A PR that removes or renames the final selected test still proves startup.
  if (!files.length && availableFiles.includes('smoke/launch.test.ts')) files.push('smoke/launch.test.ts');
  if (!files.length) throw new Error('No runnable browser journeys');
  let groups = createBalancedJourneyShards(files, DEFAULT_SHARDS);
  while (plan.fast && groups.length < files.length && groups.some(group => group.estimatedSeconds > FAST_BROWSER_TEST_SECONDS)) {
    groups = createBalancedJourneyShards(files, groups.length + 1);
  }
  return groups.map(shard => shard.files);
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  let plan;
  if (options.webPerformance) {
    const files = options.files.length > 0 ? options.files : changedFilesBetween(options.base, options.head);
    plan = createWebPerformancePlan(files, { projectActionsMatched: options.projectActionsMatched });
  } else if (options.suites.length > 0) {
    plan = createSuiteExecutionPlan(options.suites, { full: options.full, shards: options.shards });
  } else {
    const files = options.full
      ? []
      : options.files.length > 0 ? options.files : changedFilesBetween(options.base, options.head);
    plan = createFrameworkRegressionPlan(files, { full: options.full, fast: options.fast, shards: options.shards });
  }
  if (options.onlySuites.length > 0) {
    plan = filterFrameworkRegressionPlan(plan, options.onlySuites);
  }
  let matrix;
  if (options.browserMatrix || options.matrixShard !== undefined) {
    matrix = browserMatrix(plan, await listSemanticJourneyFiles());
    if (options.browserMatrix && plan.nightlyJourneys?.length && process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY,
        'Long journeys covered nightly:\n\n' + plan.nightlyJourneys.map(file => `- \`${file}\``).join('\n') + '\n');
    }
    if (options.matrixShard !== undefined) {
      const files = matrix[options.matrixShard - 1];
      if (!files) throw new Error('Browser matrix shard is outside the selected plan');
      plan = { ...plan, suites: [{ ...plan.suites[0], files, shards: 1 }] };
    }
  }
  process.stdout.write(options.json
    ? `${JSON.stringify(plan, undefined, 2)}\n`
    : options.webPerformance ? formatWebPerformancePlan(plan) : formatFrameworkRegressionPlan(plan, { dryRun: !options.run }));

  if (options.githubOutput) {
    if (!process.env.GITHUB_OUTPUT) throw new Error('GITHUB_OUTPUT is required with --github-output');
    const outputs = options.webPerformance ? createWebPerformanceGitHubOutputs(plan) : createGitHubOutputs(plan);
    if (matrix) outputs.browser_shards = JSON.stringify(matrix.map((_, index) => index + 1));
    await appendFile(process.env.GITHUB_OUTPUT, [
      ...Object.entries(outputs).map(([name, value]) => `${name}=${value}`),
      '',
    ].join('\n'));
  }

  if (options.run) {
    for (const suite of plan.suites) await runSuiteWithEvidence(plan, suite);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
