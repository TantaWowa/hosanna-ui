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

## Runner access before public pull requests

The public repository uses standard GitHub-hosted runners. Keep its
repository-level runner list empty and its runner groups private. The public
repository's trusted default-branch workflow can dispatch same-repository
member PR browser tests to `TantaWowa/hosanna-ui-private`. Both the PR author
and the account that opens or updates it must be active TantaWowa members.
The private workflow validates the PR number, head, base and merge parents
before starting a Mac Studio. The protected dispatch job reads only trusted
default-branch code. [GitHub runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access)

Install the private Member CI GitHub App on `hosanna-ui-private` only. Its
repository Actions permission is write. Its organization members and self-hosted
runner permissions are read. On the public repo, restrict the
`member-ci-dispatch` environment to the `main` branch. Store the App ID in
its `MEMBER_CI_APP_ID` variable and its key in the `MEMBER_CI_APP_KEY` secret.
Set the private repo's `MEMBER_CI_APP_LOGIN` variable to the App's bot login.
Enable the public repo's `MEMBER_CI_ENABLED=true` after both workflows are on
`main` and the private runner group has online `hosanna-member-ci` runners.

Forks and nonmembers use hosted browser shards. Hosted shards also take over
when the private dispatch is disabled or no Mac can start the work. A private
test failure fails the PR browser check. Each shard verifies and uploads its
own evidence.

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
