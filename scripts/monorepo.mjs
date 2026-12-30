#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = JSON.parse(fs.readFileSync(path.join(root, 'monorepo.json'), 'utf8'));
export const packageConfigs = config.packages;

export function getPackage(id) {
  const entry = packageConfigs.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(`Unknown package: ${id}`);
  return entry;
}

export function run(command, args, { cwd = root, env = {}, capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd, env: { ...process.env, HUSKY: '0', ...env },
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status ?? result.signal})${capture ? `\n${result.stderr}` : ''}`);
  return result.stdout?.trim() ?? '';
}

export function installPackage(entry) {
  run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: path.join(root, entry.path) });
}

const candidateDependencies = {
  'supported-apis': [],
  'eslint-plugin': ['supported-apis'],
  tools: ['eslint-plugin'],
  solid: [],
  vscode: [],
  browser: [],
};

export function preparePackage(entry, prepared = new Set()) {
  if (prepared.has(entry.id)) return;
  for (const id of candidateDependencies[entry.id]) {
    const dependency = getPackage(id);
    preparePackage(dependency, prepared);
    buildPackage(dependency);
  }
  installPackage(entry);
  for (const id of candidateDependencies[entry.id]) {
    linkInstalledPackage(path.join(root, entry.path), getPackage(id));
  }
  prepared.add(entry.id);
}

export function buildPackage(entry) {
  run('npm', ['run', entry.id === 'vscode' ? 'compile' : 'build'], { cwd: path.join(root, entry.path) });
}

export function checkPackage(entry) {
  const cwd = path.join(root, entry.path);
  const manifest = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
  if (manifest.scripts.lint) run('npm', ['run', 'lint'], { cwd });
  if (manifest.scripts['protocol:check']) run('npm', ['run', 'protocol:check'], { cwd });
  buildPackage(entry);
  run('npm', ['test', ...(entry.id === 'browser' ? ['--', '--run'] : [])], { cwd, env: { CI: 'true' } });
}

export function packPackage(entry, outDir = path.join(root, 'artifacts/monorepo-packages', entry.id)) {
  const cwd = path.join(root, entry.path);
  const manifest = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
  fs.mkdirSync(outDir, { recursive: true });
  if (entry.kind === 'npm') {
    const result = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', outDir], { cwd, capture: true }));
    if (result.length !== 1 || result[0].name !== entry.name || result[0].version !== manifest.version) {
      throw new Error(`Unexpected package identity for ${entry.id}`);
    }
    const files = result[0].files.map((file) => file.path);
    // Solid's JS implementations live in the installed UI SDK. Its public
    // entry and the relative declaration modules are the complete payload.
    const hasPayload = entry.id === 'solid'
      ? manifest.types === './index.d.ts' && files.includes('index.d.ts') && files.includes('LICENSE') &&
        fs.readdirSync(cwd).filter(file => file.endsWith('.d.ts')).every(file => files.includes(file)) &&
        files.every(file => ['package.json', 'README.md', 'LICENSE'].includes(file) || /^[\w-]+\.d\.ts$/.test(file))
      : files.some(file => file.startsWith('dist/'));
    if (!hasPayload || files.some((file) => /(^|\/)(?:node_modules|\.git|\.env|\.secrets)(?:\/|$)/.test(file))) {
      throw new Error(`Unexpected package contents for ${entry.id}`);
    }
    return path.join(outDir, result[0].filename);
  }
  const artifact = path.join(outDir, `${entry.id}-${manifest.version}.${entry.kind === 'vscode' ? 'vsix' : 'zip'}`);
  run('npm', ['run', 'package', '--', '--out', artifact], { cwd });
  if (!fs.existsSync(artifact)) throw new Error(`Missing package artifact: ${artifact}`);
  return artifact;
}

function linkInstalledPackage(consumer, dependency) {
  const directory = path.join(consumer, 'node_modules', dependency.name);
  if (!fs.existsSync(path.join(consumer, 'node_modules'))) throw new Error(`Run npm ci in ${consumer} before linking`);
  fs.mkdirSync(path.dirname(directory), { recursive: true });
  fs.rmSync(directory, { force: true, recursive: true });
  fs.symlinkSync(path.relative(path.dirname(directory), path.join(root, dependency.path)), directory, 'dir');
}

function installConsumerTools(consumer, entry) {
  if (!fs.existsSync(path.join(consumer, 'node_modules'))) throw new Error(`Run npm ci in ${consumer} before installing candidate tools`);
  const temporaryRoot = path.join(root, 'artifacts/monorepo-consumers', entry.id);
  fs.mkdirSync(temporaryRoot, { recursive: true });
  const packDirectory = fs.mkdtempSync(path.join(temporaryRoot, 'pack-'));
  try {
    const artifact = packPackage(entry, packDirectory);
    // A package symlink resolves peers through the tools development checkout.
    // Install the distributable so Vitest and other peers belong to the host.
    // --no-save preserves both manifests while retaining lockfile resolution.
    run('npm', ['install', '--no-save', '--ignore-scripts', '--no-audit', '--no-fund', artifact], { cwd: consumer });
  } finally {
    fs.rmSync(packDirectory, { recursive: true, force: true });
  }
}

export function linkFramework() {
  const apis = getPackage('supported-apis');
  const lint = getPackage('eslint-plugin');
  const tools = getPackage('tools');
  for (const entry of [apis, lint, tools]) {
    if (!fs.existsSync(path.join(root, entry.path, 'dist'))) throw new Error(`Build ${entry.id} before linking`);
  }
  linkInstalledPackage(path.join(root, lint.path), apis);
  linkInstalledPackage(path.join(root, tools.path), lint);
  linkConsumer(root);
  console.log('Framework now uses packed candidate tools and the imported ESLint plugin/API metadata. npm ci restores registry dependencies.');
}

export function linkConsumer(consumer) {
  if (!consumer || !path.isAbsolute(consumer)) throw new Error('link-consumer requires an absolute consumer directory');
  const manifest = JSON.parse(fs.readFileSync(path.join(consumer, 'package.json'), 'utf8'));
  const entries = ['tools', 'eslint-plugin', 'supported-apis'].map(getPackage)
    .filter((entry) => manifest.dependencies?.[entry.name] || manifest.devDependencies?.[entry.name]);
  for (const entry of entries) {
    if (!fs.existsSync(path.join(root, entry.path, 'dist'))) throw new Error(`Build ${entry.id} before linking a consumer`);
  }
  const tools = entries.find(({ id }) => id === 'tools');
  if (tools) installConsumerTools(consumer, tools);
  // npm can replace existing links while reconciling the consumer dependency tree.
  for (const entry of entries.filter(({ id }) => id !== 'tools')) linkInstalledPackage(consumer, entry);
  console.log(`Installed candidate toolchain into ${consumer}`);
}

export function bootstrapFramework() {
  const apis = getPackage('supported-apis');
  const lint = getPackage('eslint-plugin');
  const tools = getPackage('tools');
  installPackage(apis);
  buildPackage(apis);
  installPackage(lint);
  linkInstalledPackage(path.join(root, lint.path), apis);
  buildPackage(lint);
  installPackage(tools);
  linkInstalledPackage(path.join(root, tools.path), lint);
  buildPackage(tools);
  linkFramework();
}

function edgeRecoveryInput(file) {
  return ['scripts/edge-release-recovery.mjs', '.github/workflows/edge-release-recovery.yml',
    'extensions/browser/scripts/publish-edge.mjs', 'extensions/browser/src/utils/edgePublishing.test.mjs',
  ].includes(file) || file.startsWith('test/edge-release-recovery/');
}

function websiteOwned(file) {
  return file.startsWith('website/') || file === '.github/workflows/website.yml' || file === '.github/workflows/website-build.yml';
}

const packageReleaseScripts = ['scripts/monorepo-release.mjs', 'scripts/monorepo-release-recovery.mjs', 'scripts/npm-oidc-preflight.mjs'];

export function selectPackages(changedFiles) {
  const selected = new Set();
  const consumers = new Set();
  const integrationFiles = new Set(['monorepo.json', 'scripts/monorepo.mjs', ...packageReleaseScripts, '.github/workflows/monorepo-ci.yml', '.github/workflows/monorepo-release.yml', '.nvmrc']);
  for (const file of changedFiles) {
    if (file.startsWith('src/hosanna-solid/') && !file.endsWith('.test.ts')) selected.add('solid');
    if (file.startsWith('templates/') || file === 'test/solid-consumer/starter.patch') {
      selected.add('tools');
      continue;
    }
    if (edgeRecoveryInput(file)) {
      selected.add('browser');
      continue;
    }
    if (integrationFiles.has(file) || file.startsWith('test/monorepo/')) {
      for (const entry of packageConfigs) selected.add(entry.id);
    }
    for (const entry of packageConfigs) {
      if (file.startsWith(`${entry.path}/`)) {
        selected.add(entry.id);
        if (affectsPackageConsumers(file.slice(entry.path.length + 1)) || (entry.id === 'solid' && file.endsWith('.d.ts'))) consumers.add(entry.id);
      }
    }
  }
  if (consumers.has('supported-apis')) { selected.add('eslint-plugin'); consumers.add('eslint-plugin'); }
  if (consumers.has('eslint-plugin')) { selected.add('tools'); consumers.add('tools'); }
  // Tools exercises the SDK bindings against the public declarations.
  if (consumers.has('solid')) selected.add('tools');
  // Both extension protocols have a contract with the debugger in tools.
  if (consumers.has('tools')) { selected.add('browser'); selected.add('vscode'); }
  return packageConfigs.filter((entry) => selected.has(entry.id));
}

function documentation(file) {
  return /\.(?:md|mdx)$/.test(file) || /(?:^|\/)(?:docs|\.agents|\.cursor|\.vscode)\//.test(file);
}

function affectsPackageConsumers(file) {
  if (documentation(file) || /(?:\.test|\.spec|\.node-test)\.[cm]?[jt]sx?$/.test(file) ||
      /(?:^|\/)(?:tests?|__tests?__|__mocks__)\//.test(file)) return false;
  return file.startsWith('src/') || /^(?:package(?:-lock)?\.json|tsconfig(?:\.build)?\.json)$/.test(file);
}

function affectsWebsite(file) {
  // Website builds regenerate the public API from root source using HST.
  return websiteOwned(file) || file.startsWith('src/') ||
    ['.nvmrc', 'package.json', 'package-lock.json', 'scripts/monorepo.mjs', 'scripts/postprocess-core-imports.mjs'].includes(file) ||
    /^tsconfig(?:\.[^/]+)?\.json$/.test(file) ||
    (file.startsWith('packages/tools/') && affectsPackageConsumers(file.slice('packages/tools/'.length)));
}

export async function createRootValidationPlan(changedFiles, projectConfig) {
  const { createFrameworkRegressionPlan, createWebPerformancePlan } = await import('./framework-regression-plan.mjs');
  // HST owns rule matching. Its dependency-free source can run before npm ci;
  // strip types with the pinned Node runtime instead of duplicating its policy.
  const source = fs.readFileSync(path.join(root, 'packages/tools/src/support-tools/project-actions.ts'), 'utf8');
  const { selectProjectActions } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`);
  const actions = selectProjectActions(projectConfig ?? JSON.parse(fs.readFileSync(path.join(root, 'hst.json'), 'utf8')), 'prScopeRules', changedFiles);
  const regressions = createFrameworkRegressionPlan(changedFiles);
  const performance = createWebPerformancePlan(changedFiles, { projectActionsMatched: actions.matchedRules.length > 0 });
  const framework = changedFiles.some((file) => {
    if (websiteOwned(file) || edgeRecoveryInput(file) || documentation(file) || file.startsWith('templates/') || file.startsWith('extensions/') || file.startsWith('plugins/') ||
        file.startsWith('test/monorepo/') || file === 'scripts/monorepo-release.mjs' ||
        /^\.github\/workflows\/monorepo-/.test(file)) return false;
    const entry = packageConfigs.find((candidate) => file.startsWith(`${candidate.path}/`));
    if (entry) return ['eslint-plugin', 'supported-apis'].includes(entry.id) && affectsPackageConsumers(file.slice(entry.path.length + 1));
    return true;
  });
  return {
    framework_build: framework || regressions.suites.length > 0 || performance.matched,
    framework_regressions: regressions.suites.length > 0,
    web_performance: performance.matched,
  };
}

export function createPlan(changedFiles) {
  const entries = selectPackages(changedFiles);
  return {
    matrix: { include: entries.map(({ id, path: packagePath }) => ({ id, path: packagePath })) },
    packages: entries.length > 0,
    website: changedFiles.some(affectsWebsite),
    integration: entries.some(({ id }) => ['tools', 'eslint-plugin', 'supported-apis'].includes(id)),
    edge_recovery: changedFiles.some((file) => edgeRecoveryInput(file) || [
      'scripts/monorepo.mjs', 'monorepo.json', '.github/workflows/monorepo-ci.yml', '.nvmrc',
    ].includes(file)),
    release_preview: changedFiles.some((file) => [
      'scripts/monorepo.mjs', ...packageReleaseScripts,
      '.github/workflows/monorepo-ci.yml', '.github/workflows/monorepo-release.yml',
    ].includes(file)),
  };
}

async function main(args) {
  const [command, id] = args;
  if (command === 'plan') {
    let changedFiles;
    if (args.includes('--all')) changedFiles = ['monorepo.json', 'website/package.json'];
    else {
      const base = args.find((arg) => arg.startsWith('--base='))?.slice(7);
      const head = args.find((arg) => arg.startsWith('--head='))?.slice(7);
      if (!base || !head || !/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) throw new Error('plan needs exact --base=<sha> and --head=<sha>, or --all');
      changedFiles = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', `${base}...${head}`], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
    }
    const plan = createPlan(changedFiles);
    if (args.includes('--root')) Object.assign(plan, await createRootValidationPlan(changedFiles));
    console.log(JSON.stringify(plan, null, 2));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify(plan.matrix)}\npackages=${plan.packages}\nwebsite=${plan.website}\nintegration=${plan.integration}\nrelease_preview=${plan.release_preview}\nedge_recovery=${plan.edge_recovery}\n`);
    if (process.env.GITHUB_OUTPUT && args.includes('--root')) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, ['framework_build', 'framework_regressions', 'web_performance'].map((key) => `${key}=${plan[key]}\n`).join(''));
    }
    return;
  }
  if (command === 'link-framework') return linkFramework();
  if (command === 'bootstrap-framework') return bootstrapFramework();
  if (command === 'link-consumer') return linkConsumer(id);
  const entries = !id || id === 'all' ? packageConfigs : [getPackage(id)];
  const prepared = new Set();
  for (const entry of entries) {
    console.log(`\n${command}: ${entry.id}`);
    if (command === 'install') installPackage(entry);
    else if (command === 'prepare') preparePackage(entry, prepared);
    else if (command === 'build') buildPackage(entry);
    else if (command === 'check') checkPackage(entry);
    else if (command === 'pack') console.log(packPackage(entry));
    else throw new Error('Usage: monorepo.mjs install|build|check|pack [package|all], link-framework, or plan');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
