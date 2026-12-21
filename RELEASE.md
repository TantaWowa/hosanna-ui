# Releasing Hosanna UI

Hosanna UI 2.x publishes the source SDK as `@tantawowa/hosanna-ui` on npm.
The framework stays at root `src/`. The root package stays private so publishing
requires the staged SDK artifact rather than the entire monorepo.

The compiler installs from npm without a license key. Its native packages
have a separate release workflow and carry their own license terms.
Framework releases do not publish compiler packages.

## Preview a framework release

Install and bootstrap the checkout first:

```sh
npm ci
npm run monorepo:bootstrap
npm test
npm run release -- current --dry-run
```

`current` previews the stable version already recorded in `package.json`. Use
`patch`, `minor`, or `major` to preview an increment. A preview generates source
metadata, lints, packs the candidate version, installs the tarball in a clean
consumer, and verifies linking, generation, strict TypeScript compilation,
`npm ci`, and link repair. It does not change tracked versions or publish.

The artifact is `dist/source/tantawowa-hosanna-ui-<version>.tgz`. Its source
allowlist is `distribution/manifest.json`. Packaging writes a consumer manifest
with runtime and compile-time dependencies from
`hosanna-consumer-dependencies.json`. Repository tools, rigs, tests and private
configuration stay out of the SDK. The package includes the Apache-2.0 license and NOTICE.

You can also package and inspect the current checkout directly:

```sh
npm run package:source
npm run test:strict-sdk-consumer -- --artifact "dist/source/tantawowa-hosanna-ui-$(node -p 'require("./package.json").version').tgz"
```

## Publish a framework release

Dispatch **Framework npm release** through `.github/workflows/release.yml` on
`main`. Supply the exact approved target-branch SHA. For a routine release,
dispatch **Release** (`release-dispatch.yml`) and choose `patch`, `minor`, or `major`.
It resolves the current `main` SHA and dispatches the framework workflow.

The workflow checks that the source is the selected branch's current tip and
that the version tag and GitHub release do not exist. It bootstraps the candidate
toolchain and runs framework tests. The release script validates the npm
artifact before tagging and publishing it.
The resulting bookkeeping pull request must pass the normal review and merge
requirements. The workflow does not merge it automatically.

Configure the [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `@tantawowa/hosanna-ui` with repository `TantaWowa/hosanna-ui`, workflow `release.yml`, environment `monorepo-release` and npm publish permission.

The workflow grants `id-token: write` for npm authentication. Its Node version
includes an npm CLI with trusted-publishing support. Imported npm
packages and `@tantawowa/hosanna-solid` use their own publishers bound to
`monorepo-release.yml` and the same environment. For a coordinated Solid
update, publish the compatible UI SDK first, followed by ESLint, Tools and
Solid. Check the shipped app pins and repeat the [clean install and runtime
journey](test/solid-consumer/README.md) before deploying the public guides.

For a maintenance patch, dispatch **Release Maintenance Patch** with the exact
tip of a `release/*` branch and the expected version. npm framework publication
requires the 2.x package layout or later. The existing previous-tag ancestry
checks still apply to maintenance releases. A maintenance patch such as 2.0.1
publishes under `maintenance-2.0`, preserving `latest` when main has already
shipped 2.1.0. Exact duplicate versions and backwards updates within the same
maintenance line are rejected.

Legacy 1.42 patches use the private maintenance repository and its release instructions.

## Imported packages

Tools, ESLint, supported APIs and extensions keep independent versions. Preview
or release them through the coordinator described in [monorepo development](docs/monorepo.md).
`current` releases their already-committed stable version without an extra bump.
The coordinator rejects an existing version, validates the package, tags the
approved revision, and publishes the exact artifact. No version bookkeeping PR
is needed for `current`; increments retain the existing version-update PR flow.

## Recover a failed publication

Check the tag, GitHub release and npm version before retrying. An npm request
can succeed even when its response is lost. Keep the validated `.tgz` from the
workflow artifacts and use the existing tag if publication already happened.
Do not change the bytes of a published version or automatically remove it.

For a failed main-branch framework release that already pushed its version tag,
dispatch **Framework npm release** on `main` with the original `bump`,
`source_sha`, release mode `main`, target branch `main`, and the stable version
in `expected_version`. Set `recovery_run_id` to the failed run's ID and
`artifact_sha256` to the reviewed SHA256 of its retained SDK `.tgz`.

Recovery verifies the original workflow, source, artifact digest and existing
tag/branch before publishing. It uses the retained tarball without rebuilding
or retagging. If npm already has the version, recovery requires identical bytes
and skips publication. It then creates the release notes and bookkeeping PR.
Recovery currently supports main releases; maintenance recovery requires a
separate review. The workflow checks npm's trusted-publisher exchange explicitly
so an authentication failure is reported before a new version tag is created.

Framework Git/Keygen downloads and their scheduled publisher have been retired.
Applications upgrade through npm and run `hst sdk:install` to repair their SDK
links. See [npm migration](docs/npm-migration.md) for application changes.
