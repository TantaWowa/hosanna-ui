# Publishing access

The GitHub team [Hosanna release maintainers](https://github.com/orgs/TantaWowa/teams/hosanna-release-maintainers)
owns release workflows, publishing scripts and their access configuration.
The initial member is `georgejecook`, with the team maintainer role. The team
has write access to `TantaWowa/hosanna-ui`; ordinary contributor access does
not add someone to this team.

## Publishing configuration

- Framework npm publication uses `release.yml` and `monorepo-release`.
- Tooling and extension publication uses `monorepo-release.yml` and
  `monorepo-release`. Edge recovery uses the same environment.
- Website publication uses `website.yml` and `github-pages`.
- Restrict deployment branches for both environments to `main`.
- Configure the npm trusted publisher for each package. Store extension publishing credentials in `monorepo-release`.
- Pages deploys with the GitHub job token and OIDC.

Verify protection rules in the public repository after cutover. CODEOWNERS and team membership identify release owners. The environment rules control approval of the publishing jobs.

## Pull request runner access

Keep the public repository's runner list empty and its runner groups private.
For pull requests to `main`, the public `member-ci-dispatch.yml` workflow runs
only default-branch code. It verifies active TantaWowa membership for the PR
author, event sender, latest branch pusher and any person rerunning the workflow.
The sole outside collaborator exception is `ops316` (GitHub ID `359271984`),
which must still have write access. Forks are always excluded.
The branch activity must match the current head. The dispatcher verifies the
open PR, source repository, base, head and both parents of the merge commit.

The Member CI App dispatches selected work to `hosanna-ui-private`. Its
`member-browser-ci.yml` workflow validates the caller and exact revision
before calling a pinned copy of `pr-checks.yml`. The private jobs use
`self-hosted`, `mac-studio` and `hosanna-member-ci` for all work, including
validation, planning, framework build and tests, scoped regressions, browser
shards, Web performance, affected packages and website validation. Each
checkout uses the public merge commit. Only the public workflow updates
performance review status. Pages deployment stays on the public main branch.

Forks, other nonmembers, changes with no expensive work and disabled dispatch use
standard GitHub-hosted runners in the public repository. Busy Studios queue.
The required proof check looks up the trusted dispatcher for the same PR,
base and head. Only its successful result for the exact merge SHA can replace
hosted checks. A failed, cancelled or timed-out dispatch fails the check.
Follow the Studio link in the job summary for reports and artifacts. To retry,
rerun the public dispatcher first, then the public CI workflow.

Install the Member CI App only on `hosanna-ui-private` with repository Actions
write and organization members read. Restrict the public `member-ci-dispatch`
environment to `main`. Store the App ID in `MEMBER_CI_APP_ID` and its key in
the `MEMBER_CI_APP_KEY` environment secret. Set the private repository's
`MEMBER_CI_APP_LOGIN` variable to its bot login. Enable `MEMBER_CI_ENABLED=true`
on the public repository after the private receiver and public workflow are
ready. Set it to false to return new PR runs to standard hosted runners.

When updating the reusable checks, pin both private workflow calls to the
reviewed public commit. Deploy the private receiver before enabling the new
dispatcher. It also accepts the previous browser-only request during rollout.
Verify a member run on a Studio, an outside contribution on GitHub and a
failed check before relying on a changed dispatch policy. Runner access is
separate from workflow routing. Limit private repository write access to
trusted maintainers and keep untrusted changes on hosted runners.
[GitHub runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access)

From an account with runner-administration read access, confirm both counts
are zero for the new public repository before accepting pull requests.

```sh
gh api repos/TantaWowa/hosanna-ui/actions/runners --jq .total_count
gh api 'orgs/TantaWowa/actions/runner-groups?visible_to_repository=hosanna-ui' --jq .total_count
```

Fork CI publishes benchmark results to the workflow summary and artifacts.
Same-repository pull requests also receive the performance status, comment
and label. Keep fork tokens read-only.

## Configure public release approvals

In repository **Settings → Environments**, update both `monorepo-release` and
`github-pages`:

1. Enable **Required reviewers** and select
   `TantaWowa/hosanna-release-maintainers`.
2. Retain the deployment branch restriction to `main`, with no tag rule.
3. Disable administrator bypass of the environment protection rules.
4. Leave **Prevent self-review** disabled while the team has one maintainer.
   Enable it only when a second-person approval process is intended and
   another maintainer is available.

One listed reviewer can approve a waiting deployment. Writers can request
publication, but the protected job cannot run until approved. GitHub documents
the plan requirements and review behavior in
[Reviewing deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments).

The CODEOWNERS file identifies the release owners. Require code-owner review
in the `main` ruleset when the team has enough maintainers to review each
other's pull requests. Protect CODEOWNERS itself and review administrator
bypass rules when enabling that policy. A sole author cannot approve their own
pull request.

Keep npm package write access limited to designated release maintainers and
owners. After verifying trusted publication, use npm's **Require two-factor
authentication and disallow tokens** package setting and revoke unused
publishing tokens. This controls direct npm publication, which GitHub
environment approval does not cover. See
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) and
[npm team access](https://docs.npmjs.com/managing-team-access-to-organization-packages/).

After activation, verify both a permitted release and a request that remains
waiting for approval. Do not mark the gates active merely because the team or
CODEOWNERS file exists.

## Verify framework npm trust

Dispatch the framework workflow with `preflight_only=true` on the main revision
you intend to verify. The existing release inputs are required by the workflow.

```sh
repo=TantaWowa/hosanna-ui
sha=$(gh api "repos/$repo/commits/main" --jq .sha)
gh workflow run release.yml --repo "$repo" --ref main \
  -f preflight_only=true -f source_sha="$sha" \
  -f bump=current -f release_mode=main -f target_branch=main
```

Check the run's commit before approving the `monorepo-release` environment.
The preflight job exchanges the GitHub identity token for a short-lived npm
credential and discards it. A successful run records HTTP 201 for the framework
package and skips the release and recovery jobs.
