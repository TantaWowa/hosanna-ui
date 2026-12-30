import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('the root exposes dry, selected, and full regression commands', async () => {
  const manifest = JSON.parse(await readFile(path.join(repositoryRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.scripts['regressions:plan'], 'node scripts/framework-regression-plan.mjs');
  assert.equal(manifest.scripts['regressions:run'], 'node scripts/framework-regression-plan.mjs --run');
  assert.equal(manifest.scripts['test:framework-regressions:ci'], 'node scripts/framework-regression-plan.mjs --run --full');
  assert.equal(
    manifest.scripts['test:perf:ci-safe'],
    "npm run generate && NODE_OPTIONS='--max-old-space-size=8000' vitest run src/hosanna-ui/lib/FragmentConstraints.perf.test.ts"
  );
  assert.doesNotMatch(manifest.scripts['test:perf:ci-safe'], /FragmentConstraints\.ab|perf:web|baseline|compare/);
});

test('PR validation selects Studio or hosted jobs, delegates browser journeys, and shards nightly browser work', async () => {
  const ci = await readFile(path.join(repositoryRoot, '.github/workflows/pr-checks.yml'), 'utf8');
  const regressionWorkflow = await readFile(
    path.join(repositoryRoot, '.github/workflows/framework-regressions.yml'),
    'utf8',
  );
  const nightly = await readFile(path.join(repositoryRoot, '.github/workflows/nightly.yml'), 'utf8');

  assert.match(ci, /uses: \.\/\.github\/workflows\/framework-regressions\.yml/);
  assert.match(ci, /full: false/);
  assert.match(ci, /  build:\n[\s\S]*?runs-on: .*hosanna-member-ci.*ubuntu-latest/);
  assert.match(ci, /  web-performance:\n[\s\S]*?runs-on: .*hosanna-member-ci.*ubuntu-latest/);
  assert.doesNotMatch(nightly, /uses: \.\/\.github\/workflows\/framework-regressions\.yml/);
  const nightlyJobs = nightly.slice(nightly.indexOf('\njobs:\n') + '\njobs:\n'.length);
  assert.equal([...nightlyJobs.matchAll(/^  [a-z][a-z-]+:\s*$/gm)].length, 2);
  assert.match(regressionWorkflow, /runs-on: .*mac-studio.*macos-15-intel/);
  assert.match(regressionWorkflow, /npm run test:framework-regression-planner/);
  const browsers = await readFile(path.join(repositoryRoot, '.github/workflows/browser-journeys.yml'), 'utf8');
  assert.match(browsers, /node test\/rigs\/runner\/allocate-ci-ports\.mjs/);
  assert.equal([...regressionWorkflow.matchAll(/uses: actions\/checkout@v4/g)].length, 1);
  assert.match(regressionWorkflow, /materialize-runtime\.mjs --keep --github-env/);
  assert.match(nightly, /materialize-runtime\.mjs --keep --github-env/);
  for (const workflow of [regressionWorkflow, nightly]) {
    assert.doesNotMatch(workflow, /HSC_LICENSE_KEY|KEYGEN_/);
    assert.match(workflow, /npm --prefix rigs ci --no-audit --no-fund/);
  }
  assert.doesNotMatch(regressionWorkflow, /ci:project-actions/);
  assert.doesNotMatch(nightly, /npm cache clean/);
});

test('hst config retains performance selection but delegates framework regression planning', async () => {
  const config = JSON.parse(await readFile(path.join(repositoryRoot, 'hst.json'), 'utf8'));
  assert.equal(config.frameworkRegressionRules, undefined);
  assert.ok(Array.isArray(config.prScopeRules));
});

test('AGENTS documents the repository planner and parallel-safe shards', async () => {
  const source = await readFile(path.join(repositoryRoot, 'AGENTS.md'), 'utf8');
  assert.match(source, /Keep pull-request regression work change-scoped/);
  assert.match(source, /npm run regressions:plan/);
  assert.match(source, /scheduled or manually dispatched full validation/);
  assert.match(source, /shards cannot collide/);
});

test('the root unit suite leaves private journeys to their disposable host', async () => {
  const source = await readFile(path.join(repositoryRoot, 'vitest.config.ts'), 'utf8');
  assert.match(source, /['"]test\/rigs\/\*\*['"]/);
});
