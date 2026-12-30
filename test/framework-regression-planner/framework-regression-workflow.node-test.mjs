import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const workflow = (name) => readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8');

test('PR proof check gates builds and regressions without installing dependencies', async () => {
  const ci = await workflow('ci.yml');
  const gate = job(ci, 'proof-artifacts');
  assert.match(gate, /runs-on: ubuntu-latest/);
  assert.match(gate, /sparse-checkout:[\s\S]*scripts\/check-proof-artifacts\.py/);
  assert.match(gate, /path: candidate[\s\S]*working-directory: candidate\s+run: python3 -I \.\.\/scripts\/check-proof-artifacts\.py/);
  assert.doesNotMatch(gate, /npm ci|continue-on-error/);
  assert.match(gate, /actions: read/);
  assert.match(gate, /ref: \$\{\{ github.event.pull_request.base.sha \}\}/);
  assert.match(gate, /waitForDedicated/);
  assert.match(job(ci, 'hosted'), /needs: proof-artifacts\s+if: needs.proof-artifacts.outputs.studio == ''/);
  assert.match(job(ci, 'hosted'), /uses: \.\/\.github\/workflows\/pr-checks.yml/);
  assert.match(job(ci, 'hosted'), /source_sha: \$\{\{ github.sha \}\}/);
  assert.match(job(ci, 'hosted'), /base_sha: \$\{\{ github.event.pull_request.base.sha \}\}/);
  assert.doesNotMatch(ci, /self-hosted/);
});

function job(source, name) {
  const start = source.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `Missing job ${name}`);
  const body = source.slice(start + 1);
  const next = body.slice(1).search(/^  [\w-]+:\s*$/m);
  return next === -1 ? body : body.slice(0, next + 1);
}

function step(source, name) {
  const start = source.indexOf(`      - name: ${name}\n`);
  assert.notEqual(start, -1, `Missing step ${name}`);
  const next = source.indexOf('\n      - ', start);
  return source.slice(start, next === -1 ? undefined : next);
}

test('rig installation and SDK setup retain the candidate monorepo toolchain', async () => {
  for (const name of ['framework-regressions.yml', 'nightly.yml']) {
    const source = await workflow(name);
    const install = step(source, 'Install rig dependencies once');
    const candidateLink = 'node scripts/monorepo.mjs link-consumer "$PWD/rigs"';
    const firstLink = install.indexOf(candidateLink);
    const secondLink = install.indexOf(candidateLink, firstLink + candidateLink.length);
    const bootstrap = source.indexOf('npm run monorepo:bootstrap');
    assert.ok(bootstrap >= 0 && bootstrap < source.indexOf(install), name);
    assert.ok(install.indexOf('npm --prefix rigs ci') < firstLink, name);
    assert.ok(firstLink >= 0 && firstLink < install.indexOf('sdk:use-local'), name);
    assert.ok(secondLink > install.indexOf('sdk:use-local'), name);
  }
});

test('scope planning releases build, regressions and benchmarks in parallel', async () => {
  const ci = await workflow('pr-checks.yml');
  const jobs = ci.slice(ci.indexOf('\njobs:\n') + '\njobs:\n'.length);
  assert.deepEqual([...jobs.matchAll(/^  ([\w-]+):\s*$/gm)].map((match) => match[1]), [
    'scope', 'build', 'framework-regressions', 'web-performance', 'packages', 'website',
  ]);
  const build = job(ci, 'build');
  for (const command of ['test:strict-sdk-consumer', 'lint']) {
    assert.match(build, new RegExp(`run: npm run ${command}(?:\\n|$)`));
    assert.ok(build.indexOf(`run: npm run ${command}`) < build.indexOf('run: npm test'));
  }
  assert.doesNotMatch(build, /continue-on-error/);
  assert.equal([...build.matchAll(/uses: actions\/checkout/g)].length, 1);
  assert.equal([...build.matchAll(/npm ci /g)].length, 1);
  assert.match(build, /run: npm test/);
  const regressions = job(ci, 'framework-regressions');
  assert.match(regressions, /needs: scope/);
  assert.doesNotMatch(regressions, /^\s+secrets:/m);
  assert.doesNotMatch(regressions, /^    if:/m);
  assert.match(regressions, /selected: \$\{\{ needs\.scope\.outputs\.framework_regressions == 'true' \}\}/);
  assert.match(job(ci, 'web-performance'), /needs: scope/);
});

test('PR checks use remote caches only for public jobs', async () => {
  const ci = await workflow('pr-checks.yml');
  for (const name of ['build', 'web-performance']) {
    const source = job(ci, name);
    assert.match(source, /runs-on: .*ubuntu-latest/);
    assert.match(source, /cache: .*github.repository == 'TantaWowa\/hosanna-ui' && 'npm' \|\| ''/);
  }
  assert.doesNotMatch(job(ci, 'web-performance'), /concurrency:/);

  for (const name of ['framework-regressions.yml', 'nightly.yml', 'cache-warmup.yml']) {
    const source = await workflow(name);
    assert.match(source, /runs-on: .*self-hosted/);
    assert.doesNotMatch(source, /cache: ["']?npm/);
    assert.doesNotMatch(source, /uses: actions\/cache/);
    assert.doesNotMatch(source, /npm cache clean/);
    assert.match(source, /npm ci .*--cache ~\/\.npm/);
  }
  for (const name of ['release.yml']) {
    const source = await workflow(name);
    assert.match(source, /runs-on: ubuntu-latest/);
    assert.match(source, /cache: npm/);
  }
});

test('only the private dispatcher selects Studios across the entire PR job graph', async () => {
  for (const file of ['pr-checks', 'framework-regressions', 'browser-journeys', 'monorepo-ci', 'website-build']) {
    const source = await workflow(file + '.yml');
    const runners = [...source.matchAll(/^    runs-on: (.+)$/gm)];
    assert.ok(runners.length > 0, file);
    assert.doesNotMatch(source, /: write|secrets\.|secrets: inherit|pull_request_target/);
    for (const [, line] of runners) {
      const expression = line.match(/^\$\{\{ (.+) \}\}$/)[1];
      for (const repository of ['TantaWowa/hosanna-ui', 'contributor/fork', 'TantaWowa/hosanna-ui-private']) {
        const labels = Array.from(runInNewContext(expression, { github: { repository }, fromJSON: JSON.parse }));
        if (repository === 'TantaWowa/hosanna-ui-private') {
          assert.deepEqual(labels, ['self-hosted', 'mac-studio', 'hosanna-member-ci'], file);
        } else {
          assert.ok(labels.length === 1 && ['ubuntu-latest', 'macos-15-intel'].includes(labels[0]), file);
        }
      }
    }
    for (const checkout of source.split(/(?=^      - )/m).filter(step => step.startsWith('      - uses: actions/checkout'))) {
      assert.match(checkout, /repository: .*'TantaWowa\/hosanna-ui-private' && 'TantaWowa\/hosanna-ui'/);
      assert.match(checkout, /ref: .*inputs\.(source|head)_sha/);
      assert.match(checkout, /persist-credentials: false/);
    }
    assert.match(source, /allocate-ci-ports.mjs/, file);
  }
  const nightly = await workflow('nightly.yml');
  const warmup = await workflow('cache-warmup.yml');
  for (const privateRepo of [true, false]) {
    const github = { event: { repository: { private: privateRepo } } };
    const labels = nightly.match(/^    runs-on: \$\{\{ (.+) \}\}$/m)[1];
    assert.deepEqual(Array.from(runInNewContext(labels, { github, fromJSON: JSON.parse })),
      privateRepo ? ['self-hosted', 'mac-studio'] : ['macos-15-intel']);
    assert.equal(runInNewContext(warmup.match(/^    if: (.+)$/m)[1], { github }), privateRepo);
  }
  assert.doesNotMatch(nightly, /tmate|pull_request/);
  assert.match(warmup, /on:\n  workflow_dispatch:\n\njobs:/);
});

test('fork performance measurements skip writes for both selected and unselected benchmarks', async () => {
  const ci = await workflow('ci.yml');
  const performance = job(await workflow('pr-checks.yml'), 'web-performance');
  const review = job(ci, 'performance-review');
  assert.match(ci, /^permissions:\n  contents: read$/m);
  assert.doesNotMatch(performance, /: write|actions\/github-script/);
  assert.match(review, /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.match(review, /statuses: write/);
  const acknowledgment = await workflow('performance-review-acknowledgment.yml');
  const cleanup = await workflow('performance-review-label-cleanup.yml');
  const writes = review.split(/(?=^      - )/m).filter(s => s.includes('uses: actions/github-script@'));
  assert.equal(writes.length, 2);
  const repository = 'owner/repo';
  for (const headRepo of [repository, 'contributor/repo']) {
    const internal = headRepo === repository;
    const github = { repository, event: {
      pull_request: { head: { repo: { full_name: headRepo } } },
      workflow_run: { conclusion: 'success', head_repository: { full_name: headRepo } },
    } };
    const condition = review.split('    if: >-')[1].split('    env:')[0];
    for (const studio of ['', 'verified']) {
      const needs = { 'proof-artifacts': { result: 'success', outputs: { studio } }, hosted: { result: studio ? 'skipped' : 'success' } };
      const evaluate = () => runInNewContext(condition.replaceAll('needs.proof-artifacts', "needs['proof-artifacts']"), { github, needs, cancelled: () => false });
      assert.equal(evaluate(), internal);
      needs['proof-artifacts'].result = 'failure';
      assert.equal(evaluate(), false);
    }
    for (const source of [acknowledgment, cleanup]) {
      assert.equal(runInNewContext(source.match(/^    if: (.+)$/m)[1], { github }), internal);
    }
  }
  assert.match(cleanup, /item\.head\.repo\?\.id === context\.payload\.repository\.id/);
});

test('performance cleanup can remove a PR label with no other write access', async () => {
  const cleanup = job(await workflow('performance-review-label-cleanup.yml'), 'remove-reviewed-label');
  const permissions = cleanup.split('    permissions:\n')[1].split('    steps:')[0];
  assert.deepEqual(permissions.trim().split('\n').map(line => line.trim()).sort(), [
    'pull-requests: write',
    'statuses: read',
  ]);
});

test('performance cleanup acts only on the approved current head and tolerates an absent label', async () => {
  const cleanup = await workflow('performance-review-label-cleanup.yml');
  const script = step(cleanup, 'Verify acknowledgment status and remove label').split('          script: |\n')[1];
  const execute = runInNewContext(`(async (github, context, core) => {${script}})`);
  const context = { repo: { owner: 'owner', repo: 'repo' }, payload: { repository: { id: 1 }, workflow_run: { head_sha: 'current' } } };
  const pr = { number: 42, state: 'open', head: { sha: 'current', repo: { id: 1 } } };
  const approved = { context: 'Performance results reviewed', state: 'success', created_at: '2026-01-01T00:00:00Z' };
  const calls = [];
  async function run(request, statuses, errorStatus) {
    const github = {
      paginate: (list, options) => list(options),
      rest: {
        repos: {
          listPullRequestsAssociatedWithCommit: ({ commit_sha }) => {
            assert.equal(commit_sha, 'current');
            return [request];
          },
          listCommitStatusesForRef: ({ ref }) => {
            assert.equal(ref, 'current');
            return statuses;
          },
        },
        issues: {
          removeLabel: async ({ issue_number, name }) => {
            calls.push([issue_number, name]);
            if (errorStatus) throw Object.assign(new Error('Label removal failed'), { status: errorStatus });
          },
        },
      },
    };
    await execute(github, context, { info() {} });
  }
  await run({ ...pr, state: 'closed' }, [approved]);
  await run({ ...pr, head: { ...pr.head, sha: 'updated' } }, [approved]);
  await run({ ...pr, head: { ...pr.head, repo: { id: 2 } } }, [approved]);
  await run(pr, [{ ...approved, context: 'Unrelated' }]);
  for (const state of ['failure', 'pending']) {
    await run(pr, [approved, { ...approved, state, created_at: '2026-01-01T00:01:00Z' }]);
  }
  assert.deepEqual(calls, []);
  await run(pr, [approved]);
  await run(pr, [approved], 404);
  assert.deepEqual(calls, [[42, 'performance-review-required'], [42, 'performance-review-required']]);
  await assert.rejects(run(pr, [approved], 403), { status: 403 });
});

test('self-hosted regression jobs isolate writable compiler caches', async () => {
  const expected = 'HSC_CACHE_DIR: ${{ github.workspace }}/.hsc-cache-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.job }}';
  for (const name of ['framework-regressions.yml', 'nightly.yml']) {
    const source = await workflow(name);
    assert.ok(source.includes(expected), `${name} must isolate the compiler cache per job`);
    assert.doesNotMatch(source, /HSC_CACHE_DIR:\s*\$\{\{ runner\.temp \}\}/);
    assert.doesNotMatch(source, /HSC_CACHE_DIR:\s*\/tmp\/hsc-cache/);
  }
});

test('Web performance selection gates browser setup, benchmark execution, and stale result uploads', async () => {
  const source = job(await workflow('pr-checks.yml'), 'web-performance');
  assert.ok(source.indexOf('Select project actions') < source.indexOf('Select Web performance work'));
  const selection = step(source, 'Select Web performance work');
  assert.match(selection, /FULL_SUITE_MATCHED: \$\{\{ steps\.actions\.outputs\.matched \|\| 'false' \}\}/);
  assert.match(selection, /framework-regression-plan\.mjs --web-performance/);
  assert.match(selection, /--project-actions-matched="\$FULL_SUITE_MATCHED" --github-output/);
  for (const name of ['Install benchmark browser', 'Upload Web performance results']) {
    assert.match(step(source, name), /if: .*steps\.performance\.outputs\.matched == 'true'/, name);
  }
  assert.match(step(source, 'Run minimum Web performance comparison'), /if: steps\.performance\.outputs\.mode == 'minimum'/);
  assert.match(step(source, 'Run matched project actions'), /if: steps\.performance\.outputs\.mode == 'project-actions'/);
  const browserInstall = step(source, 'Install benchmark browser');
  assert.match(browserInstall, /PLAYWRIGHT_BROWSERS_PATH: \$\{\{ runner\.tool_cache \}\}\/playwright/);
  assert.match(browserInstall, /npx playwright install --with-deps --only-shell chromium/);
  assert.doesNotMatch(source, /Google Chrome\.app|PERF_BROWSER_EXECUTABLE_PATH|system_chrome/);
  const review = job(await workflow('ci.yml'), 'performance-review');
  assert.match(step(review, 'Mark performance acknowledgment as not required'), /if: env\.REVIEW != 'true'/);
  assert.match(step(review, 'Add full-suite PR review notice'), /if: env\.REVIEW == 'true'/);
  assert.match(step(source, 'Initialize performance summary'), /Web performance comparison skipped/);
});

test('root scope gates installs and checks while keeping stable job results and performance acknowledgments', async () => {
  const source = await workflow('pr-checks.yml');
  const build = job(source, 'build');
  const scope = step(job(source, 'scope'), 'Select validation scope before installation');
  assert.match(scope, /monorepo\.mjs plan --root/);
  assert.match(build, /needs: scope/);
  assert.doesNotMatch(build, /^    if:/m);
  for (const name of ['Install dependencies', 'Build and link the candidate monorepo toolchain', 'Run strict SDK consumer smoke test', 'Run linter', 'Run tests']) {
    assert.match(step(build, name), /if: needs\.scope\.outputs\.framework_build == 'true'/, name);
  }
  const performance = job(source, 'web-performance');
  assert.doesNotMatch(performance, /^    if:/m);
  for (const name of ['Install dependencies', 'Build and link the candidate monorepo toolchain', 'Select project actions']) {
    assert.match(step(performance, name), /if: needs\.scope\.outputs\.web_performance == 'true'/, name);
  }
  assert.doesNotMatch(step(performance, 'Select Web performance work'), /if:/);
  assert.match(job(await workflow('ci.yml'), 'performance-review'), /needs: \[proof-artifacts, hosted\]/);
  const regressions = await workflow('framework-regressions.yml');
  assert.match(regressions, /selected:[\s\S]*?type: boolean\n        default: true/);
  assert.match(job(regressions, 'run'), /if: inputs\.full \|\| inputs\.selected/);
});

test('nonrequired performance revisions replace old full-suite evidence and clear its label', async () => {
  const source = step(await workflow('ci.yml'), 'Mark performance acknowledgment as not required');
  const script = source.split('          script: |\n')[1].replace(/^            /gm, '');
  const execute = new (Object.getPrototypeOf(async function () {}).constructor)(
    'github', 'context', 'require', 'process', script,
  );
  const require = createRequire(import.meta.url);
  const { createStateMarker, parseStateMarker, evaluatePerformanceReview } = require('../../.github/scripts/performance-review-gate.cjs');
  for (const hasOldMarker of [true, false]) {
    const updates = [];
    const statuses = [];
    const labels = [];
    const github = {
      paginate: async () => hasOldMarker ? [{
        id: 17, user: { type: 'Bot' },
        body: `<!-- hosanna-collection-view-performance-review -->\n${createStateMarker({ sha: 'old', required: true })}`,
      }] : [],
      rest: {
        issues: {
          listComments: () => {},
          updateComment: async (value) => updates.push(value),
          removeLabel: async (value) => {
            labels.push(value);
            if (!hasOldMarker) throw Object.assign(new Error('No label'), { status: 404 });
          },
        },
        repos: { createCommitStatus: async (value) => statuses.push(value) },
      },
    };
    const context = {
      serverUrl: 'https://github.example', repo: { owner: 'owner', repo: 'repo' },
      issue: { number: 7 }, runId: 9, payload: { pull_request: { head: { sha: 'new' } } },
    };
    await execute(github, context, require, {
      env: { GITHUB_WORKSPACE: fileURLToPath(new URL('../..', import.meta.url)) },
    });
    assert.equal(updates.length, hasOldMarker ? 1 : 0);
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].sha, 'new');
    assert.equal(statuses[0].state, 'success');
    assert.equal(labels[0].name, 'performance-review-required');
    if (hasOldMarker) {
      const state = parseStateMarker(updates[0].body);
      assert.equal(state.required, false);
      assert.equal(state.sha, 'new');
      assert.equal(evaluatePerformanceReview({ state, headSha: 'new', timelineEvents: [], reviews: [] }).state, 'success');
    }
  }
});

test('PRs and nightly share browser sharding with distinct scopes', async () => {
  const [ci, nightly] = await Promise.all([workflow('pr-checks.yml'), workflow('nightly.yml')]);
  assert.match(ci, /uses: \.\/\.github\/workflows\/framework-regressions\.yml/);
  assert.match(ci, /full: false/);
  assert.match(ci, /base_sha: \$\{\{ inputs\.base_sha \}\}/);
  assert.doesNotMatch(nightly, /uses: \.\/\.github\/workflows\/framework-regressions\.yml/);
  const nightlyJobs = nightly.slice(nightly.indexOf('\njobs:\n') + '\njobs:\n'.length);
  assert.equal([...nightlyJobs.matchAll(/^  [a-z][a-z-]+:\s*$/gm)].length, 2);
  assert.match(job(nightly, 'browser-journeys'), /full: true/);
  const reusable = await workflow('framework-regressions.yml');
  assert.match(job(reusable, 'browser-journeys'), /full: \$\{\{ inputs.full \}\}/);
  assert.match(nightly, /^  build-test:\s*$/m);
  assert.match(nightly, /runs-on: .*mac-studio/);
});

test('the reusable workflow has one runner job with separate visible regression steps', async () => {
  const source = await workflow('framework-regressions.yml');
  const jobs = source.slice(source.indexOf('\njobs:\n') + '\njobs:\n'.length);
  assert.deepEqual([...jobs.matchAll(/^  ([a-z][a-z-]+):\s*$/gm)].map((match) => match[1]), ['browser-journeys', 'run']);
  assert.match(source, /runs-on: .*mac-studio/);
  for (const task of [
    'web-production-build',
    'roku-production-build',
    'roku-style-resolution',
    'collection-view-runtime-contracts',
    'fragment-constraint-performance',
  ]) {
    const id = task.replaceAll('-', '_');
    assert.match(source, new RegExp(`id: ${id}`), task);
    assert.match(source, new RegExp(`steps\\.regressions\\.outputs\\.${id} == 'true'`), task);
  }
  assert.equal([...source.matchAll(/uses: actions\/checkout@v4/g)].length, 1);
  assert.equal([...source.matchAll(/npm ci --no-audit --no-fund/g)].length, 1);
  assert.equal([...source.matchAll(/npm --prefix rigs ci --no-audit --no-fund/g)].length, 1);
  assert.match(source, /materialize-runtime\.mjs --keep --github-env/);
  assert.doesNotMatch(source, /--only-suite=browser-semantic-journeys/);
  assert.doesNotMatch(source, /name: Clean shared journey runtime/);
});

test('PR and nightly time the successful production build and report style failures', async () => {
  for (const name of ['framework-regressions.yml', 'nightly.yml']) {
    const source = await workflow(name);
    const benchmark = step(source, 'Roku recursive style performance');
    assert.match(benchmark, /steps\.roku_production_build\.outcome == 'success'/);
    assert.match(benchmark, /--only-suite=roku-style-resolution/);
    assert.match(source, /Roku recursive style performance=\$\{\{ steps\.roku_style_resolution\.outcome \}\}/);
    if (name === 'nightly.yml') {
      assert.match(benchmark, /--full/);
      assert.match(step(source, 'Verify regression evidence'), /roku-style-resolution/);
    } else {
      assert.doesNotMatch(benchmark, /continue-on-error/);
    }
  }
});

test('the reusable workflow validates change refs and preserves full execution depth', async () => {
  const source = await workflow('framework-regressions.yml');
  assert.match(source, /REGRESSION_FULL_ARG: \$\{\{ inputs\.full && '--full' \|\| '' \}\}/);
  assert.match(source, /-z "\$REGRESSION_BASE_SHA" \|\| -z "\$REGRESSION_HEAD_SHA"/);
  assert.match(source, /base_sha and head_sha are required when full is false/);
});

test('regression failures stay red and always upload verified evidence', async () => {
  const source = await workflow('framework-regressions.yml');
  assert.doesNotMatch(source, /continue-on-error:\s*true/);
  assert.match(source, /HS_REGRESSION_EVIDENCE_ROOT:.*framework-regression-evidence/);
  const nightly = await workflow('nightly.yml');
  for (const [workflowSource, condition] of [
    [source, "always() && steps.regressions.outputs.contract_suite_ids != ''"],
    [nightly, 'always()'],
  ]) {
    assert.match(step(workflowSource, 'Verify regression evidence'), /verify-framework-regression-evidence\.mjs/);
    const upload = step(workflowSource, 'Upload regression evidence');
    assert.ok(upload.split('\n').includes(`        if: ${condition}`));
    assert.match(upload, /uses: actions\/upload-artifact@v4/);
    assert.match(upload, /^          path: \$\{\{ env\.HS_REGRESSION_EVIDENCE_ROOT \}\}$/m);
    assert.match(upload, /if-no-files-found: error/);
    assert.match(upload, /^          retention-days: 14$/m);
  }
});

test('browser jobs allocate separate runners, keep one browser per shard, and verify their own evidence', async () => {
  const source = await workflow('browser-journeys.yml');
  const browser = job(source, 'browser');
  assert.match(browser, /matrix:[\s\S]*fromJSON\(needs.plan.outputs.shards\)/);
  assert.match(browser, /allocate-ci-ports.mjs "\$RUNNER_NAME"/);
  assert.match(browser, /--only-suite=browser-semantic-journeys --matrix-shard="\$SHARD"/);
  assert.match(browser, /HS_TEST_VIDEO: '1'/);
  assert.match(browser, /verify-framework-regression-evidence.mjs/);
  assert.match(browser, /name: browser-evidence-.*matrix.shard/);
  assert.match(browser, /if-no-files-found: error/);
});

test('nightly installs each independent dependency tree once and keeps tasks visible', async () => {
  const source = await workflow('nightly.yml');
  assert.equal([...source.matchAll(/npm ci --no-audit --no-fund/g)].length, 1);
  assert.equal([...source.matchAll(/npm --prefix rigs ci --no-audit --no-fund/g)].length, 1);
  assert.doesNotMatch(source, /npm cache clean/);
  assert.match(source, /materialize-runtime\.mjs --keep --github-env/);
  assert.match(source, /name: Report nightly failures/);
  assert.match(source, /name: Full browser journeys/);
  assert.match(source, /name: Roku production build/);
  assert.match(source, /name: Verify regression evidence/);
  assert.match(source, /name: Upload regression evidence/);
  assert.match(source, /Regression evidence=\$\{\{ steps\.regression_evidence\.outcome \}\}/);
  assert.doesNotMatch(source, /name: Clean shared journey runtime/);
});

test('npm source releases run framework tests once before publication', async () => {
  const source = await workflow('release.yml');
  assert.match(source, /Run framework tests[\s\S]*?run: npm test/);
  assert.doesNotMatch(source, /npm run test:sanity|npm run test:apple|npm run test:android/);
});

test('PR and nightly never provision or launch non-Roku devices', async () => {
  for (const name of ['framework-regressions.yml', 'nightly.yml']) {
    const source = await workflow(name);
    assert.doesNotMatch(source, /ios_native|tvos_native|android_phone_native|android_tv_native|android_auto_jvm|wear_os_jvm|sdk:init-hermes|device-reservations|device-deck/);
    assert.match(source, /only-suite=roku-production-build/);
    assert.doesNotMatch(source, /--only-suite=browser-semantic-journeys/);
  }
});
