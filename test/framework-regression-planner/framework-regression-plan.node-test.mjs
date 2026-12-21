import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_NO_OUTPUT_TIMEOUT_MS,
  changedFilesBetween,
  browserMatrix,
  createExecutionCommands,
  createFrameworkRegressionPlan,
  createGitHubOutputs,
  createSuiteExecutionPlan,
  filterFrameworkRegressionPlan,
  formatFrameworkRegressionPlan,
  parseArguments,
  terminateProcessTree,
} from '../../scripts/framework-regression-plan.mjs';

const suiteIds = (files) => createFrameworkRegressionPlan(files).suites.map(({ id }) => id);

test('unrelated changes skip regressions', () => {
  assert.deepEqual(suiteIds(['docs/README.md']), []);
});

test('toolchain docs, tests, debugger UI, and release changes skip host regressions', () => {
  for (const file of [
    'packages/tools/README.md',
    'packages/tools/src/run/build-command.test.ts',
    'packages/tools/src/updater/compiler-project.test.ts',
    'packages/tools/src/generation/__tests__/fixture.ts',
    'packages/tools/src/support-tools/mcp-server/index.ts',
    'packages/tools/src/support-tools/capture-screen.ts',
    'packages/tools/scripts/release.sh',
    'packages/eslint-plugin/src/index.ts',
    'extensions/browser/src/App.tsx',
  ]) assert.deepEqual(suiteIds([file]), [], file);
});

test('Roku launch tooling selects only the Roku build', () => {
  for (const file of [
    'packages/tools/src/support-tools/run-roku.ts',
    'packages/tools/src/support-tools/roku-command.ts',
    'packages/tools/src/run/installed-roku-launch.ts',
  ]) assert.deepEqual(suiteIds([file]), ['roku-production-build'], file);
});

test('browser tooling selects the browser build and journeys', () => {
  for (const file of [
    'packages/tools/src/vite.ts',
    'packages/tools/src/vite-pwa.ts',
    'packages/tools/src/run/web-build.ts',
  ]) assert.deepEqual(suiteIds([file]), ['web-production-build', 'browser-semantic-journeys'], file);
});

test('shared toolchain runtime changes select both supported hosts', () => {
  for (const file of [
    'packages/tools/package-lock.json',
    'packages/tools/src/generation/view-generator.ts',
    'packages/tools/src/run/build-command.ts',
    'packages/tools/src/lib/platform.ts',
    'packages/tools/src/support-tools/build-config-loader.ts',
    'packages/tools/src/updater/compiler-project.ts',
    'packages/tools/src/updater/compiler-installer.ts',
    'packages/tools/src/testing/launcher.ts',
  ]) {
    const plan = createFrameworkRegressionPlan([file]);
    assert.deepEqual(plan.suites.map(({ id }) => id), [
      'web-production-build', 'roku-production-build', 'browser-semantic-journeys',
    ], file);
    assert.equal(plan.suites.find(({ id }) => id === 'browser-semantic-journeys').shards, 4);
  }
});

test('shared TypeScript selects Roku and browser validation', () => {
  const plan = createFrameworkRegressionPlan(['src/hosanna-list/CollectionView.ts']);
  assert.deepEqual(plan.suites.map(({ id }) => id), [
    'web-production-build',
    'roku-production-build',
    'browser-semantic-journeys',
    'collection-view-runtime-contracts',
  ]);
  assert.equal(plan.suites.find(({ id }) => id === 'browser-semantic-journeys').shards, 4);
});

test('shared bridge and UI targets select both Roku and browser validation', () => {
  for (const file of [
    'src/hosanna-bridge-targets/common/device/HosannaDevice.ts',
    'src/hosanna-ui/targets/common/app/AppInitializer.ts',
  ]) {
    assert.deepEqual(suiteIds([file]), [
      'web-production-build',
      'roku-production-build',
      'browser-semantic-journeys',
    ], file);
  }
});

test('unknown target paths do not select supported platform jobs', () => {
  for (const file of [
    'src/hosanna-bridge-targets/unsupported/device/Device.ts',
    'platforms/unsupported/runtime.ts',
    'rigs/platforms/unsupported/host.ts',
    'rigs/platforms/hsconfig-unsupported.dev.json',
  ]) {
    assert.deepEqual(suiteIds([file]), [], file);
  }
});

test('shared rig application changes select Roku and browser validation', () => {
  for (const file of ['rigs/package.json', 'rigs/package-lock.json']) {
    assert.deepEqual(suiteIds([file]), [
      'private-rig-contracts',
      'rig-unit-tests',
      'web-production-build',
      'roku-production-build',
      'browser-semantic-journeys',
    ], file);
  }
});

test('root npm compiler dependency changes select both production builds without widening runtime suites', () => {
  for (const file of ['package.json', 'package-lock.json']) {
    assert.deepEqual(suiteIds([file]), ['web-production-build', 'roku-production-build'], file);
  }
});

test('disposable host compiler dependencies select both builds and the compiled style benchmark', () => {
  for (const file of ['test/rigs/package.json', 'test/rigs/package-lock.json']) {
    assert.deepEqual(suiteIds([file]), [
      'private-rig-contracts', 'web-production-build', 'roku-production-build', 'roku-style-resolution',
    ], file);
  }
});

test('style inputs select the production rig before the benchmark even on fast PRs', () => {
  for (const file of [
    'src/hosanna-ui/views/lib/AppConfig.ts',
    'src/hosanna-ui/views/lib/utils.ts',
    'src/hosanna-ui/lib/fragment-constraint-datamap-split.ts',
    'rigs/platforms/hsconfig-roku.prod.json',
    'test/roku-style-resolution/benchmark.brs',
    'test/roku-style-resolution/run.mjs',
    'test/roku-style-resolution/package-lock.json',
  ]) {
    const plan = createFrameworkRegressionPlan([file], { fast: true });
    const outputs = createGitHubOutputs(plan);
    assert.equal(outputs.roku_style_resolution, 'true', file);
    assert.match(outputs.contract_suite_ids, /roku-production-build,roku-style-resolution/, file);
    assert.deepEqual(createExecutionCommands(filterFrameworkRegressionPlan(plan, ['roku-style-resolution'])), [
      ['node', 'test/roku-style-resolution/run.mjs'],
    ]);
  }
  for (const file of ['src/hosanna-ui/views/lib/BaseView.ts', 'test/roku-style-resolution/README.md', 'rigs/platforms/web/main.ts']) {
    assert.equal(createGitHubOutputs(createFrameworkRegressionPlan([file])).roku_style_resolution, 'false', file);
  }
});

test('rig unit tests select only the rig unit-test command', () => {
  const plan = createFrameworkRegressionPlan([
    'rigs/src/hosanna-ui-examples/springboard-config.test.ts',
  ]);
  assert.deepEqual(plan.suites.map(({ id }) => id), ['rig-unit-tests']);
  assert.deepEqual(createExecutionCommands(plan), [['npm', '--prefix', 'rigs', 'test']]);
});

test('journey changes select the focused browser test', () => {
  const plan = createFrameworkRegressionPlan([
    'test/rigs/integration/labels/labels.test.ts',
  ]);
  assert.deepEqual(plan.suites.map(({ id }) => id), [
    'private-rig-contracts',
    'browser-semantic-journeys',
  ]);
  assert.deepEqual(
    plan.suites.find(({ id }) => id === 'browser-semantic-journeys').files,
    ['labels/labels.test.ts'],
  );
});

test('CI and planner wiring changes exercise the complete matrix', () => {
  const fullSuiteIds = createFrameworkRegressionPlan([], { full: true }).suites.map(({ id }) => id);
  for (const file of [
    '.github/workflows/framework-regressions.yml',
    '.github/workflows/nightly.yml',
    'scripts/framework-regression-plan.mjs',
    'test/framework-regression-planner/framework-regression-plan.node-test.mjs',
  ]) {
    assert.deepEqual(suiteIds([file]), fullSuiteIds, file);
  }
});

test('git change discovery includes deleted files', () => {
  let receivedCommand;
  let receivedArguments;
  const files = changedFilesBetween('base', 'head', (command, arguments_) => {
    receivedCommand = command;
    receivedArguments = arguments_;
    return 'src/hosanna-ui/Deleted.ts\0';
  });

  assert.equal(receivedCommand, 'git');
  assert.deepEqual(receivedArguments, [
    'diff',
    '--no-renames',
    '--name-only',
    '-z',
    '--diff-filter=ACMRDT',
    'base...head',
    '--',
  ]);
  assert.deepEqual(files, ['src/hosanna-ui/Deleted.ts']);
});

test('suite cleanup tolerates an inaccessible detached process group', () => {
  const permissionError = Object.assign(new Error('not permitted'), { code: 'EPERM' });
  assert.doesNotThrow(() => terminateProcessTree(
    { pid: 42 },
    'SIGTERM',
    { platform: 'linux', kill: () => { throw permissionError; } },
  ));
  const unexpectedError = Object.assign(new Error('bad descriptor'), { code: 'EBADF' });
  assert.throws(() => terminateProcessTree(
    { pid: 42 },
    'SIGTERM',
    { platform: 'linux', kill: () => { throw unexpectedError; } },
  ), unexpectedError);
});

test('quiet suite commands have a fifteen-minute default watchdog', () => {
  assert.equal(DEFAULT_NO_OUTPUT_TIMEOUT_MS, 900_000);
});

test('full mode selects every independent regression job', () => {
  assert.deepEqual(createFrameworkRegressionPlan([], { full: true }).suites.map(({ id }) => id), [
    'private-rig-contracts',
    'rig-unit-tests',
    'web-production-build',
    'roku-production-build',
    'roku-style-resolution',
    'browser-semantic-journeys',
    'collection-view-runtime-contracts',
    'fragment-constraint-performance',
  ]);
});

test('target-owned source isolates the Roku and web build suites', () => {
  assert.deepEqual(suiteIds(['src/hosanna-bridge-targets/roku/brs/DeviceInfo.ts']), ['roku-production-build']);
  assert.deepEqual(suiteIds(['src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts']), [
    'web-production-build', 'browser-semantic-journeys',
  ]);
  assert.deepEqual(suiteIds(['rigs/platforms/hsconfig-roku.json']), ['roku-production-build']);
  assert.deepEqual(suiteIds(['src/hosanna-bridge-targets/web/sg/VirtualSGNode.ts']), [
    'web-production-build',
    'browser-semantic-journeys',
    'collection-view-runtime-contracts',
    'fragment-constraint-performance',
  ]);
});

test('suite filtering preserves focused journeys and describes the selected build command', () => {
  const focused = filterFrameworkRegressionPlan(createFrameworkRegressionPlan([
    'test/rigs/integration/labels/labels.test.ts',
  ]), ['browser-semantic-journeys']);
  assert.deepEqual(focused.suites[0].files, ['labels/labels.test.ts']);
  const build = createSuiteExecutionPlan(['roku-production-build']);
  assert.deepEqual(createExecutionCommands(build), [
    ['npm', '--prefix', 'test/rigs', 'run', 'verify:runtime', '--', '--build=roku'],
  ]);
  assert.match(formatFrameworkRegressionPlan(build), /Framework regression plan \(dry run\)/);
  assert.match(formatFrameworkRegressionPlan(build), /--build=roku/);
});

test('GitHub outputs expose only the retained regression jobs', () => {
  const outputs = createGitHubOutputs(createFrameworkRegressionPlan([
    'src/hosanna-bridge-targets/roku/brs/DeviceInfo.ts',
  ]));
  assert.equal(outputs.matched, 'true');
  assert.equal(outputs.roku_production_build, 'true');
  assert.equal(outputs.web_production_build, 'false');
  assert.equal(outputs.selected_suite_ids, 'roku-production-build');
  const skipped = createGitHubOutputs(createFrameworkRegressionPlan(['docs/README.md']));
  assert.equal(skipped.matched, 'false');
  assert.equal(skipped.selected_suite_ids, '');
  assert.ok(Object.entries(skipped).every(([name, value]) => ['selected_suite_ids', 'contract_suite_ids'].includes(name) || value === 'false'));
});

test('hosted runners launch one browser at a time while explicit shard counts take precedence', () => {
  assert.equal(parseArguments([], 'github-hosted').shards, 1);
  assert.equal(parseArguments([], 'self-hosted').shards, 4);
  assert.equal(parseArguments([], '').shards, 4);
  assert.equal(parseArguments(['--shards=2'], 'github-hosted').shards, 2);
});

test('change selection requires revisions while direct and full plans do not', () => {
  assert.throws(() => parseArguments(['--base=', '--head=']), /--base and --head must be non-empty/);
  assert.equal(parseArguments(['--full', '--base=', '--head=']).full, true);
  assert.deepEqual(parseArguments(['--suite=roku-production-build', '--base=', '--head=']).suites, ['roku-production-build']);
});

test('fast PRs run changed journeys and the launch smoke for shared runtime changes', () => {
  const runtime = 'src/hosanna-list/CollectionView.ts';
  const focused = 'collection/pinned-header-wake.test.ts';
  const journey = (files, options) => createFrameworkRegressionPlan(files, options).suites.find(
    ({ id }) => id === 'browser-semantic-journeys',
  );
  assert.deepEqual(journey([runtime], { fast: true }).files, ['smoke/launch.test.ts']);
  assert.deepEqual(journey([runtime, 'test/rigs/integration/' + focused], { fast: true }).files,
    [focused, 'smoke/launch.test.ts']);
  assert.deepEqual(journey(['test/rigs/integration/' + focused], { fast: true }).files, [focused]);
  assert.equal(journey(['docs/README.md'], { fast: true }), undefined);
  assert.equal(journey([], { full: true }).files, undefined);
});

test('CI partitions every live journey exactly once, with no empty shards', () => {
  const available = ['smoke/launch.test.ts', ...Array.from({ length: 35 }, (_, i) => `group/${i}.test.ts`)];
  const full = createFrameworkRegressionPlan([], { full: true });
  const matrix = browserMatrix(full, available);
  assert.equal(matrix.length, 4);
  assert.deepEqual(matrix.flat().sort(), [...available].sort());
  const removed = createFrameworkRegressionPlan(['test/rigs/integration/old.test.ts'], { fast: true });
  assert.deepEqual(browserMatrix(removed, available), [['smoke/launch.test.ts']]);
  assert.deepEqual(browserMatrix(createFrameworkRegressionPlan(['docs/change.md'], { fast: true }), available), []);
  assert.throws(() => parseArguments(['--fast', '--full']), /different lanes/);
  assert.throws(() => parseArguments(['--matrix-shard=0']), /positive index/);
});

test('a changed stress journey longer than the fast budget gets a smoke check and a named nightly deferral', () => {
  const slow = 'collection/focus-transitions.test.ts';
  const files = ['test/rigs/integration/' + slow];
  const fast = createFrameworkRegressionPlan(files, { fast: true });
  assert.deepEqual(fast.nightlyJourneys, [slow]);
  assert.deepEqual(browserMatrix(fast, [slow, 'smoke/launch.test.ts']), [['smoke/launch.test.ts']]);
  assert.match(formatFrameworkRegressionPlan(fast), /Long journeys covered nightly:/);
  assert.deepEqual(browserMatrix(createFrameworkRegressionPlan([], { full: true }), [slow]).flat(), [slow]);
});
