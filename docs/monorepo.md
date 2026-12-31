# Monorepo development

The public documentation site lives in `website/` with its own package and
lockfile. Its scoped CI and GitHub Pages deployment are separate from package
releases. See [website development](website.md) and
[publishing access](publishing-access.md).

The framework stays at root `src/`, including its Roku bridge and browser
emulation of Roku. Imports live in
`packages/tools`, `packages/eslint-plugin`, `packages/supported-apis`,
`extensions/vscode`, and `extensions/browser`. `monorepo.json` records each
package identity, original repository and exact source commit. The import uses
committed snapshots; original history remains in the source repositories.

The first-party `packages/solid` npm package contains the public declarations
and `hosannaSolid.bindings` for the hosted runtime in `src/hosanna-solid`.
The `solid` check validates the exports against both the workspace and the
installed UI SDK. Its tarball contains declaration files, package metadata,
the README and Apache license. Tools CI installs this tarball alongside the
candidate Tools and ESLint plugin in a fresh starter, restores the lockfile
and compiles the same screen for BrightScript and Hermes.

The five starter projects live in root `templates/` and are bundled into the
Hosanna Tools npm package during its build. See [starter maintenance](../templates/README.md).
Template changes select tools checks and fresh-project validation.

The compiler source stays in `hosanna-transpiler`. Its executable
packages are published through npm as `@tantawowa/hsc`, with separate OS/CPU
packages. Check the license shipped with the installed release.
Compiler installation and release discovery in `packages/tools` use npm without
license keys. The compiler keeps its own release workflow and supported-APIs
dependency. The framework source SDK is published to npm as `@tantawowa/hosanna-ui`.
Applications declare it in `package.json` and run `hst sdk:install` to create
their compatibility links. See [npm migration](npm-migration.md).

## Install and validate

Packages retain separate lockfiles and dependency installations. This preserves
their existing TypeScript, ESLint and test-runner versions without hoisting them
into the framework's dependency tree.

```sh
npm ci
npm run monorepo:bootstrap
npm run generate
npm run lint
npm test

# All five imported projects, including the extensions:
npm run monorepo:install
npm run monorepo:check
npm run monorepo:pack
npm run test:monorepo

# Work on one package:
node scripts/monorepo.mjs prepare browser
node scripts/monorepo.mjs check browser
node scripts/monorepo.mjs pack browser
```

Bootstrap builds supported APIs, links them into lint, builds lint and tools,
then installs the built tools tarball into root `node_modules` and links the
candidate linter. Application hosts use the same tarball installation so tools
shares the host's Vitest peer runtime and types. Temporary archives are unique
per installation and removed afterward. These installations and links affect
only installed dependencies, not manifests or locks. npm still reads the host
lockfile so unrelated dependencies keep their pinned versions. Run root `npm ci` to
restore published dependencies. Standalone package checks use their declared
published dependencies with `install`; `prepare` also builds and links imported
dependencies. Package CI uses `prepare` so metadata changes reach the lint tests
and lint changes reach tools checks. Release previews use declared published
dependencies to verify the package can be distributed independently.

Framework CI uses bootstrap before validation. Package CI selects changed
packages and their affected consumers, with independent jobs and a stable
aggregate result. Package docs and tests validate their owner without running
dependent package suites. Root CI plans before installing dependencies.
Isolated extensions, docs and package tests skip framework installation and tests.
[Member PR routing](publishing-access.md#pull-request-runner-access) runs selected
checks on private Mac Studios and keeps external PRs on GitHub-hosted runners.
Lint/API production changes retain framework checks. Tools runtime changes select
their relevant Roku/browser regressions. Performance setup runs only when the
existing Web planner or configured HST project rules select it, and skipped
revisions still clear any previous performance-review requirement. The framework
test runner excludes package/extension tests because each owns its test runtime.
Changes to release orchestration also run the real release previews in CI and
upload the resulting archives, without registry or store publication.

Packed artifacts go to ignored `artifacts/monorepo-packages/<id>/`. The framework
npm SDK uses the explicit source allowlist in `distribution/manifest.json` and
excludes packages, extensions, rigs and monorepo orchestration. It retains the
existing framework source layout for `hst` consumers.

## Releases

Root `release.yml` publishes the framework npm source SDK. Its version remains
owned by root `package.json`; that manifest stays private and publication uses
a staged consumer manifest. See [framework releases](../RELEASE.md).
Imported projects use `monorepo-release.yml` and package-prefixed tags such as
`tools/v4.1.0` and `browser/v1.8.0`. Versions remain independent, and npm package
names and extension identities stay unchanged.

Run a local release preview without publishing:

```sh
npm run release:package -- tools current --dry-run
npm run release:package -- solid current --dry-run
npm run release:package -- browser minor --dry-run
```

Use `current` for a stable version already committed in the package manifest,
including the npm-only major-version cutover. It publishes the approved revision
without a second version bump or bookkeeping PR. The registry and tag checks
reject a version that has already shipped.

An increment preview validates and packages the proposed version, then restores
version files. The workflow also defaults to preview. Actual publication requires the
trusted main revision, a clean checkout and the `monorepo-release` environment.
For version increments, the version commit and package tag are created atomically on a new
`release/<id>/v<version>` branch. The validated artifact is published from that
commit, and a pull request brings the version update back to `main`. This respects
the repository's pull-request requirements; the release does not push to `main`
or merge its own bookkeeping PR. Review and merge that PR before releasing the
same package again. If GitHub shows **Approve workflows to run** on the bot's PR,
approve the pending CI before reviewing and merging. All imported-package
releases share one concurrency group.

### Recover an interrupted npm upload

The supported APIs, ESLint, Tools and Solid jobs check their npm trusted publisher before
creating tags. If an upload still fails after tagging, keep the original tag,
release branch, GitHub release and Actions artifact. Check npm first. When the
exact version is already published, verify its integrity and finish only the
bookkeeping PR.

For a missing version, compare the retained tarball with the GitHub release
asset, review its SHA256, and resolve the upload failure. For a patch or minor
increment, dispatch `monorepo-release.yml` on `main` with the original package
and bump, the current approved `source_sha`, the failed `recovery_run_id` and
the tarball's `artifact_sha256`. Preview with `publish=false`. After verification,
use the same inputs with `publish=true` and approve the protected run.

Recovery checks the original workflow and its source, version-only commit,
tag, branch, release asset and retained tarball. It refuses a duplicate or
backwards release. It publishes the original bytes without rebuilding or
retagging. After confirming the npm version and integrity, open or reuse the
version-update PR from the existing `release/<id>/v<version>` branch.

Before activating imported-package publication, configure npm trusted publishers
for `TantaWowa/hosanna-ui`, `monorepo-release.yml`, environment `monorepo-release`.
The framework package uses `release.yml` in the same environment.
Enable the publisher's `npm publish` permission. Add it when ready for the first
real release: [npm requires a successful first publish within two days](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry).
Restrict that environment to deployments from the `main` branch.
Keep old publishers available until the cutover is verified. VS Code publication
requires `VSCE_PAT`; browser publication requires a complete Chrome or Edge
credential set in that environment. These are external settings, and local tests
or dry runs cannot verify them. Existing registry/store packages are not deprecated.

If Chrome succeeded but Edge stopped before submission, use the reviewed
`edge-release-recovery.yml` workflow on `main`. It shares the release environment
and global concurrency group. Supply the existing `browser/vX.Y.Z` tag, its exact
release commit, and the approved ZIP SHA256. Recovery checks both the tag and
`release/browser/vX.Y.Z` branch, downloads the original GitHub release ZIP, and
verifies its hash, size and manifest version before calling only the Edge
publisher. It does not rebuild, bump versions, change refs or invoke Chrome.

For a download-and-verify preview without store publication:

```sh
node scripts/edge-release-recovery.mjs browser/vX.Y.Z <release-commit> <artifact-sha256>
```

The workflow retains the ZIP and `receipt.json` under `artifacts/edge-recovery/`
on success or failure. `edge-submission-confirmed` means Edge accepted the
submission operation; store certification can still be pending. An unconfirmed
result may already have submitted the version: inspect Edge before retrying.
Re-uploading the same ZIP is appropriate only when the earlier attempt is known
to have stopped before submission. After confirmation, create or finish the
existing release branch's version-update PR separately.

Recovery changes select browser package checks and their focused contracts.
Unrelated changes skip the recovery contracts and do not allocate release jobs.

The framework SDK uses Apache-2.0. The compiler stays in its separate
repository. npm publication and repository visibility are separate operations;
use the staged SDK package for consumer releases.
