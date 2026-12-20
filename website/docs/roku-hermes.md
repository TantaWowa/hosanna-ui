---
id: roku-hermes
title: Test a Hosanna app on Roku Hermes
description: Stage a separate JavaScript UI from a BrightScript device build, sideload it, verify the renderer and return to the original package.
---

# Test a Hosanna app on Roku Hermes

Use `hst roku:hermes` to try your app's browsing and focus behavior in
Roku's JavaScript engine. It builds a **separate developer package**.
Your regular [HSC build](./roku-runtimes.md) stays intact and remains the
release path.

This renderer is experimental. Use a developer-enabled device running Roku
OS 16.0 or later. During the [RSG 2.0 SDK beta](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-getting-started-first-app),
Roku does not accept these packages for Store publishing. Hosanna uses a low-level API that Roku
considers unsupported for custom renderers and may change. See
[Roku's developer Q&A, question 39](https://forum.developer.roku.com/t/dev-summit-2026-q-a-recap/11740).

## What runs where

| Part of the app | Execution |
| --- | --- |
| Views, layout, focus and CollectionView | Hermes runs a JavaScript bundle built from the app's TypeScript. Each tick batches changed node fields and tree operations into one native SceneGraph transaction. |
| Frame scheduling | Main stops its repeating timer after startup. One JavaScript clock handles remote input, timers and view updates. A static UI can sleep between updates. |
| Background commands | The original HSC-compiled `AsyncManagerTask` receives requests and sends events back to the UI. Task callback names come from this exact HSC build. |

![The staged Scene passes a key to Hermes, forwards a background command to the original BrightScript Task, then sends the result back to the JavaScript UI.](/img/diagrams/roku-hermes-task.svg "diagram:roku-hermes-task")

[Hosted Solid screens](./solid.md) can run on both builds. Keep your
`SolidScreen` host and TSX imports. To use hooks or components from an
extension, [install Hosanna SolidJS](./solid-install.md) once and
[stage that app](./solid-install.md#try-experimental-hermes). The Hermes
command needs a Hosanna app entry and a native Task. A
[standalone Solid project](./solid-standalone.md) owns its own Scene and
uses a separate build.

## Prepare the two projects

Use matching builds of Hosanna UI and Tools that include the Hermes
renderer and `roku:hermes` command. The [local starter setup](./workflow-local-toolchain.md)
shows how to build local archives and create the app starter. Apps
without TSX can skip the Solid dependencies and screens.

In the app, keep the [regular timer loop](./roku-runtimes.md#how-the-regular-clock-works)
and leave `roku.inputDrivenClock` off. Use the app's own generation and
build steps. For the starter, run the following from its root.

```bash
npm run setup
npx hst roku:hermes --help
npm run build:roku
```

Use a separate local Roku SDK project with `rk`, `esbuild` and the Roku
interfaces installed. For a temporary project, run these commands in the
same shell. The subshell keeps the SDK dependencies outside your app.

```bash
trial="$(mktemp -d)"
mkdir "$trial/sdk"
(
  cd "$trial/sdk" &&
  npm init -y &&
  npm install --save-exact @roku-sdk/tooling@2.20.0
)
```

## Stage the JavaScript package

The following example uses the default app starter. For another app, replace
the input directory and entry with your own.

```bash
npx hst roku:hermes \
  --input platforms/roku/src \
  --output "$trial/renderer" \
  --sdk "$trial/sdk" \
  --entry 'src/app/StarterApp.ts#StarterApp'
```

| Option | What to supply |
| --- | --- |
| `--input` | A freshly built native package directory containing `manifest`, one `HosannaApp` Scene, one `AsyncManagerTask` and a timer-driven Main loop that handles `UseSceneClock`. The directory must contain real files without symlinks. |
| `--output` | A new directory with an existing parent outside your app, framework source and native package. Keep it private because it contains the packaged resources and build configuration. |
| `--sdk` | The project root containing `node_modules/.bin/rk`. |
| `--entry` | The app module path and named export. By default the renderer calls `new Entry(scene, launchArgs)`. |
| `--factory` | Use this flag for an exported function that takes the same arguments and returns the app instance. |
| `--diagnostics` | Include frame counters, input logs and Task request and result markers. Leave it off for performance comparisons. |
| `--optimize-on-device` | Request optimization at launch. [Check the device log](#verify-optimization) to see if it ran. |

The command replaces the Scene in the copy. If your original Scene performed
extra initialization, move that work into the entry or factory for the
trial. Check the staged `manifest` for both lines below.

```text
rsg_version=2.0
ts_path=pkg:/source/compiled/index.js
```

## Sideload and check the result

Follow [device setup](./environment-setup-building-for-roku.md#prepare-a-device).
Set `ROKU_IP` to the device address and supply `ROKU_DEVPASSWORD` through
your usual secret store. On shared hardware, reserve the Roku first, use
the leased address and release the device when finished, including on failure.

```bash
npx hst run roku dev device --device "$ROKU_IP" \
  --no-build --source-root "$trial/renderer"
```

- Look for `HS_JS_READY` in the console. This confirms renderer registration.
  Check that the app actually paints its first screen. Investigate
  `HS_JS_INIT_ERROR`, `HS_JS_ERROR` or `HS_TX_ERROR` before measuring.
- Tap, hold and release a direction. Check where focus settles and that
  scrolling stops. Trigger a background request and verify its result
  updates the screen after idle.
- For a diagnostic run, stage into a new directory with `--diagnostics`.
  Match `HS_JS_SEND` and `HS_JS_RECV` by request ID. Use `HS_JS_INPUT` and
  `HS_JS_FRAME` to inspect input and frame activity. Keep device logs private.

To return to BrightScript, stop the log stream and deploy the original
package from the same app.

```bash
npx hst run roku dev device --device "$ROKU_IP" \
  --no-build --source-root platforms/roku/src
```

## Verify optimization

Repeat the stage command with a fresh `--output` and add
`--optimize-on-device`. The new manifest contains
`enable_hermes_optimization=1`. Deploy that directory and look for
`Hermes optimization: compiled` in the launch log. Without that message,
treat optimization as unconfirmed. Firmware can ignore the request.

[Measure startup separately from navigation](./roku-runtime-performance.md#repeat-the-comparison-in-your-app). Optimization adds compilation
time at launch and disables JavaScript breakpoints. See
[Roku's benchmarking guidance](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-advanced-rk-dev#benchmarking-with-on-device-optimization).

## Current limits

The renderer implements a subset of Roku objects and SceneGraph fields.
Unsupported objects and node types can fail at runtime. App-owned XML
services extending `Node` can accept one-way calls and return results through
observed fields. Code that expects a synchronous `CallFunc` result needs a
different integration.

Validate custom Scene behavior, file access, playback, billing and lifecycle
handling separately. A successful browsing test establishes only the
behavior you exercised in that sideloaded build.
