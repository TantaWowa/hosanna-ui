---
id: workflow-local-toolchain
title: Try unreleased Hosanna features
description: Build matching framework, Tools and ESLint packages from one checkout and install them in a fresh Roku app starter.
---

# Try unreleased Hosanna features

Use a local build to try [hosted Solid screens](./solid.md),
[the input-driven clock](./roku-runtimes.md) or [Roku Hermes](./roku-hermes.md).
The published UI 2.6.3 and Tools 5.3.2 archives predate these features.
A local build can carry the same version number as a release.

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
npm ci
npm run monorepo:bootstrap
node scripts/monorepo.mjs pack tools
GITHUB_SHA="$(git rev-parse HEAD)" node scripts/monorepo.mjs build eslint-plugin
node scripts/monorepo.mjs pack eslint-plugin
cp artifacts/monorepo-packages/tools/*.tgz "$proof/packs/"
cp artifacts/monorepo-packages/eslint-plugin/*.tgz "$proof/packs/"
npm run package:source -- --out-dir "$proof/packs"
```

Bootstrap prepares local Tools, lint rules and API metadata. Running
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
git -C "$repo" rev-parse HEAD
```

The two commit IDs should match. Keep `packs/` beside `consumer/` for
clean reinstalls because the lockfile references the local archives.
Repeat `npm run setup` after an app-level `npm ci` or a change to
`solid-entry`.

Continue from `$proof/consumer` with the [counter](./solid.md#add-a-counter-to-baseapp),
[Journey example](./native-development-roku-solid.md#add-a-hosted-screen),
[input-driven clock](./roku-runtimes.md#enable-the-input-driven-clock)
or [Hermes stage](./roku-hermes.md#prepare-the-two-projects).
