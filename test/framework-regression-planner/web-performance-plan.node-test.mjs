import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  changedFilesBetween,
  createWebPerformanceGitHubOutputs,
  createWebPerformancePlan,
  formatWebPerformancePlan,
  parseArguments,
} from '../../scripts/framework-regression-plan.mjs';

const plannerPath = fileURLToPath(new URL('../../scripts/framework-regression-plan.mjs', import.meta.url));

test('unrelated docs, tooling, rigs, and unit tests skip Web performance', () => {
  for (const file of [
    'README.md',
    'docs/performance-tracking-plan.md',
    '.agents/skills/debug-session/SKILL.md',
    'scripts/package-source.mjs',
    'rigs/src/hosanna-ui-examples/rigs/focus/focus-performance-baseline.ts',
    'test/rigs/integration/labels/labels.test.ts',
    'src/hosanna-core/Collections.test.ts',
    'src/hosanna-bridge-targets/web/focus.spec.ts',
    'src/hosanna-core/__tests__/fixture.ts',
    'src/hosanna-core/__test__/fixture.ts',
    'src/hosanna-core/__mocks__/clock.ts',
    'src/hosanna-core/README.md',
    'vitest.config.ts',
    'eslint.config.mjs',
    'setupTests.ts',
  ]) {
    const plan = createWebPerformancePlan([file]);
    assert.equal(plan.mode, 'skip', file);
    assert.equal(plan.matched, false, file);
  }
  assert.equal(createWebPerformancePlan([]).mode, 'skip');
});

test('platform-specific production changes do not run an unrelated Web benchmark', () => {
  for (const file of [
    'src/hosanna-ui/targets/roku/video/Video.ts',
    'src/hosanna-game/roku/Renderer.ts',
    'platforms/roku/Scene.xml',
    'tsconfig.roku.json',
  ]) assert.equal(createWebPerformancePlan([file]).mode, 'skip', file);
});

test('toolchain build and generation inputs select performance while debugger and test support do not', () => {
  for (const file of [
    'packages/tools/src/generation/view-generator.ts', 'packages/tools/src/vite.ts',
    'packages/tools/src/run/web-build.ts', 'packages/tools/package-lock.json',
  ]) assert.equal(createWebPerformancePlan([file]).mode, 'minimum', file);
  for (const file of [
    'packages/tools/src/support-tools/mcp-server/tools.ts', 'packages/tools/src/support-tools/command-debugger.ts',
    'packages/tools/src/testing/vitest-fixture.mts', 'packages/tools/src/device/drivers/roku-driver.ts',
    'packages/tools/src/updater/sdk-manager.ts', 'packages/tools/src/generation/view-generator.test.ts',
    'packages/tools/README.md', 'packages/eslint-plugin/src/index.ts', 'packages/supported-apis/src/api-allowlists.ts',
  ]) assert.equal(createWebPerformancePlan([file]).mode, 'skip', file);
});

test('shared and Web production inputs select the existing minimum benchmark', () => {
  for (const file of [
    'src/hosanna-core/Collections.ts',
    'src/hosanna-bridge-lib/FocusManager.ts',
    'src/hosanna-ui/views/groups/Group.ts',
    'src/hosanna-ui/targets/common/app/AppInitializer.ts',
    'src/hosanna-bridge-targets/common/device/HosannaDevice.ts',
    'src/hosanna-bridge-targets/web/sg/SGNode.ts',
    'src/hosanna-bridge-targets/browser/device/Device.ts',
    'src/hosanna-game/control/web/Input.ts',
    'src/hosanna-bridge-targets/roku/lib/RokuDevice.ts',
    'src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter.ts',
    'src/hosanna-ui/assets/focus.png',
    'platforms/web/bootstrap.js',
  ]) {
    const plan = createWebPerformancePlan([file]);
    assert.equal(plan.mode, 'minimum', file);
    assert.equal(plan.matched, true, file);
    assert.deepEqual(plan.relevantFiles, [file]);
  }
});

test('benchmark harness, config, dependency and planner changes select Web performance', () => {
  for (const file of [
    'test/performance/runner/run-web.mjs',
    'test/performance/runner/performance-framework-source.node-test.mjs',
    'test/performance/app/app-src/performance/BenchmarkMetrics.ts',
    'test/performance/app/vite.config.ts',
    'test/performance/compare-results.mjs',
    'assets/fonts-web/default.woff2',
    'package.json',
    'package-lock.json',
    'npm-shrinkwrap.json',
    'hst.json',
    'hosanna.json',
    'tsconfig.json',
    'tsconfig.web.json',
    'tsconfig.browser.json',
    'vite.config.ts',
    'vite.web.config.mjs',
    '.vite.env',
    '.npmrc',
    '.nvmrc',
    '.node-version',
    '.github/workflows/ci.yml',
    'scripts/framework-regression-plan.mjs',
    'scripts/postprocess-core-imports.mjs',
    'test/framework-regression-planner/web-performance-plan.node-test.mjs',
  ]) assert.equal(createWebPerformancePlan([file]).mode, 'minimum', file);
});

test('HST matching is the sole authority for configured full performance actions', () => {
  for (const files of [
    ['src/hosanna-list/CollectionView.test.ts'],
    ['docs/a-new-project-rule.md'],
    [],
  ]) {
    assert.equal(createWebPerformancePlan(files, { projectActionsMatched: true }).mode, 'project-actions');
  }
  // A path known to today's HST rules must not independently select those rules.
  assert.equal(createWebPerformancePlan(['src/hosanna-list/CollectionView.ts']).mode, 'minimum');
  assert.equal(createWebPerformancePlan(['src/hosanna-list/CollectionView.test.ts']).mode, 'skip');
  assert.throws(() => createWebPerformancePlan([], { projectActionsMatched: 'false' }), /must be a boolean/);
});

test('a mixed change retains relevant inputs and sorts and deduplicates the plan', () => {
  const plan = createWebPerformancePlan([
    'docs/README.md', 'src/hosanna-core/Collections.ts', 'src/hosanna-core/Collections.ts', 'package-lock.json',
  ]);
  assert.deepEqual(plan.changedFiles, ['docs/README.md', 'package-lock.json', 'src/hosanna-core/Collections.ts']);
  assert.deepEqual(plan.relevantFiles, ['package-lock.json', 'src/hosanna-core/Collections.ts']);
  assert.equal(plan.mode, 'minimum');
});

test('Web output explicitly distinguishes skipped, minimum, and configured actions', () => {
  for (const [files, options, expected] of [
    [['docs/README.md'], {}, { matched: 'false', mode: 'skip', full_suite_matched: 'false' }],
    [['package.json'], {}, { matched: 'true', mode: 'minimum', full_suite_matched: 'false' }],
    [['docs/README.md'], { projectActionsMatched: true }, { matched: 'true', mode: 'project-actions', full_suite_matched: 'true' }],
  ]) {
    const plan = createWebPerformancePlan(files, options);
    assert.deepEqual(createWebPerformanceGitHubOutputs(plan), expected);
    assert.match(formatWebPerformancePlan(plan), new RegExp(`Web performance plan: ${expected.mode}`));
  }
});

test('Web CLI rejects accidental regression execution and malformed HST status', () => {
  assert.equal(parseArguments(['--web-performance', '--project-actions-matched=false']).projectActionsMatched, false);
  assert.equal(parseArguments(['--web-performance', '--project-actions-matched=true']).projectActionsMatched, true);
  assert.throws(() => parseArguments(['--web-performance', '--project-actions-matched=']), /must be true or false/);
  assert.throws(() => parseArguments(['--project-actions-matched=false']), /requires --web-performance/);
  for (const argument of ['--run', '--full', '--suite=roku-production-build', '--only-suite=roku-production-build']) {
    assert.throws(() => parseArguments(['--web-performance', argument]), /selection only/);
  }
});

test('Web CLI writes only performance outputs and no regression suite outputs', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hosanna-web-selection-'));
  try {
    for (const [file, matched, mode] of [
      ['docs/README.md', 'false', 'skip'],
      ['package-lock.json', 'false', 'minimum'],
      ['src/hosanna-list/CollectionView.test.ts', 'true', 'project-actions'],
    ]) {
      const outputPath = path.join(root, `${mode}.txt`);
      const stdout = execFileSync(process.execPath, [
        plannerPath, '--web-performance', `--file=${file}`, `--project-actions-matched=${matched}`, '--github-output', '--json',
      ], { encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: outputPath } });
      assert.equal(JSON.parse(stdout).mode, mode);
      assert.equal(await readFile(outputPath, 'utf8'), [
        `matched=${mode !== 'skip'}`, `mode=${mode}`, `full_suite_matched=${matched}`, '',
      ].join('\n'));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('real Git renames preserve both paths and do not hide a removed Web input', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hosanna-web-rename-'));
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const commit = message => git(['-c', 'user.name=Selection Test', '-c', 'user.email=selection@example.test', 'commit', '-qm', message]);
  try {
    git(['init', '-q']);
    await mkdir(path.join(root, 'src/hosanna-core'), { recursive: true });
    await mkdir(path.join(root, 'docs'), { recursive: true });
    const before = 'src/hosanna-core/Space and\nnewline.ts';
    const after = 'docs/moved-away.ts';
    await writeFile(path.join(root, before), 'export const clock = () => performance.now();\n');
    git(['add', '.']);
    commit('before');
    const base = git(['rev-parse', 'HEAD']).trim();
    await rename(path.join(root, before), path.join(root, after));
    git(['add', '-A']);
    commit('after');

    const files = changedFilesBetween(base, 'HEAD', (command, args, options) =>
      execFileSync(command, args, { ...options, cwd: root }));
    assert.deepEqual(files.sort(), [after, before].sort());
    assert.equal(createWebPerformancePlan(files).mode, 'minimum');
    const stdout = execFileSync(process.execPath, [
      plannerPath, '--web-performance', `--base=${base}`, '--head=HEAD', '--json',
    ], { cwd: root, encoding: 'utf8' });
    assert.equal(JSON.parse(stdout).mode, 'minimum');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
