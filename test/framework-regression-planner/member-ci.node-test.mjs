import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import broker from '../../.github/scripts/member-ci.cjs';

const repository = { id: 1, full_name: 'TantaWowa/hosanna-ui' };
const merge = 'a'.repeat(40);
const original = {
  state: 'open', number: 12, user: { login: 'author' }, merge_commit_sha: merge,
  head: { sha: 'head', repo: repository, ref: 'topic' }, base: { ref: 'main', sha: 'base', repo: repository },
  labels: [{ name: 'ci:fast' }],
};
const activity = { actor: { login: 'pusher' }, activity_type: 'push', after: 'head', ref: 'refs/heads/topic' };

const automation = { login: 'ops316', id: 359271984, type: 'User', permissions: { push: true } };

function fixture({ writer = automation, rerunner = 'rerunner', pr = original, member = () => true, parents = ['base', 'head'], push = activity,
  conclusion = 'success', matched = 'skipped', files = ['src/runtime.ts'], latest = pr } = {}) {
  const requests = [], output = {};
  let reads = 0;
  const github = {
    rest: {
      repos: { getCollaboratorPermissionLevel: async params => {
        assert.deepEqual(params, { owner: 'TantaWowa', repo: 'hosanna-ui', username: 'ops316' });
        return { data: { user: writer } };
      } },
      pulls: { get: async () => ({ data: ++reads === 1 ? pr : latest }), listFiles: 'files' },
      git: { getCommit: async () => ({ data: { parents: parents.map(sha => ({ sha })) } }) },
    },
    request: async (route, params) => {
      assert.equal(route, 'GET /repos/{owner}/{repo}/activity');
      assert.equal(params.ref, activity.ref);
      return { data: [push] };
    },
    paginate: async () => files.map(filename => ({ filename })),
  };
  const control = {
    rest: {
      orgs: { getMembershipForUser: async ({ username }) => {
        if (!member(username)) throw Object.assign(new Error('Not a member'), { status: 404 });
        return { data: { state: 'active' } };
      } },
      actions: { getWorkflowRun: async () => ({ data: { status: 'completed', conclusion } }) },
    },
    paginate: async () => [{ name: 'checks / Web performance', conclusion: 'success',
      steps: [{ name: 'Run matched project actions', conclusion: matched }] }],
    request: async (route, args) => {
      requests.push({ route, ...args });
      return { data: { workflow_run_id: 42, html_url: 'https://github.com/TantaWowa/hosanna-ui-private/actions/runs/42' } };
    },
  };
  const context = { payload: { action: 'synchronize', pull_request: original, repository, sender: { login: 'sender' } } };
  const core = { info() {}, setOutput(key, value) { output[key] = value; } };
  return { run: async () => {
    if (await broker.selectChecks(github, context)) {
      await broker.dispatch({ github, control, context, core, triggeringActor: rerunner });
    }
  }, requests, output, context };
}

test('member CI refuses forks, nonmembers, stale branches, unexpected merge parents and unrelated changes', async () => {
  for (const input of [
    ...['author', 'sender', 'pusher', 'rerunner'].map(excluded => ({ member: login => login !== excluded })),
    { pr: { ...original, head: { sha: 'head', repo: { id: 2 } } } },
    { pr: { ...original, head: { sha: 'new', repo: repository } } },
    { pr: { ...original, state: 'closed' } }, { pr: { ...original, base: { ...original.base, sha: 'other' } } },
    { parents: ['head', 'base'] }, { parents: ['other', 'head'] }, { parents: ['base', 'head', 'extra'] },
    { push: { ...activity, actor: undefined } }, { push: { ...activity, after: 'earlier' } },
    { push: { ...activity, ref: 'refs/heads/other' } }, { push: { ...activity, activity_type: 'branch_deletion' } },
    { files: ['docs/layout.md'] },
  ]) {
    const probe = fixture(input);
    await probe.run();
    assert.equal(probe.requests.length, 0, JSON.stringify(input));
  }
  const fork = fixture();
  fork.context.payload.pull_request = { ...original, head: { repo: { id: 2 } } };
  await fork.run();
  assert.equal(fork.requests.length, 0);
});

test('only the exact ops316 account with current write access can use the nonmember exception', async () => {
  const options = {
    pr: { ...original, user: automation }, push: { ...activity, actor: automation },
    member: () => false, rerunner: automation.login,
  };
  for (const [writer, sender, allowed] of [
    [automation, automation, true],
    [{ ...automation, id: 2 }, automation, false],
    [{ ...automation, permissions: { push: false } }, automation, false],
    [{ ...automation, login: 'someone' }, automation, false],
    [automation, { ...automation, id: 2 }, false],
    [automation, { login: 'another' }, false],
  ]) {
    const probe = fixture({ ...options, writer });
    probe.context.payload.sender = sender;
    await probe.run();
    assert.equal(probe.requests.length, Number(allowed));
  }
  const fork = fixture({ ...options });
  fork.context.payload.sender = automation;
  fork.context.payload.pull_request = { ...options.pr, head: { ...original.head, repo: { id: 2 } } };
  await fork.run();
  assert.equal(fork.requests.length, 0);
});

test('the private run binds every expensive suite to the merge, including package and website-only changes', async () => {
  for (const file of ['src/hosanna-ui/lib/ViewManager.ts', 'packages/tools/src/cli.ts', 'website/package.json', 'test/performance/runner/run-web.mjs']) {
    const probe = fixture({ files: [file], matched: 'success' });
    await probe.run();
    assert.equal(probe.requests.length, 1, file);
    assert.equal(probe.requests[0].repo, 'hosanna-ui-private');
    assert.equal(probe.requests[0].ref, 'main');
    assert.deepEqual(probe.requests[0].inputs, { pr: '12', head: 'head', base: 'base', merge, suite: 'all', fast: true });
    assert.equal(probe.output.receipt, merge + ' 42 review');
  }
});

test('a failed, cancelled, skipped, incomplete or superseded private run cannot issue a receipt', async () => {
  for (const input of [{ conclusion: 'failure' }, { conclusion: 'cancelled' }, { conclusion: 'skipped' },
    { matched: 'failure' }, { latest: { ...original, merge_commit_sha: 'changed' } }]) {
    const probe = fixture(input);
    await assert.rejects(probe.run());
    assert.equal(probe.output.receipt, undefined);
  }
});

test('hosted checks are replaced only by this merge and the latest successful trusted workflow attempt', async () => {
  const run = { id: 99, run_attempt: 3, path: '.github/workflows/member-ci-dispatch.yml',
    event: 'pull_request_target', head_sha: 'head', head_repository: repository, pull_requests: [],
    display_title: 'Member CI for PR 12 on base',
    status: 'completed', conclusion: 'success' };
  const check = async (overrides = {}, name = 'Studio result ' + merge + ' 42 normal', conclusion = 'success') => {
    const github = { rest: { actions: {
      listWorkflowRuns: async params => {
        assert.equal(params.event, 'pull_request_target');
        assert.equal(params.head_sha, 'head');
        return { data: { workflow_runs: [{ ...run, ...overrides }] } };
      },
      listJobsForWorkflowRunAttempt: async params => {
        assert.equal(params.attempt_number, 3);
        assert.equal(params.run_id, 99);
        return { data: { jobs: [{ name, conclusion }] } };
      },
    } } };
    return broker.waitForDedicated({ github, context: { payload: { pull_request: original, repository } },
      sha: merge, wait: async () => { throw new Error('No matching dispatch'); } });
  };
  assert.deepEqual(await check(), { url: 'https://github.com/TantaWowa/hosanna-ui-private/actions/runs/42', review: false });
  assert.equal((await check({}, 'Studio result ' + merge + ' 42 review')).review, true);
  assert.equal(await check({}, 'Studio result ', 'skipped'), undefined);
  await assert.rejects(check({}, 'Studio result ' + 'f'.repeat(40) + ' 42 normal'), /Invalid Studio/);
  await assert.rejects(check({ conclusion: 'failure' }), /dispatch failure/);
  await assert.rejects(check({ conclusion: 'cancelled' }), /dispatch cancelled/);
  for (const wrong of [{ event: 'pull_request' }, { path: '.github/workflows/other.yml' }, { head_repository: { id: 2 } },
    { head_sha: 'old' }, { display_title: 'Member CI for PR 11 on base' },
    { display_title: 'Member CI for PR 12 on previous' }]) await assert.rejects(check(wrong), /No matching dispatch/);
});

test('only trusted default-branch code can mint a dispatch token and attest to the result', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/member-ci-dispatch.yml', import.meta.url), 'utf8');
  assert.match(workflow, /pull_request_target:\s+branches: \[main\]/);
  assert.ok(workflow.includes('run-name: Member CI for PR ${{ github.event.pull_request.number }} on ${{ github.event.pull_request.base.sha }}'));
  const [scope, dispatch] = workflow.split('\n  dispatch:');
  assert.match(scope, /selectChecks/);
  assert.doesNotMatch(scope, /secrets\.|environment:|create-github-app-token/);
  assert.doesNotMatch(dispatch, /selectChecks|monorepo\.mjs/);
  assert.match(dispatch, /if: needs.scope.outputs.selected == 'true'/);
  assert.match(dispatch, /environment: member-ci-dispatch/);
  assert.match(dispatch, /TRIGGERING_ACTOR: \$\{\{ github.triggering_actor \}\}/);
  assert.match(workflow, /ref: \$\{\{ github.sha \}\}/);
  assert.match(workflow, /repositories: hosanna-ui-private/);
  assert.match(workflow, /name: Studio result \$\{\{ needs.dispatch.outputs.receipt \}\}/);
  assert.doesNotMatch(workflow, /self-hosted|head.sha|npm ci|statuses: write|pull-requests: write/);
});
