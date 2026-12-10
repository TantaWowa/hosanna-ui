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
