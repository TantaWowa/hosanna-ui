---
sidebar_position: 3
id: workflow-white-label-apps
title: White-Label Apps
description: Use Hosanna Tools app profiles to run branded app flavors from one repo.
---

# White-Label Apps

White-label Hosanna repos often ship several branded app flavors from the same source tree. Those apps can share runtime code, tooling, and native projects while using different names, AppConfig selectors, build-config profiles, Roku build inputs, or device defaults.

Use `.hosanna-tools/run.json` app profiles for this. Select a profile with `--app <key>` or `HOSANNA_RUN_APP=<key>`.

## Three Separate Selectors

Keep these selectors separate:

| Selector | Example | Purpose |
| --- | --- | --- |
| App profile | `--app regular` | Selects a named entry from `.hosanna-tools/run.json` and changes launch/build defaults. |
| Build-config profile | `--profile regular-dev` | Adds an explicit `build-config/profiles/<profile>.json` overlay. |
| Runtime AppConfig selector | `--app-config regular.tv` | Chooses the app/theme/layout config loaded by the runtime. |

An app profile can set `profile` and `appConfig` defaults, but those values still mean different things.

## Example Run Config


Supported app/profile keys include `appName`, `env`, `vitePort`, `profile`, `appConfig`, `artwork`, `displayName`, `passthroughArgs`, and per-platform `target`, `device`, `model`, `sourceRoot`, `appPackage`, `hscProject`, and `files`.

`artwork` selects a local [build-time artwork manifest](/hosanna-ui/docs/tools-app-artwork).
It is separate from the runtime AppConfig selector and supplies the app's
Roku channel and launch-screen compositions. Roku
`appId` values keep the selected registered identities; `displayName` controls
the native label. Development and release tooling should consume the same
artwork selection instead of swapping shared source files.

## Running App Profiles

```bash
npx hst run browser dev emulator --app regular
npx hst run browser dev emulator --app brand-b
npx hst run roku dev device --app regular --device "Living Room Roku"
npx hst run roku dev device --app brand-b --device "Living Room Roku" --no-build
```

Use `--dry-run --explain` before committing a profile so you can see every resolved source:

```bash
npx hst run roku dev device --app brand-b --dry-run --explain
```

## Layering Rules

Run config is resolved from home defaults, project defaults, the selected `apps.<key>` profile, platform-specific blocks, environment variables, and CLI flags. CLI flags win.

Build config is resolved separately:

![Tracked environment, platform, and profile BuildConfig overlays interleaved with ignored secret overlays before one canonical output](/img/diagrams/build-config-resolution.svg "diagram:build-config-resolution")

Use tracked build-config overlays for normal app behavior, endpoints, mocks, device overrides, and remote-debug defaults. Use ignored `secrets/` overlays only for vendor keys, credentials, signing material, real user credentials, and other confidential values.

## Repository Boundary

The app and game starters include working project layouts. An app profile may select any source tree that your project owns, but do not infer profile names or build paths from screenshots in another sample repository.

## Rules Of Thumb

- Put repeatable app/flavor choices in `.hosanna-tools/run.json`.
- Put local-only developer overrides in ignored build-config profiles.
- Put confidential values in ignored `secrets/` overlays or CI base64 variables.
- Use `--app-config` for runtime theme/layout selection, not for secrets or device selection.
- Use `target:list` before hard-coding simulator or physical-device names.
