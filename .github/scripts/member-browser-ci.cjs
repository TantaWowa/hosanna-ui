const publicRepo = { owner: 'TantaWowa', repo: 'hosanna-ui' };
const privateRepo = { owner: 'TantaWowa', repo: 'hosanna-ui-private' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const statusName = pr => `Mac Studio browser tests / PR ${pr}`;

async function activeMember(client, login) {
  try {
    const { data } = await client.rest.orgs.getMembershipForUser({ org: publicRepo.owner, username: login });
    return data.state === 'active';
  } catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
}

function sameRevision(pr, expected) {
  return pr.state === 'open' && pr.base.ref === 'main' && pr.head.repo?.id === pr.base.repo.id &&
    pr.base.repo.full_name === 'TantaWowa/hosanna-ui' && pr.head.sha === expected.head &&
    pr.base.sha === expected.base && pr.merge_commit_sha === expected.merge;
}

async function dispatch({ github, control, context, core, select, wait = sleep }) {
  const event = context.payload;
  const original = event.pull_request;
  if (original.head.repo?.id !== event.repository.id || original.base.ref !== 'main') return;
  if (!['opened', 'synchronize'].includes(event.action)) return;
  // On synchronize the sender is the account that updated the PR, which can differ from its author.
  for (const login of new Set([original.user.login, event.sender.login])) {
    if (!await activeMember(control, login)) return;
  }
  const pull = { ...publicRepo, pull_number: original.number };
  const { data: pr } = await github.rest.pulls.get(pull);
  const revision = { head: original.head.sha, base: original.base.sha, merge: pr.merge_commit_sha };
  if (!revision.merge || !sameRevision(pr, revision)) return;
  const { data: commit } = await github.rest.git.getCommit({ ...publicRepo, commit_sha: revision.merge });
  if (commit.parents.length !== 2 || commit.parents[0].sha !== revision.base || commit.parents[1].sha !== revision.head) return;
  const files = await github.paginate(github.rest.pulls.listFiles, { ...pull, per_page: 100 });
  if (!select(files.flatMap(file => [file.filename, file.previous_filename].filter(Boolean)))) return;
  const runners = await control.paginate(control.rest.actions.listSelfHostedRunnersForOrg, { org: publicRepo.owner, per_page: 100 });
  if (!runners.some(r => r.status === 'online' && !r.busy && r.labels.some(l => l.name === 'hosanna-member-ci'))) return;

  const setStatus = (state, description, url) => github.rest.repos.createCommitStatus({
    ...publicRepo, sha: revision.merge, context: statusName(pr.number), state, description, target_url: url,
  });
  const { data: run } = await control.request('POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches', {
    ...privateRepo, workflow_id: 'member-browser-ci.yml', ref: 'main',
    inputs: { pr: String(pr.number), ...revision },
    headers: { 'X-GitHub-Api-Version': '2026-03-10' },
  });
  if (!run.workflow_run_id) throw new Error('Private dispatch did not return a run ID');
  const args = { ...privateRepo, run_id: run.workflow_run_id };
  const started = Date.now();
  try {
    await setStatus('pending', 'Mac Studio run dispatched', run.html_url);
    let running = false;
    while (Date.now() - started < 16 * 60_000) {
      const { data: current } = await control.rest.actions.getWorkflowRun(args);
      if (current.status === 'completed') {
        if (current.conclusion === 'success') await setStatus('success', 'Mac Studio browser tests passed', run.html_url);
        else if (current.conclusion === 'cancelled') await setStatus('error', 'Use hosted runners', run.html_url);
        else {
          await setStatus('failure', 'Mac Studio browser tests failed', run.html_url);
          core.setFailed(`Private browser CI: ${current.conclusion}`);
        }
        return;
      }
      if (!running) {
        const jobs = await control.paginate(control.rest.actions.listJobsForWorkflowRun, { ...args, per_page: 100 });
        running = jobs.some(job => job.runner_name && job.labels.includes('hosanna-member-ci'));
        if (!running && Date.now() - started > 90_000) break;
      }
      await wait(10_000);
    }
    await control.rest.actions.cancelWorkflowRun(args);
    if (running) {
      await setStatus('failure', 'Mac Studio browser tests exceeded the time budget', run.html_url);
      core.setFailed('Private browser CI exceeded the fast-lane time budget');
    } else await setStatus('error', 'Use hosted runners', run.html_url);
  } catch (error) {
    await setStatus('error', 'Use hosted runners', run.html_url);
    throw error;
  }
}

async function waitForDedicated({ github, context, sha, wait = sleep }) {
  const started = Date.now();
  let claimed = false;
  const jobContext = statusName(context.payload.pull_request.number);
  while (Date.now() - started < (claimed ? 17 * 60_000 : 30_000)) {
    const statuses = await github.paginate(github.rest.repos.listCommitStatusesForRef, { ...publicRepo, ref: sha, per_page: 100 });
    const status = statuses.find(s => s.context === jobContext && s.creator?.login === 'github-actions[bot]' &&
      s.target_url?.startsWith('https://github.com/TantaWowa/hosanna-ui-private/actions/runs/'));
    if (status?.state === 'success') return true;
    if (status?.state === 'failure') throw new Error(`Dedicated browser tests failed: ${status.target_url}`);
    if (status?.state === 'error') return false;
    claimed ||= status?.state === 'pending';
    await wait(claimed ? 10_000 : 3_000);
  }
  if (claimed) throw new Error('Dedicated browser run stopped reporting its result');
  return false;
}

module.exports = { activeMember, dispatch, sameRevision, waitForDedicated };
