const publicRepo = { owner: 'TantaWowa', repo: 'hosanna-ui' };
const privateRepo = { owner: 'TantaWowa', repo: 'hosanna-ui-private' };
const workflow = 'member-ci-dispatch.yml';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const budget = 50 * 60_000;

const automation = { login: 'ops316', id: 359271984 };

async function trustedUser(github, client, login) {
  if (!login) return false;
  try {
    if (login === automation.login) {
      const { data: { user } } = await github.rest.repos.getCollaboratorPermissionLevel({ ...publicRepo, username: login });
      return user?.login === automation.login && user.id === automation.id && user.type === 'User' && user.permissions?.push === true;
    }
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

async function selectChecks(github, context) {
  const { createPlan, createRootValidationPlan } = await import('../../scripts/monorepo.mjs');
  const changes = await github.paginate(github.rest.pulls.listFiles, {
    ...publicRepo, pull_number: context.payload.pull_request.number, per_page: 100,
  });
  const files = changes.flatMap(file => [file.filename, file.previous_filename].filter(Boolean));
  const plan = createPlan(files);
  return plan.packages || plan.website || (await createRootValidationPlan(files)).framework_build;
}

async function dispatch({ github, control, context, core, triggeringActor, wait = sleep }) {
  const event = context.payload;
  const original = event.pull_request;
  if (original.head.repo?.id !== event.repository.id || original.base.ref !== 'main') return;
  if (!['opened', 'synchronize', 'reopened'].includes(event.action)) return;
  const pull = { ...publicRepo, pull_number: original.number };
  const { data: pr } = await github.rest.pulls.get(pull);
  const revision = { head: original.head.sha, base: original.base.sha, merge: pr.merge_commit_sha };
  if (!revision.merge || !sameRevision(pr, revision)) return;
  const ref = 'refs/heads/' + pr.head.ref;
  const { data: [activity] } = await github.request('GET /repos/{owner}/{repo}/activity', {
    ...publicRepo, ref, direction: 'desc', per_page: 1,
  });
  if (activity?.ref !== ref || activity.after !== revision.head ||
      !['push', 'force_push', 'branch_creation'].includes(activity.activity_type)) return;
  const participants = [pr.user, event.sender, activity.actor];
  if (participants.some(user => user?.login === automation.login && user.id !== automation.id)) return;
  for (const login of new Set([...participants.map(user => user?.login), triggeringActor])) {
    if (!await trustedUser(github, control, login)) return;
  }
  const { data: commit } = await github.rest.git.getCommit({ ...publicRepo, commit_sha: revision.merge });
  if (commit.parents.length !== 2 || commit.parents[0].sha !== revision.base || commit.parents[1].sha !== revision.head) return;
  const { data: run } = await control.request('POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches', {
    ...privateRepo, workflow_id: 'member-browser-ci.yml', ref: 'main',
    inputs: { pr: String(pr.number), ...revision, suite: 'all', fast: pr.labels.some(label => label.name === 'ci:fast') },
    headers: { 'X-GitHub-Api-Version': '2026-03-10' },
  });
  if (!Number.isSafeInteger(run.workflow_run_id)) throw new Error('Private dispatch did not return a run ID');
  const args = { ...privateRepo, run_id: run.workflow_run_id };
  core.info('Studio checks: ' + run.html_url);
  const started = Date.now();
  while (Date.now() - started < budget) {
    const { data: current } = await control.rest.actions.getWorkflowRun(args);
    if (current.status === 'completed') {
      if (current.conclusion !== 'success') throw new Error('Studio checks ' + current.conclusion + ': ' + run.html_url);
      const jobs = await control.paginate(control.rest.actions.listJobsForWorkflowRun, { ...args, per_page: 100 });
      const performance = jobs.find(job => job.name.endsWith('/ Web performance'));
      if (performance?.conclusion !== 'success') throw new Error('Missing successful Web performance selection');
      const matched = performance.steps.find(step => step.name === 'Run matched project actions');
      if (!['success', 'skipped'].includes(matched?.conclusion)) throw new Error('Missing performance review decision');
      const { data: latest } = await github.rest.pulls.get(pull);
      if (!sameRevision(latest, revision)) throw new Error('PR changed during Studio checks');
      core.setOutput('receipt', [revision.merge, args.run_id, matched.conclusion === 'success' ? 'review' : 'normal'].join(' '));
      return;
    }
    await wait(15_000);
  }
  await control.rest.actions.cancelWorkflowRun(args);
  throw new Error('Studio checks timed out: ' + run.html_url);
}

async function waitForDedicated({ github, context, sha, wait = sleep }) {
  const { pull_request: pr, repository } = context.payload;
  if (pr.head.repo?.id !== repository.id || pr.base.ref !== 'main') return;
  const started = Date.now();
  let claimed = false;
  while (Date.now() - started < (claimed ? budget + 180_000 : 90_000)) {
    const { data } = await github.rest.actions.listWorkflowRuns({
      ...publicRepo, workflow_id: workflow, event: 'pull_request_target', head_sha: pr.head.sha, per_page: 100,
    });
    const run = data.workflow_runs.find(item =>
      item.path === '.github/workflows/' + workflow && item.event === 'pull_request_target' &&
      item.head_sha === pr.head.sha && item.head_repository?.id === repository.id &&
      item.display_title === 'Member CI for PR ' + pr.number + ' on ' + pr.base.sha);
    if (run?.status === 'completed') {
      if (run.conclusion !== 'success') throw new Error('Studio dispatch ' + run.conclusion + ': ' + run.html_url);
      const { data: attempt } = await github.rest.actions.listJobsForWorkflowRunAttempt({
        ...publicRepo, run_id: run.id, attempt_number: run.run_attempt,
      });
      const receipt = attempt.jobs.find(job => job.name.startsWith('Studio result '));
      if (!receipt || receipt.conclusion === 'skipped') return;
      const result = /^Studio result ([a-f0-9]{40}) ([1-9][0-9]*) (review|normal)$/.exec(receipt.name);
      if (receipt.conclusion !== 'success' || !result || result[1] !== sha) throw new Error('Invalid Studio result');
      return { url: 'https://github.com/TantaWowa/hosanna-ui-private/actions/runs/' + result[2], review: result[3] === 'review' };
    }
    claimed ||= Boolean(run);
    await wait(claimed ? 15_000 : 5_000);
  }
  if (claimed) throw new Error('Studio dispatch stopped reporting its result');
}

module.exports = { dispatch, selectChecks, waitForDedicated };
