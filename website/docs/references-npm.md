---
sidebar_position: 2
id: references-npm
title: npm and Installed Sources
description: Install and restore framework, tools and compiler versions through npm.
---

# npm and Installed Sources

A Hosanna application uses npm for framework source, tools, the compiler and
JavaScript dependencies. `package.json` declares the selected versions and
`package-lock.json` records the resolved dependency graph.

For [hosted Solid screens](./solid-install.md), add
`@tantawowa/hosanna-solid@0.1.0` to the app starter. The same install
provides the SDK packages for BrightScript generation and Hermes staging.

## Distribution roles

| Dependency | Distribution and role |
| --- | --- |
| [`@tantawowa/hosanna-ui`](https://www.npmjs.com/package/@tantawowa/hosanna-ui) 2.6.5 | Apache-2.0 framework source; `sdk:install` connects it to the application's source paths |
| [`@tantawowa/hosanna-tools`](https://www.npmjs.com/package/@tantawowa/hosanna-tools) 5.4.0 | Project-local `hst` CLI and testing API |
| [`@tantawowa/hosanna-eslint-plugin`](https://www.npmjs.com/package/@tantawowa/hosanna-eslint-plugin) 2.1.1 | Hosanna-specific lint rules |
| [`@tantawowa/hosanna-solid`](https://www.npmjs.com/package/@tantawowa/hosanna-solid) 0.1.0 | Public TSX declarations and bindings for hosted screens, Roku SDK 2.20.0, FlexGrid 3.5.0 and the `rk` tool |
| [`@tantawowa/hosanna-supported-apis`](https://www.npmjs.com/package/@tantawowa/hosanna-supported-apis) 2.1.0 | Diagnostic and API metadata used by the toolchain |
| [`@tantawowa/hsc`](https://www.npmjs.com/package/@tantawowa/hsc) 1.61.0 | Compiler launcher and matching platform executable, available without a license key |
| Generated source | Project output under `src-generated/`; not a package to install manually |

Imports such as `@hs-src/...` and `@hs-generated/...` are TypeScript path aliases
into installed or generated source. They are not npm package names.

## Add the toolchain to an existing application

Install the framework, tools and compiler from the application root:

```bash
npm install --save-dev --save-exact @tantawowa/hosanna-ui@2.6.5 @tantawowa/hosanna-tools@5.4.0 @tantawowa/hosanna-eslint-plugin@2.1.1 @tantawowa/hsc@1.61.0
npx hst sdk:install
npx hst doctor
```

Installing packages does not create an application host. Use
[Getting started](./environment-setup-getting-started.md) for a new app or
[Upgrading](./workflow-upgrading-to-new-versions.md) for a legacy checkout.

## Restore a checkout

```bash
npm ci
npx hst sdk:install
npx hsc --version
npx hst doctor
```

`npm ci` restores the locked framework, tools and compiler. Keep npm optional
dependencies enabled so it can install the compiler executable for the host OS
and CPU. The compiler supports macOS and Linux with glibc, on x64 and arm64.

`sdk:install` connects `node_modules/@tantawowa/hosanna-ui` to the application-local
`hosanna-ui` compatibility link and registered `src/hosanna-*` paths. It does not
select another framework version. Commit `package.json` and the lockfile together.

Package version selection does not require `hosanna.json`. Legacy settings and overrides
may still use that file. A [hosted Solid screen](./solid.md) uses it for
`solid-entry`. Application presentation, build environments and run
configuration have their own AppConfig, BuildConfig and HST files.

## Inspect or repair the active toolchain

```bash
node -p "require('./package.json').engines?.node"
npx hst version
npm ls @tantawowa/hosanna-ui @tantawowa/hosanna-tools @tantawowa/hsc
npx hsc --version
npx hst doctor
npx hst compiler:status
```

`doctor` checks the project dependencies and compiler installation. Use
`npx hst doctor --fix` for supported repairs, including restoring the project's
selected compiler. Use npm to choose a different version.

The application's `.nvmrc`, Node engine range and lockfile describe its runtime
and dependencies. Apps using Vitest need a version in Tools 5's supported range,
`>=3.2.0 <5`. Run tools through npm scripts or `npx` so the local installation is used.

Check the license bundled with your compiler version. See the
[licensing FAQ](./the-basics-pricing-and-licensing.md) for distribution terms
and [compiler setup](./environment-setup-transpiler-license-and-tool-setup.md)
for installation and migration details.
