import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createPlan, createRootValidationPlan, packageConfigs, root } from '../../scripts/monorepo.mjs';
import { matchFiles } from '../../scripts/source-artifact-manifest.mjs';
import { createFrameworkRegressionPlan, createWebPerformancePlan } from '../../scripts/framework-regression-plan.mjs';

const selected = (files) => createPlan(files).matrix.include.map(({ id }) => id);

test('unrelated framework and documentation changes skip package suites', () => {
  for (const file of ['README.md', 'docs/layout.md', 'src/hosanna-ui/lib/ViewManager.ts']) {
    assert.deepEqual(selected([file]), []);
    assert.equal(createPlan([file]).integration, false);
  }
});

test('extensions select only their package, with no private device regression expansion', () => {
  assert.deepEqual(selected(['extensions/vscode/src/extension.ts']), ['vscode']);
  assert.deepEqual(selected(['extensions/browser/src/main.tsx']), ['browser']);
  assert.equal(createPlan(['extensions/browser/src/main.tsx']).integration, false);
});

test('website changes select website validation without package or framework work', async () => {
  for (const file of [
    'website/package.json', 'website/package-lock.json', 'website/src/pages/index.tsx',
    'website/docs/introduction.md', 'website/static/api/classes/View.html',
    'website/scripts/diagram-source-revisions.test.mjs', '.github/workflows/website.yml', '.github/workflows/website-build.yml',
  ]) {
    const plan = createPlan([file]);
    assert.equal(plan.website, true, file);
    assert.deepEqual(plan.matrix.include, [], file);
    assert.equal(plan.integration, false, file);
    assert.equal(plan.release_preview, false, file);
    assert.equal(plan.edge_recovery, false, file);
    assert.deepEqual(await createRootValidationPlan([file]), {
      framework_build: false, framework_regressions: false, web_performance: false,
    }, file);
    assert.deepEqual(createFrameworkRegressionPlan([file]).suites, [], file);
    assert.equal(createWebPerformancePlan([file]).matched, false, file);
  }
});

test('website selection includes API/generation inputs and preserves mixed framework scope', async () => {
  for (const file of [
    '.nvmrc', 'scripts/monorepo.mjs', 'package.json', 'package-lock.json', 'tsconfig.json',
    'tsconfig.browser.json', 'scripts/postprocess-core-imports.mjs', 'src/hosanna-ui/lib/ViewManager.ts',
    'packages/tools/src/generation/view-generator.ts', 'packages/tools/package.json', 'packages/tools/package-lock.json',
  ]) assert.equal(createPlan([file]).website, true, file);
  for (const file of [
    'docs/layout.md', 'extensions/browser/src/App.tsx', 'packages/eslint-plugin/src/__test__/samples/app.ts',
    'packages/supported-apis/src/api-allowlists.test.ts', 'packages/tools/src/generation/view-generator.test.ts',
    'packages/tools/README.md',
  ]) {
    assert.equal(createPlan([file]).website, false, file);
  }
  const runtime = 'src/hosanna-ui/views/groups/Group.ts';
  const mixed = ['website/src/pages/index.tsx', runtime];
  assert.equal(createPlan(mixed).website, true);
  assert.deepEqual(await createRootValidationPlan(mixed), await createRootValidationPlan([runtime]));
  assert.deepEqual(selected(['website/package.json', 'packages/tools/src/cli.ts']), ['tools', 'vscode', 'browser']);
});

test('toolchain changes select dependent lint/debugger checks and framework integration', () => {
  assert.deepEqual(selected(['packages/tools/src/cli.ts']), ['tools', 'vscode', 'browser']);
  assert.deepEqual(selected(['packages/eslint-plugin/src/index.ts']), ['eslint-plugin', 'tools', 'vscode', 'browser']);
  assert.deepEqual(selected(['packages/supported-apis/src/index.ts']), ['supported-apis', 'eslint-plugin', 'tools', 'vscode', 'browser']);
  assert.equal(createPlan(['packages/tools/package-lock.json']).integration, true);
});

test('Solid checks cover the declarations, generator and SDK bindings without selecting unrelated extensions', () => {
  assert.deepEqual(selected(['packages/solid/index.d.ts']), ['tools', 'solid']);
  assert.deepEqual(selected(['packages/solid/README.md']), ['solid']);
  assert.deepEqual(selected(['test/solid-consumer/starter.patch']), ['tools']);
  const ci = fs.readFileSync(path.join(root, '.github/workflows/monorepo-ci.yml'), 'utf8');
  assert.match(ci, /node scripts\/monorepo\.mjs pack solid/);
  assert.match(ci, /--solid "\$\(find artifacts\/monorepo-packages\/solid /);
  assert.deepEqual(selected(['src/hosanna-solid/controllers.ts']), ['solid']);
  assert.deepEqual(selected(['src/hosanna-solid/controllers.test.ts']), []);
  const action = fs.readFileSync(path.join(root, '.github/workflows/monorepo-release.yml'), 'utf8');
  for (const { id } of packageConfigs.filter(entry => entry.kind === 'npm')) {
    assert.ok(action.split('options: [')[1].split(']')[0].split(', ').includes(id));
    assert.ok(action.includes(`inputs.package == '${id}'`));
  }
});

test('package documentation and tests select their owner without consumer fan-out', () => {
  for (const [file, expected] of [
    ['packages/tools/README.md', 'tools'],
    ['packages/tools/src/generation/view-generator.test.ts', 'tools'],
    ['packages/eslint-plugin/src/__test__/samples/app.ts', 'eslint-plugin'],
    ['packages/supported-apis/src/api-allowlists.test.ts', 'supported-apis'],
  ]) assert.deepEqual(selected([file]), [expected], file);
});

test('starter changes validate their tools package without selecting framework regressions', async () => {
  for (const file of ['templates/app/src/app/HomeScreen.ts', 'templates/app-mvvm/src/app/HomeScreen.ts', 'templates/game/package.json', 'templates/library/README.md', 'templates/component-library/hsconfig.json']) {
    assert.deepEqual(selected([file]), ['tools']);
    assert.deepEqual(await createRootValidationPlan([file]), {
      framework_build: false, framework_regressions: false, web_performance: false,
    });
  }
});

test('root scope skips isolated extensions, docs and package tests before expensive installation', async () => {
  for (const file of [
    'extensions/browser/src/App.tsx', 'extensions/vscode/src/extension.ts', 'README.md',
    'packages/tools/README.md', 'packages/tools/src/generation/view-generator.test.ts',
    'packages/eslint-plugin/src/__test__/samples/app.ts', 'packages/supported-apis/src/api-allowlists.test.ts',
    'packages/tools/src/support-tools/mcp-server/tools.ts',
  ]) assert.deepEqual(await createRootValidationPlan([file]), {
    framework_build: false, framework_regressions: false, web_performance: false,
  }, file);
});

test('root scope retains lint/API consumers and selects only relevant tools regressions', async () => {
  for (const file of ['packages/eslint-plugin/src/index.ts', 'packages/supported-apis/src/api-allowlists.ts']) {
    assert.deepEqual(await createRootValidationPlan([file]), {
      framework_build: true, framework_regressions: false, web_performance: false,
    }, file);
  }
  for (const [file, performance] of [
    ['packages/tools/src/generation/view-generator.ts', true],
    ['packages/tools/src/vite.ts', true],
    ['packages/tools/src/support-tools/run-roku.ts', false],
    ['packages/tools/src/support-tools/command-debugger.ts', false],
    ['packages/tools/src/testing/vitest-fixture.mts', false],
    ['packages/tools/src/support-tools/mcp-server/client.ts', false],
    ['packages/tools/src/support-tools/mcp-server/types.ts', false],
    ['packages/tools/src/support-tools/mcp-server/mcp-runtime-config.ts', false],
    ['packages/tools/src/support-tools/mcp-server/roku-device-client.ts', false],
    ['packages/tools/src/support-tools/mcp-server/roku-log-client.ts', false],
    ['packages/tools/src/support-tools/mcp-server/cv-diagnostic-engine.ts', false],
    ['packages/tools/src/support-tools/mcp-server/cv-recording-manager.ts', false],
    ['packages/tools/src/touch/touch-sequence.ts', false],
    ['packages/tools/src/capture/video-capture.ts', false],
  ]) assert.deepEqual(await createRootValidationPlan([file]), {
    framework_build: true, framework_regressions: true, web_performance: performance,
  }, file);
});

test('early performance scope honors the HST-owned configured rules, including custom paths', async () => {
  for (const file of ['docs/custom-rule.md', 'extensions/browser/src/App.tsx']) {
    const plan = await createRootValidationPlan([file], { prScopeRules: [{
      name: 'Explicit performance policy', globs: [file], actions: [{ kind: 'npm', command: 'perf:web' }],
    }] });
    assert.equal(plan.web_performance, true);
    assert.equal(plan.framework_build, true);
  }
  assert.equal((await createRootValidationPlan(['src/hosanna-list/CollectionView.test.ts'])).web_performance, true);
  assert.deepEqual(await createRootValidationPlan(['src/hosanna-ui/views/groups/Group.ts']), {
    framework_build: true, framework_regressions: true, web_performance: true,
  });
});

test('shared release and CI changes validate every imported package', () => {
  for (const file of ['monorepo.json', 'scripts/monorepo.mjs', 'scripts/monorepo-release.mjs', '.github/workflows/monorepo-ci.yml', 'test/monorepo/release.node-test.mjs']) {
    assert.deepEqual(selected([file]), packageConfigs.map(({ id }) => id));
  }
});

test('release orchestration changes run real previews without imposing publication prerequisites on ordinary package edits', () => {
  for (const file of ['scripts/monorepo-release.mjs', 'scripts/monorepo-release-recovery.mjs', 'scripts/npm-oidc-preflight.mjs']) {
    assert.equal(createPlan([file]).release_preview, true);
    assert.deepEqual(selected([file]), packageConfigs.map(({ id }) => id));
  }
  assert.equal(createPlan(['scripts/monorepo.mjs']).release_preview, true);
  assert.equal(createPlan(['.github/workflows/monorepo-release.yml']).release_preview, true);
  assert.equal(createPlan(['packages/supported-apis/src/index.ts']).release_preview, false);
  assert.equal(createPlan(['README.md']).release_preview, false);
});

test('source artifacts keep framework/runtime sources and exclude imported product tooling', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'distribution/manifest.json'), 'utf8')).fullSource;
  const retained = ['src/hosanna-ui/index.ts', 'src/hosanna-bridge-targets/web/brs/VirtualBrsComponent.ts', 'public/device-chrome/v1/README.md'];
  const excluded = [
    ...packageConfigs.map(({ path: directory }) => `${directory}/package.json`),
    'scripts/monorepo.mjs', 'scripts/monorepo-release.mjs', 'monorepo.json',
    'test/monorepo/integration.node-test.mjs', 'rigs/package.json',
    'website/package.json', 'website/package-lock.json', 'website/static/api/index.html',
    'website/static/img/diagrams/sdk-source-lanes.svg', 'website/src/pages/index.tsx',
  ];
  assert.deepEqual(matchFiles([...retained, ...excluded], manifest.include, manifest.exclude, manifest.forceInclude).sort(), retained.sort());
});

test('each imported project retains its own package and lock identity', () => {
  for (const entry of packageConfigs) {
    const read = (file) => JSON.parse(fs.readFileSync(path.join(root, entry.path, file), 'utf8'));
    const manifest = read('package.json');
    const lock = read('package-lock.json');
    assert.equal(manifest.name, entry.name);
    assert.equal(lock.name, entry.name);
    assert.equal(lock.version, manifest.version);
    assert.equal(manifest.repository.directory, entry.path);
    assert.match(entry.sourceCommit, /^[0-9a-f]{40}$/);
    assert.equal(fs.existsSync(path.join(root, entry.path, '.git')), false);
    assert.equal(fs.existsSync(path.join(root, entry.path, '.github/workflows')), false);
  }
});

test('package jobs run the same matrix on hosted machines or private Studios and expose a stable result', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/monorepo-ci.yml'), 'utf8');
  assert.doesNotMatch(workflow, /secrets\.|pull_request_target|continue-on-error/);
  assert.match(workflow, /runs-on: .*hosanna-member-ci.*ubuntu-latest/);
  assert.match(workflow, /inputs.source_sha && 'pull_request' \|\| github.event_name/);
  assert.match(workflow, /BASE_SHA: .*inputs.base_sha/);
  assert.match(workflow, /HEAD_SHA: .*inputs.source_sha/);
  assert.doesNotMatch(workflow, /^  pull_request:/m);
  const checks = fs.readFileSync(path.join(root, '.github/workflows/pr-checks.yml'), 'utf8');
  assert.match(checks, /uses: \.\/\.github\/workflows\/monorepo-ci.yml/);
  assert.match(workflow, /matrix: \$\{\{ fromJSON\(needs\.plan\.outputs\.matrix\) \}\}/);
  assert.match(workflow, /needs\.plan\.outputs\.packages == 'true'/);
  assert.match(workflow, /name: package-\$\{\{ matrix\.id \}\}/);
  assert.match(workflow, /if: always\(\)/);
});

test('only tools starter checks install root packaging dependencies, without lifecycle scripts, before packing the SDK', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/monorepo-ci.yml'), 'utf8');
  const steps = workflow.split(/(?=^      - )/m);
  const starterStep = steps.find(step => step.startsWith('      - name: Create and validate all npm starters\n'));
  assert.ok(starterStep, 'The packed starter validation step must exist');
  assert.match(starterStep, /^        if: matrix\.id == 'tools'$/m);
  assert.doesNotMatch(starterStep, /working-directory:/, 'Install the root manifest dependencies');

  const installCommand = 'npm ci --ignore-scripts --no-audit --no-fund';
  const install = starterStep.indexOf(installCommand);
  const pack = starterStep.indexOf('node scripts/package-source.mjs --out-dir artifacts/template-sdk');
  const check = starterStep.indexOf('node packages/tools/scripts/check-templates.mjs');
  assert.ok(install >= 0 && pack > install && check > pack, 'Root install must precede SDK packing and starter validation');
  assert.equal(steps.filter(step => step.includes(installCommand)).length, 1,
    'Do not add this root dependency installation to unrelated package jobs');
});

test('framework checks and source releases build the imported toolchain', () => {
  for (const file of ['pr-checks.yml', 'framework-regressions.yml', 'nightly.yml', 'release.yml']) {
    assert.match(fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8'), /run: npm run monorepo:bootstrap/, file);
  }
  const vitest = fs.readFileSync(path.join(root, 'vitest.config.ts'), 'utf8');
  for (const directory of ['packages', 'extensions', 'website', 'artifacts']) assert.ok(vitest.includes(`'${directory}/**'`));
});
