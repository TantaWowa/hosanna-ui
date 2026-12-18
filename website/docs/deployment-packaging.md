---
sidebar_position: 1
id: deployment-packaging
title: Packaging Roku applications
description: Build and package native BrightScript and SceneGraph applications for Roku.
---

# Packaging Roku applications

Hosanna production packages target Roku. Build the application with its declared compiler and checked-in production configuration.

```bash
npx hst build roku prod device
```

Use the repository's Roku packaging script or `hst roku:package` when configured. Keep signing credentials in the project's ignored local configuration.

Before distribution, validate the package on representative Roku hardware: startup, remote input, focus, playback, deep links, memory and performance. Check manifest metadata, artwork and package size.

Simulator builds support development and automated checks. See [Building for Roku](./environment-setup-building-for-roku.md) for device build details.

![Build config resolution](/img/diagrams/build-config-resolution.svg "diagram:build-config-resolution")

![Platform delivery flow](/img/diagrams/platform-delivery-flow.svg "diagram:platform-delivery-flow")

![Release signing boundary](/img/diagrams/release-signing-boundary.svg "diagram:release-signing-boundary")

## License files

Check the final package for the `LICENSE` and any `NOTICE` from your installed
Hosanna UI SDK. The SDK first included `NOTICE` in version 2.6.0. Versions of
Hosanna Tools with automatic notice copying include the supplied files
when you build with `hst build`, deploy from source with `hst run`
or use `hst roku:package`. Look for these paths in the Roku app.

- `pkg:/assets/licenses/hosanna-ui/LICENSE.txt`
- `pkg:/assets/licenses/hosanna-ui/NOTICE.txt`

For example, your app can read both files with `ReadAsciiFile` and display them
in a credits screen. For a component library, check the same paths under
`assets/licenses/` in the ZIP from `hst complib:package`.

For older releases such as Tools 5.3.2, direct `hsc` builds or custom packaging,
copy `LICENSE` and any `NOTICE` from `node_modules/@tantawowa/hosanna-ui/` if they
are missing. HST leaves prebuilt directories and ZIPs passed via `--app-package`
unchanged. Verify that recipients can read the licenses and attributions.

Starters with an MIT license include their notices under
`assets/licenses/hosanna-starter/` in Roku builds. Check the
[licensing FAQ](./the-basics-pricing-and-licensing.md) for starter code,
third-party assets and compiler terms.
