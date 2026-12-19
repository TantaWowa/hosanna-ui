# Testing the experimental Roku Hermes renderer

Regular Roku builds use HSC. Running `hst roku:hermes` explicitly creates a second
developer package with a JavaScript UI. The existing native package stays in
place. To switch back, deploy the original package. No app setting, SDK install,
or environment variable turns this on during a regular build.

The [input-driven HSC clock](roku-input-clock.md) is a separate option for
the native front end. Leave it off in the input to the Hermes command. Use
three separate directories when comparing the default, the input-driven
native build, and the JavaScript build.

Use this mode for sideloaded browsing tests only. [Roku's SDK guide](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-getting-started-first-app)
requires developer mode and Roku OS 16.0 or later. Store publishing is restricted
during the beta. [Roku's Q&A, question 39](https://forum.developer.roku.com/t/dev-summit-2026-q-a-recap/11740)
explains that custom renderers use an unsupported API that may change.

## Stage an app

Use the same Hosanna UI and Tools revisions for generation, the native build,
and the JavaScript stage. The consumer must expose its usual `src/hosanna-*`
links, generated sources and `tsconfig.roku.json`. For a local trial, use a
clean app checkout, link the framework, and point the command at the built
Tools CLI. Keep existing app-specific generation and build steps.

```sh
# From the UI checkout, after installing the monorepo dependencies
export HOSANNA_UI="$PWD"
npm --prefix packages/tools run build

# In a separate consumer checkout, after installing its dependencies
npm link --no-save "$HOSANNA_UI"
```

The SDK is a separate local Roku TypeScript project with the `rk` binary,
esbuild and Roku interfaces installed. This workflow was tested with Roku SDK
2.20.0, HSC 1.61.0 and Roku OS 16.0.4 on an Ultra 4850X. Set `ROKU_SDK_PROJECT` to the root of that SDK
project. Keep these dependencies out of the app.

Follow the [rigs setup](../rigs/README.md#set-up) to link the local framework
and Tools. From the framework root, build the regular HSC package first.

```sh
cd rigs
npm run generate
npm run build:roku
trial="$(mktemp -d)"
node "$HOSANNA_UI/packages/tools/dist/cli.js" roku:hermes \
  --input platforms/roku/src \
  --output "$trial/renderer" \
  --sdk "$ROKU_SDK_PROJECT" \
  --entry 'src/hosanna-ui-examples/ExampleApp.ts#ExampleApp'
```

- Supply the app module path and named export. The default invokes
  `new Entry(scene, launchArgs)`. Add `--factory` for an exported function
  returning the live app. The entry replaces the app constructor call in the
  native Scene. Move any required app-specific Scene initialization into the
  entry before testing a custom host.
- Use a freshly materialized HSC package from the same source tree. The
  stage checks for a native manifest, a single `HosannaApp` Scene, the
  `AsyncManagerTask`, and a timer-driven Main loop that handles `UseSceneClock`.
  Event-driven and Main-thread loops cannot hand off rendering to Hermes.
  The command rejects symlinks in the input and conflicting components.
- Choose a new directory under an existing parent outside the application,
  native package and framework source. The command writes the manifest only
  after the build succeeds. Use a private
  location because the package includes the app's resources and metadata.
- Add `--diagnostics` only for a diagnostic run. It enables per-frame timing
  and node counters, input diagnostics and Task request/result markers.
  Keep device logs private. For performance runs, omit the flag.

## Request Hermes optimization on the device

For a second JavaScript package, repeat `hst roku:hermes` with a fresh
`--output` directory and add `--optimize-on-device`. This writes
`enable_hermes_optimization=1` only in the new manifest. Omit the switch
for the control package. Both use the same JavaScript and native Task.
The command ignores stale optimization settings in the input manifest.

Watch the device console from launch. Count the run as optimized only if
Roku logs `Hermes optimization: compiled` for the app. Older firmware can
ignore the request. On a 4850X running Roku OS 16.0.4 build 853, five
flagged launches produced no confirmation. Measure the extra startup time
separately from navigation. JS breakpoints are unavailable when optimized.

See [Roku’s SDK guide](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-advanced-rk-dev)
for firmware behavior and the separate `--compile-ts` bytecode workflow.

## Verify on a leased Roku

Reserve through the project's Device Deck wrapper. Supply the target returned
by that lease. With the rigs app, deploy the staged directory without a rebuild.

```sh
node "$HOSANNA_UI/packages/tools/dist/cli.js" run roku dev device "$LEASE_TARGET" \
  --non-interactive --replace --no-build --no-logs --source-root "$trial/renderer"
```

Release the lease on every exit. A normal rebuild or a deployment of
`platforms/roku/src` selects the native UI.

1. Check `rsg_version=2.0` and `ts_path=pkg:/source/compiled/index.js` only in
   the staged manifest. Confirm the JS runtime starts with `HS_JS_READY`,
   then check native transaction commits and visible content. Treat
   `HS_JS_INIT_ERROR`, `HS_JS_ERROR` or `HS_TX_ERROR` as failures.
2. Verify live data from `HosannaTask_execute` reaches `onTaskResult`.
   Compare Task XML and every referenced script by hash with the input.
   Confirm Main's direct frame callbacks stop after startup.
3. From identical focus, tap Right, pause, tap again and hold each direction.
   Check the settled item, native positions and reuse. Verify the release
   stops motion. Leave a static screen alone and check for unexpected ticks.
4. Compare developer launches, key-to-movement swaps, CPU time and sampled
   channel memory separately. HDMI recordings show motion at capture cadence.
   A key repeat threshold, a buffer swap and visible input latency measure
   different things.

## How the opt-in path works

The CLI loads the bundler on demand. Its module resolver selects the Roku
Hermes implementations in `src/hosanna-bridge-targets/roku/hermes`. The
`.mts` files and templates are outside HSC's regular source inputs. The
JavaScript service map inherits Roku services. It uses TypeScript bodies
where the ordinary Roku branch calls BrightScript intrinsics. Presentation
code such as RTL text shaping and compiled shape lookup keeps Roku semantics.
The SDK produces a release JavaScript bundle for this developer package.

The app runs its own TypeScript views, focus handling, CollectionView layout
and resolver. The existing view and node pools stay in charge of reuse. Each
logical node keeps its SceneGraph reference. A tick submits one transaction,
coalesces same-frame changes and skips unchanged fields. Parent changes and
Z-order updates are reconciled after the last pool operation in the tick.
A single measured clock handles input, timers, invalidations and ongoing
animations. Static screens can sleep. A continuously active service or a
playing animation can keep frames running.

Task requests use the existing Hosanna command format. The host routes them
to the original HSC-compiled `AsyncManagerTask` and forwards its events.
Task callback names come from the same build, including exported HTTP
post-process functions in HSC 1.61. There is no JavaScript
Task worker. A future implementation would need a supported separate runtime
and measurements of scheduling, memory, message ordering and cancellation.
Adding another host component does not establish isolation.

## Current limits

This opt-in path is for interactive browsing tests. It implements a subset
of Roku objects, SceneGraph fields and service calls. Unsupported object and
node types fail explicitly. App-owned XML Node services can use one-way
calls and observed results. Synchronous return values, custom Scene logic,
arbitrary file access, billing, playback and lifecycle parity require separate
validation. When a native font is still loading, the renderer checks it once
per tick for up to eight ticks. It refreshes the controls that requested its
size, including controls that build children from that measurement. A font
that loads later needs another layout change.

A successful developer install measures JavaScript on Roku Hermes.
It does not establish signed-package or precompiled-bytecode performance.
Keep the regular HSC path as the release default.
