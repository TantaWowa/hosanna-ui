import assert from 'node:assert/strict';
import test from 'node:test';
import broker from '../../.github/scripts/member-browser-ci.cjs';

const publicRepo = { id: 1, full_name: 'TantaWowa/hosanna-ui' };
const original = {
  state: 'open', number: 12, user: { login: 'author' }, merge_commit_sha: 'merge',
  head: { sha: 'head', repo: publicRepo }, base: { ref: 'main', sha: 'base', repo: publicRepo },
};
function fixture({ pr = original, member = () => true, parents = ['base', 'head'],
  available = true, conclusion = 'success', select = () => true } = {}) {
  const statuses = [], requests = [], failures = [];
  const github = {
    rest: {
      pulls: { get: async () => ({ data: pr }), listFiles: 'files' },
      git: { getCommit: async () => ({ data: { parents: parents.map(sha => ({ sha })) } }) },
      repos: { createCommitStatus: async status => statuses.push(status) },
    }, paginate: async () => [{ filename: 'src/runtime.ts' }],
  };
  const control = {
    rest: {
      orgs: { getMembershipForUser: async ({ username }) => {
        if (!member(username)) throw Object.assign(new Error('Not a member'), { status: 404 });
        return { data: { state: 'active' } };
      } },
      actions: { listSelfHostedRunnersForOrg: 'runners', getWorkflowRun: async () => ({ data: { status: 'completed', conclusion } }) },
    },
    paginate: async () => [{ status: 'online', busy: !available, labels: [{ name: 'hosanna-member-ci' }] }],
    request: async (route, args) => {
      requests.push({ route, ...args });
      return { data: { workflow_run_id: 1, html_url: 'https://github.com/TantaWowa/hosanna-ui-private/actions/runs/1' } };
    },
  };
  const context = { payload: { action: 'synchronize', pull_request: original, repository: publicRepo, sender: { login: 'pusher' } } };
  return { run: () => broker.dispatch({ github, control, context, core: { setFailed: value => failures.push(value) }, select }),
    statuses, requests, failures, context };
}
test('private dispatch requires member author and sender, current origin, exact merge parents, work and capacity', async () => {
  for (const input of [
    { member: login => login !== 'author' }, { member: login => login !== 'pusher' },
    { pr: { ...original, head: { sha: 'head', repo: { id: 2 } } } },
    { pr: { ...original, head: { sha: 'new', repo: publicRepo } } },
    { parents: ['other', 'head'] }, { select: () => false }, { available: false },
  ]) {
    const probe = fixture(input);
    await probe.run();
    assert.equal(probe.requests.length, 0);
  }
  const fork = fixture();
  fork.context.payload.pull_request = { ...original, head: { repo: { id: 2 } } };
  await fork.run();
  assert.equal(fork.requests.length, 0);
});
test('private dispatch binds results to the merge revision and propagates a failing suite', async () => {
  for (const conclusion of ['success', 'failure']) {
    const probe = fixture({ conclusion });
    await probe.run();
    assert.deepEqual(probe.requests[0].inputs, { pr: '12', head: 'head', base: 'base', merge: 'merge' });
    assert.deepEqual(probe.statuses.map(({ sha, state }) => [sha, state]), [['merge', 'pending'], ['merge', conclusion]]);
    assert.equal(probe.failures.length, conclusion === 'failure' ? 1 : 0);
  }
});
test('only an authenticated private pass replaces hosted tests; a private failure stays red', async () => {
  const status = { context: 'Mac Studio browser tests / PR 12', creator: { login: 'github-actions[bot]' },
    target_url: 'https://github.com/TantaWowa/hosanna-ui-private/actions/runs/1' };
  async function check(state) {
    const listCommitStatusesForRef = Symbol('listCommitStatusesForRef');
    const github = {
      rest: { repos: { listCommitStatusesForRef } },
      paginate: async (method, params) => {
        assert.equal(method, listCommitStatusesForRef);
        assert.equal(params.ref, 'merge');
        return [
          { ...status, state: 'failure', creator: { login: 'other-user' } },
          { ...status, state },
          { ...status, state: 'pending' },
        ];
      },
    };
    return broker.waitForDedicated({ github, context: { payload: { pull_request: original } }, sha: 'merge' });
  }
  assert.equal(await check('success'), true);
  assert.equal(await check('error'), false);
  await assert.rejects(check('failure'), /Dedicated browser tests failed/);
});
