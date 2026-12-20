---
id: workflow-local-toolchain
title: Try unreleased Hosanna features
description: Build matching framework, Tools and ESLint packages from one checkout and install them in a fresh Roku app starter.
---

# Try unreleased Hosanna features

Use a local build to try [hosted Solid screens](./solid.md),
[the input-driven clock](./roku-runtimes.md) or [Roku Hermes](./roku-hermes.md).
UI 2.6.4 on npm includes the Solid host. Published Tools 5.3.2 lacks
hosted generation and Hermes staging. A local build can carry the same
version number as a release. To add the optional
[Hosanna SolidJS extensions](./solid-install.md), build these packages
first and install the fourth archive from the same checkout.

To run an existing Roku SDK Solid app on its own, go straight to the
[standalone build](./solid-standalone.md). For a released starter, follow
[Getting started](./environment-setup-getting-started.md).

## Build matching packages

Start in the root of a clean Hosanna UI checkout containing the features
you want. Use Node 24.17.0 or later in the 24.x line. Run the commands in
one shell so `repo` and `proof` stay available.

```bash
repo="$PWD"
proof="$(mktemp -d)"
mkdir "$proof/packs" "$proof/scaffold"
(
  set -e
  npm ci
  GITHUB_SHA="$(git rev-parse HEAD)" npm run monorepo:bootstrap
  node scripts/monorepo.mjs pack tools
  node scripts/monorepo.mjs pack eslint-plugin
  cp artifacts/monorepo-packages/tools/*.tgz "$proof/packs/"
  cp artifacts/monorepo-packages/eslint-plugin/*.tgz "$proof/packs/"
  npm run package:source -- --out-dir "$proof/packs"
)
```

Stop if any command fails. Bootstrap builds the local Tools, lint rules
and API metadata. `GITHUB_SHA` records the source revision in the linter. Running
`npm ci` again at the repository root restores the published dependencies.
Repeat bootstrap before building new packages.

## Create a starter

Use the local Tools archive to create an app, then install all three
archives together. The starter declares the compiler in its own
`package.json`.

```bash
cd "$proof/scaffold"
npm install --no-fund --no-audit ../packs/tantawowa-hosanna-tools-*.tgz
./node_modules/.bin/hst template:create "$proof/consumer" --template app --no-install --no-git
cd "$proof/consumer"
npm install --save-dev --save-exact ../packs/*.tgz
```

For **hosted Solid**, also install the Roku SDK types and grid version
used by the examples. The local ESLint plugin recognizes imports from
`@hs-generated/solid/`.

```bash
npm install --save-dev --save-exact @roku-sdk/solid@2.20.0 @roku-sdk/components@2.20.0 \
  @roku-sdk/navigation@2.20.0 @roku-sdk/rsg-ts@2.20.0 @roku-sdk/flex-grid@3.5.0
```

## Check the app

```bash
npm run setup
npx hsc --version
node -p "require('./node_modules/@tantawowa/hosanna-ui/dist-manifest.json').sourceCommit"
node -p "require('./node_modules/@tantawowa/hosanna-tools/dist/build-info.json').gitHash"
node -p "require('./node_modules/@tantawowa/hosanna-eslint-plugin/dist/build-info.json').commit"
git -C "$repo" rev-parse HEAD
```

All three packages should point to the checkout’s commit. Tools reports
a short hash. If the linter revision is missing, repeat the clean build
above with `GITHUB_SHA` set during bootstrap. Keep `packs/` beside `consumer/` for
clean reinstalls because the lockfile references the local archives.
Repeat `npm run setup` after an app-level `npm ci` or a change to
`solid-entry`.

To use `@tantawowa/hosanna-solid`, continue with
[Install the extension](./solid-install.md#install-the-extension).
For a host without extensions, continue from `$proof/consumer` with the [counter](./solid.md#add-a-counter-to-baseapp),
[Journey example](./native-development-roku-solid.md#add-a-hosted-screen),
[input-driven clock](./roku-runtimes.md#enable-the-input-driven-clock)
or [Hermes stage](./roku-hermes.md#prepare-the-two-projects).
