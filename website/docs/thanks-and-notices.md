---
sidebar_position: 1
id: thanks-and-notices
title: Thanks and Notices
description: Project acknowledgements and guidance for artifact-specific third-party notices.
---

# Thanks and Notices

## Third-Party Software

The authoritative license information is the dependency metadata and license files for the exact versions included in a source checkout or release artifact. This page is an acknowledgement, not an exhaustive legal inventory or substitute for an artifact’s required notices.

Release owners should:

1. derive the dependency inventory from the locked JavaScript, native, and platform build inputs;
2. include notices and attribution required by those exact dependencies;
3. review bundled fonts, images, audio, video, sample data, and vendor SDKs separately;
4. keep proprietary customer assets and credentials out of public notice bundles;
5. have the organization’s legal owner review store- or contract-specific obligations.

## Hosanna Licensing

Hosanna UI 2 framework source is distributed in the
[`@tantawowa/hosanna-ui` npm package](https://www.npmjs.com/package/@tantawowa/hosanna-ui)
under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
Preserve the packaged `LICENSE` and any required notices when redistributing
covered code. The UI and game sample repositories retain their separate MIT
licenses. Third-party code and bundled fonts and media retain their own licenses
and provenance requirements. Check the repositories' `THIRD_PARTY_NOTICES.md`,
font notices, and publication audits before reusing those materials.

The Hosanna compiler is proprietary and closed source. The published
`@tantawowa/hsc@1.58.0` executable uses its bundled Hosanna Compiler Binary
License and runs without license keys or machine activation. Preserve the
license and notices supplied with the artifact.
Other separately distributed tooling retains its own terms.

For compiler setup, see [Compiler and tool setup](./environment-setup-transpiler-license-and-tool-setup.md). For general questions, use [Contact Us](./thanks-contact-us.md).
