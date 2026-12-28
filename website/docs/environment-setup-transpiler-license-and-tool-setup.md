---
sidebar_position: 1
id: environment-setup-transpiler-license-and-tool-setup
title: Hosanna Compiler and Tool Setup
description: Install the Hosanna compiler from public npm without license keys or machine activation.
---

# Hosanna Compiler and Tool Setup

Install the Hosanna compiler from public npm as
[`@tantawowa/hsc`](https://www.npmjs.com/package/@tantawowa/hsc). It is free to
download and run without a license key or machine activation. To inspect
the implementation, use the [matching source revision](./tools-compiler-internals.md#find-the-matching-source)
if you have repository access. HSC 2.4.0 includes the Hosanna Compiler
Binary License. See the [licensing FAQ](./the-basics-pricing-and-licensing.md)
for the separate terms covering generated code.

Hosanna UI supports Roku only. The browser emulator is a development and testing
environment for the Roku application.

## Tools version requirement

The HST integration below requires Tools 5.1.1 or newer, available from npm.
Tools 5.1.0 does not provide this npm compiler resolver. You can run
`@tantawowa/hsc` independently of Tools.

## Add the compiler to an application

For a new application, install the compiler as a development dependency
and pin the version npm resolves. If your project already has a lockfile,
use `npm ci` to restore its versions.

```bash
npm install --save-dev --save-exact --include=optional @tantawowa/hsc@2.4.0
npx hsc --version
```

Commit `package.json` and `package-lock.json`. They select the compiler, framework
and tools versions. Package version selection does not require `hosanna.json`.
Optional source-link overrides may still use it; for example, the game starter
adds `hosanna-game` through `symlink-extra-folders`.

The launcher installs the matching platform package through npm optional
dependencies. Supported hosts are macOS and Linux with glibc, on x64 or arm64.
Keep optional dependencies enabled. Alpine Linux and other musl-based hosts are
not supported by these binaries.

After cloning the application, restore the same compiler with the other dependencies:

```bash
npm ci
npx hsc --version
npx hst doctor
```

`npm ci` installs the compiler automatically. There is no separate download or
activation step. The browser emulator does not execute `hsc`; Roku builds do.

## Check and repair installation

Use Hosanna Tools 5.1.1 or newer from the project to inspect the compiler and other prerequisites:

```bash
npx hst doctor
npx hst compiler:status
```

If dependencies or SDK links are missing, run `npx hst doctor --fix`. Compiler
repair restores the version selected by the project's npm dependency and
lockfile. It does not select the newest release.

To switch versions, run `npx hst compiler:list`, then pass the chosen
version to `npx hst compiler:install <version>`. This updates the compiler
development dependency and lockfile.
With no version argument, `compiler:install` repairs the project's selected
compiler. Review and commit manifest and lockfile changes together.

## Build and diagnose

Use HST for application builds:

```bash
npx hst build roku dev device
```

Run the installed compiler directly when inspecting its options or a specific project:

```bash
npx hsc --help
npx hsc --project platforms/hsconfig-roku.json
```

The app and game starters supply `npm run build:roku`. The component-library
starter uses `npm run package:roku`. Use the scripts and compiler project paths
in your application's own manifest.

## Framework and application configuration

The framework is a separate npm dependency, `@tantawowa/hosanna-ui`. After
installing dependencies, integrate its source links:

```bash
npx hst sdk:install
```

Package versions belong in `package.json` and the lockfile. Runtime presentation
belongs in AppConfig, environment values belong in `build-config/`, and run/build
selection belongs in HST configuration and the compiler's `hsconfig` files.
These are separate from dependency installation.

## Migrate an older installation

Upgrade Tools to 5.1.1 or newer, add `@tantawowa/hsc` to
`package.json`, and update scripts that invoke `bin/hsc` to use `hsc` inside npm
scripts or `npx hsc` from a terminal. Remove compiler-key secrets and
`license:activate` or `license:status` steps from installation and CI.

`hosanna.json` remains optional for legacy settings and overrides. Move its
`transpiler-version` pin to the npm dependency, then remove that field. Remove the file if it has no other
settings; preserve any overrides still in use. AppConfig, build-config, HST and
`hsconfig` files remain separate.

For old framework
source directories, follow [Framework installation with npm](./workflow-sdk-source-distribution.md)
and preserve local changes before running `sdk:migrate --replace-existing`.
