---
sidebar_position: 1
id: the-basics-pricing-and-licensing
title: Pricing And Licensing
description: Hosanna licensing, tooling access, and package usage guidance.
---

# Pricing And Licensing

Hosanna UI 2 is distributed through npm under the Apache License 2.0. The Hosanna
compiler remains proprietary and closed source, is distributed and licensed
separately, and is excluded from the framework's license. The published
`@tantawowa/hsc@1.58.0` executable uses the Hosanna Compiler Binary License
included in its npm package.

Hosanna UI supports Roku only. Its browser emulator is a development and testing
tool for Roku applications.

## Framework Source

Install the framework from
[`@tantawowa/hosanna-ui`](https://www.npmjs.com/package/@tantawowa/hosanna-ui).
Its packaged `LICENSE` contains the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
Keep the license and any required notices when redistributing covered code.
The UI and game sample repositories retain their separate MIT licenses.

Third-party code, fonts, images, audio, and other media retain their own terms.
The framework license does not grant additional rights to those materials. Check each
repository's `THIRD_PARTY_NOTICES.md`, font notices, and publication audit
before reusing or redistributing bundled assets.

You can develop and run the browser emulator without the Hosanna compiler. npm installs the framework source, and `npx hst sdk:install`
connects it to the application's existing source paths. Follow
[Getting Started](./environment-setup-getting-started.md) for setup.

## Compiler and Tooling

The supplied Roku build workflow uses the proprietary Hosanna compiler to turn
TypeScript into BrightScript and SceneGraph. Public npm releases are free to
download and run without license keys or machine activation. Read the packaged
`LICENSE` for the compiler usage terms.
Other separately distributed tools retain their own terms; the framework
license does not relicense them.

```bash
npm install --save-dev --save-exact @tantawowa/hsc@1.58.0
npx hsc --version
```

The application manifest and lockfile select the compiler version alongside
the framework and tools. `npm ci` restores all three, including the matching
native compiler. Package version selection does not require `hosanna.json`. For
installation and migration, see
[Compiler and Tool Setup](./environment-setup-transpiler-license-and-tool-setup.md).

## Framework Distribution

Hosanna Tools 5 integrates the framework dependency declared in `package.json`
and resolved in `package-lock.json`. Framework and compiler downloads use public
npm without Keygen entitlements or license keys. The compiler remains a separate
package with its own version and license.

Applications using older Git, Keygen, shared, or embedded framework installers
must [migrate to npm](./workflow-upgrading-to-new-versions.md). Preserve local
framework changes before migration. See
[Framework installation with npm](./workflow-sdk-source-distribution.md) for npm
installation and local framework development.

## Working With Tantawowa

Tantawowa builds applications for clients and hands them over with documentation
and source control. Teams can inspect and maintain framework behavior alongside
their application code.

Commercial services, support, and renewal terms remain contract-specific.
Confirm those terms with your Tantawowa contact. The framework source grant is
the Apache License 2.0 linked above.
