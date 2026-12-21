---
sidebar_position: 1
id: workflow-upgrading-to-new-versions
title: Upgrading versions
description: Upgrade framework, tools and compiler dependencies through the application manifest and lockfile.
---

# Upgrading versions

The application's `package.json` and `package-lock.json` select the framework,
tools, linter and compiler. Their versions are independent. Restore a reviewed
application commit and run `npm ci` to reproduce its toolchain.

## Migrate an older application first

If the app uses Git or Keygen framework downloads, shared or embedded source
modes, or an old SDK directory, follow [Framework installation with npm](./workflow-sdk-source-distribution.md#migrate-an-existing-application).
Preserve local framework edits before migration and stop using retired install scripts.

For an old compiler installation, add `@tantawowa/hsc` as an npm development
dependency. Remove compiler-key secrets and activation commands from setup and
CI. The npm lockfile selects the compiler version. If the app uses
[hosted Solid](./solid.md#register-the-entry), keep its `solid-entry` setting
in `hosanna.json` for the generator.

## Upgrade npm packages

Choose the releases to adopt, then save exact versions in the application.
For a hosted Solid screen, [upgrade the extension and its peers together](./solid-migration.md#add-one-screen-to-an-existing-hosanna-app).
For other apps, these commands select SDK 2.6.5, Tools 5.4.0, ESLint plugin 2.1.1
and compiler 1.61.0:

```bash
npm install --save-dev --save-exact @tantawowa/hosanna-ui@2.6.5 @tantawowa/hosanna-tools@5.4.0 @tantawowa/hosanna-eslint-plugin@2.1.1 @tantawowa/hsc@1.61.0
npx hst sdk:install
npx hst doctor
npm ls @tantawowa/hosanna-ui @tantawowa/hosanna-tools @tantawowa/hosanna-eslint-plugin @tantawowa/hsc
```

Review release notes before adopting newer versions. `--save-exact` records each
version in the app manifest. Apps using
Vitest must satisfy Tools 5's peer range, `>=3.2.0 <5`.

Run the application's generation, lint, tests, browser build and Roku build.
Remove development-only `file:` overrides before releasing an application.
Commit the manifest, lockfile and any reviewed migration changes together.

A fresh checkout should work with:

```bash
npm ci
npm run setup
npx hst doctor
```

Use `npx hst sdk:install` if the application does not define a `setup` script.

## Upgrade only the compiler

Changing the framework or Tools version does not change the compiler dependency.
Select it explicitly through npm:

```bash
npm install --save-dev --save-exact @tantawowa/hsc@1.61.0
npx hsc --version
npx hst compiler:status
```

With Tools 5.1.1 or newer, `npx hst compiler:install 1.61.0` also saves the selected
compiler dependency and updates the lockfile. `npx hst compiler:install` without
a version, or `npx hst doctor --fix`, repairs the selected installation rather
than upgrading it.

Validate Roku output before committing a compiler upgrade. See
[Compiler and tool setup](./environment-setup-transpiler-license-and-tool-setup.md)
for host support and migration from a legacy compiler pin.

## Reproduce or roll back a release

Restore the reviewed application commit containing `package.json` and
`package-lock.json`, then run `npm ci` and the application's setup script.
The lockfile restores the compiler along with the other packages. Keep generated
SDK links, local backups and installed dependencies out of Git.
