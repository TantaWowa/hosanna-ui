# Hosanna UI rigs

`rigs/` is a private Hosanna application for small, concentrated functional
proofs. Each rig should isolate one app-visible framework behavior and exercise
it through Hosanna UI's public API.

Framework implementation does not belong here. Reproduce a defect in this app,
fix it in the owning root `src/`, root `platforms/`, or toolchain source, and
keep the rig as regression proof.

The app launches native Roku and Roku emulated in a browser. It excludes public samples, games,
product demonstrations, Wow/Luna showcases, and client applications.

## Set up

Use Node 24.17 and npm. From the repository root:

```bash
npm ci
npm run monorepo:bootstrap
npm --prefix rigs ci
node scripts/monorepo.mjs link-consumer "$PWD/rigs"
npm --prefix rigs run setup
node scripts/monorepo.mjs link-consumer "$PWD/rigs"
```

The app declares `@tantawowa/hosanna-ui` as `file:..`, so npm links the framework
checkout as a local package. `setup` runs `hst sdk:install` to prepare
`rigs/hosanna-ui` and the source links using that installed package.
The candidate tools are linked before setup and restored afterward because
dependency reconciliation can reinstall the published versions from the lockfile.

## Prove the app

Run focused checks from the repository root:

```bash
npm --prefix rigs run test:boundary
npm --prefix rigs run lint
npm --prefix rigs test
npm --prefix rigs run build:browser
npm --prefix rigs run build:roku
npm --prefix rigs run test:regression
```

A Roku device launch needs no asset host. The Roku build packages the compiled
theme bundle into the channel as a ComponentLibrary (`assets/packaged-bundles`,
generated and ignored), and `app.config.roku.json` points the Roku Glass
Rendering bundle at a packaged copy in `assets/component-libraries`. Browser
emulation still serves bundles from `public/asset-bundles`.

Platform build and launch commands live in `rigs/package.json`. For example,
`npm --prefix rigs run dev:browser` starts Roku emulation. Reserve a physical
Roku through Device Deck before using `hst run roku dev device`. Other platform
launches and their simulator CI suites have been removed.

## Solid TSX

Open **Data → Solid TSX** or launch with
`defaultSpringboardRig=Solid%20TSX&contentId=Lakeview`. The hosted
[Counter](solid/Counter.tsx) shows the launch title and a timer confirmation.
Press **OK** once to update its typed child and dispatch `GetTaskId`.
The resource title shows the responding Task, for example `default-0`.
**Right** covers the screen and **OK** returns with the same count.
**Left** opens a Hosanna dialog. Close it with **OK**.

Press **Play** to dispatch `Wait3Seconds` and dismiss the screen. Select
**Open fresh screen** before the second Task result arrives. After four seconds
the fresh screen should still show the launch title and zero. **Back** shows
the event totals, including two releases and one applied update.

Run the focused emulator journey from the repository root.

```bash
npm --prefix test/rigs run test:journeys:web -- scenegraph/solid-tsx.test.ts
```

See [Typed Solid screens](../packages/tools/README.md#typed-solid-screens)
for the project setting, declarations and generated import.

## Solid Navigation

Open **Data → Solid Navigation** or launch with
`defaultSpringboardRig=Solid%20Navigation`. Press **Right** to focus Harbour
and **OK** to open its translucent details panel. Press **OK** again.
Only the panel count should change. **Play** opens a Hosanna dialog.
Press **Back** to dismiss the dialog, then **Back** to uncover Harbour with
focus and state intact. Open and close the panel once more. The final
**Back** leaves the stack and shows the event totals.

```bash
npm --prefix test/rigs run test:journeys:web -- navigation/solid-navigation.test.ts
```

## Solid FlexGrid

Open **Data → Solid FlexGrid** or launch with
`defaultSpringboardRig=Solid%20FlexGrid`. The [shelf](solid/Shelves.tsx)
starts in floating focus with the second row loading. Hold **Right** to
scroll, then release. Press **Play** to load row 1 and jump to row 3,
column 2. **OK** selects London. Move **Up** through the loaded row to
the top edge and press **Up** again to reach the mode switch. **OK**
switches between `defineFlexGrid` with floating focus and `createFlexGrid`
with fixed focus. Both paths use the same CollectionView cell pool.
See [hosted grid options and timing](../packages/tools/README.md#hosted-flexgrid-shelves).

## Solid Cells

Open **Data → Solid Cells** or launch with
`defaultSpringboardRig=Solid%20Cells&contentId=TRIP`. The
[host](src/hosanna-ui-examples/rigs/solid/SolidCellsRig.ts) passes its
CollectionView state to `mountSolidCollection` while the [TSX screen](solid/Cells.tsx)
renders under its album provider. The row's `cellSettingsKey` names the
template. A card reads its current `item`, `row`, `col`, `width`, `height`
and `focused()` through JSX. Selection remains a CollectionView event.

Press **Play** to revise A0 to Paris II and start a request. Hold **Right**
past the first five cards, release, reverse with **Left** and press **OK**
while A0 is offscreen. The selection should match the focused card even as
A0's late request settles. Repeat on the other row. **Back** shows the
mounted card, active focus subscription and stale result counts, all zero.

```bash
npm --prefix test/rigs run test:journeys:web -- collection/solid-cells.test.ts
```

## Solid Tabs

Open **Data → Solid Tabs** or launch with
`defaultSpringboardRig=Solid%20Tabs`. The [TSX screen](solid/Tabs.tsx)
receives `mountSolidTabs` from [its host](src/hosanna-ui-examples/rigs/solid/SolidTabsRig.ts).
Each declared tab gets a lazy stack and the standard `ScreenControllerContext`.
The tab bar reads `selectedTab()` and calls `selectTab(id)`. With
`skipFocusOnTabChange`, the bar stays focused until **Down**.

1. Press **Down**, **OK**, **Right**, **OK** to open Home Details and increment Like.
2. Press **Up**, **Right**, **Down**, **OK** to open a Search result. This resolves
   a pending request on Home. **OK** should increment Watch on Search.
3. Switch back with **Up**, **Left**, **Down**. Like should still be focused at one
   and Save should read “Updated while away”. Switch to Search again and check Watch.
4. **Back** returns to Search. The next **Back** reaches the app once.
   Reopen both details and press **Play** to release all four pages together.

```bash
npm --prefix test/rigs run test:journeys:web -- navigation/solid-tabs.test.ts
```

## Solid Row Focus

Open **Data → Solid Row Focus** or launch with
`defaultSpringboardRig=Solid%20Row%20Focus`. Add `&rowRenderer=standard` to
repeat the same steps on a regular CollectionView with the same data.

1. Scroll **Right** to P8. Press **Down**, then scroll to L8. L5 now
   straddles the green margin. L6 is the first card fully inside it.
2. Press **Down** to C5, the closest poster. Press **OK** to refresh D1.
3. Press **Up** to L6 without moving the rail. Press **Up** again to P8.
4. Press **Down**, **Right** to L7 and **Down** to C3. Closest uses the last
   horizontal focus position. The default row remembers D3 after **Up** and
   **Down**.

The [TSX screen](solid/RowFocus.tsx) chooses each shelf's entry policy.
The [host](src/hosanna-ui-examples/rigs/solid/SolidRowFocusRig.ts) applies
`withSolidRowFocus(settings, options)` before constructing the data source.
Horizontal `hybrid` accepts `previous` or `leadingEdge`, while `floating`
accepts `previous` or `closest`. Omit the options to keep the original row
settings. The collection's vertical animation remains independently configurable.

```bash
npm --prefix test/rigs run test:journeys:web -- collection/solid-row-focus.test.ts
```

## Solid Journey

Open **Data → Solid Journey** or launch with `defaultSpringboardRig=Solid%20Journey`.
The [screen](solid/Journey.tsx) uses the Roku SDK's FlexGrid on Search. The
[host](src/hosanna-ui-examples/rigs/solid/JourneyScreen.ts) supplies independent
tab histories and a Home collection with previous-card row entry.

1. Press **Down**, then **Right** 15 times. Leave A15 with **Down** and return
   with **Up**. A15 remains in the second visible slot at offset 5,712.
2. Press **OK** for Details, then **Up**, **Right**, **Down** for Search.
   Move **Right** to S1. Press **Up**, **Left**, **Down**, then **Back**.
3. Repeat. Search remembers S1. Press **OK** there to deliver a result to
   the covered Details page. Return and check A15 before moving again.
4. Press **Play** to change B0's title and artwork and repeat the round trip.
5. Press **OK**, then **Back** with Details still pending. Check that the request
   was cancelled and A15 is focused. **Back** from Home releases both stacks.

```bash
npm --prefix test/rigs run test:journeys:web -- navigation/solid-journey.test.ts
```

See the [consumer guide](../website/docs/native-development-roku-solid.md) to
run these two app files with installed packages.

## Poster Wake

Open **Poster Wake** in the collection rigs. Press OK to run
`hibernateView()` and `wakeView()` on a retained row of four
[Lorem Picsum](https://picsum.photos/) photos. The screen samples native
Poster states until all four are ready or 12 seconds have elapsed. This
exercises the collection lifecycle without waiting for system standby.

For a repeatable stalled request, reserve the Roku, install the rig app and
start the fixture from the repository root on a host reachable by the Roku.

```sh
node test/rigs/runner/poster-wake-server.mjs <host-ip> <roku-ip>
```

After the server prints Ready, exit the app with Home. Launch it again with
the two arguments below. Substitute the host address and use a new run name
in the URL for each launch to avoid a cached response.

```text
defaultSpringboardRig=Poster Wake
posterWakeBase=http://<host-ip>:18962/run1
```

The fixture holds the first request for collection photo 2 and, separately,
slide B. Use a Roku package with `sdk_instant_resume=1` and the default scene.

1. When three photos appear, press OK to cycle the collection and start the
   two-slide renderer. Check that A is ready and B is loading. Ordinary
   navigation should leave photo 2 pending.
2. Press Home before the requests time out, then reopen the retained app.
   Expect four ready photos and two ready slides. Press Right to view B.
   Check the fixture for one additional request each for photo 2 and B.
   Check the rig's URI logs for an unchanged A binding. Roku can refetch
   artwork independently of URI changes.
3. Repeat with a fresh run name. After OK, press Down before Home to arm
   recycling. When suspend clears B, the renderer binds B to an empty image
   through `nodePool.bindPosterUri`. After resume, Right should show an
   empty slide and the server should see no second request for B.

For a physical standby run, start the same rig, press OK, then leave the
device idle until its native screensaver starts and the Roku reports automatic
standby. Use the Roku remote to wake and reopen the retained rig. Record the
power states and post-wake artwork before pressing Right to show B. Press Up
to scroll to the last four photos, then Up again to return to the first four.
The rig samples the expected URI at each index and logs its mismatch count.
Repeat the full idle/wake cycle on a physical Roku. The request may finish or
time out before standby if the device's screensaver delay exceeds the fixture
hold; record the observed load states. For a controlled pending request at
screensaver entry, set the launch argument `posterWakeScreensaverDelay` to the
configured screensaver delay (`1min`, `5min`, or `10min`). OK schedules a new
pair of held requests 15 seconds before that deadline, using fresh fixture
run names without further remote input.

Stop the server with Ctrl+C. Custom scenes should call
`suspendLoadingPosters()` on the view fragment provider and node pool before
hibernating views on system suspend, then `resumeLoadingPosters()` on both
after waking views on system resume.

## ViewModel Cascade

Open **ViewModel Cascade** in Data, or launch with
`defaultSpringboardRig=ViewModel%20Cascade`. The view holds a screen model, the
screen model observes a playback model, and the playback model observes a
player. The view reads only its own model, so each button changes the player
and the headline still updates two levels up.

On start the model runs a self-check with no view attached and prints one
`PASS` or `FAIL` line per behaviour on screen and in the log with the
`[VM-CASCADE]` prefix, ending in `RESULT passed=N failed=M`. The checks cover
initialised `@observableField` and `@observable` fields, reassignment, clearing,
`dispose()` and `resumeObserving()`, per-class field lists, accessor overrides
that forward through `super`, and contract actions. The same checks run in
`viewmodel-cascade-models.test.ts`.

The view has no key handler. **Play** advances the player and **Rewind** asks
for focus on the first button; both are handled in the model's `onKey`. Moving
focus with the remote calls the model's `focused`, shown as `Focus reported`.
**Focus "Swap"** sends a focus request from the model; it works every time,
including when the same target is requested twice.

The initialiser and `super` accessor checks need compiler 1.53.0 or later.

## Caption Render Area

Open **Caption Render Area** in Video, or launch with
`defaultSpringboardRig=Caption%20Render%20Area`. The fullscreen `VideoPlayer`
plays [Sintel](https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/dash.mpd)
muted with its English captions enabled. Press **OK** to cycle lower, upper,
and default placement. Default removes the declarative `captionRenderArea`
prop so `VideoPlayer` restores native defaults. Press **Replay** to seek to
105 seconds, just before the first dialogue; **Back** exits.

Native caption positioning requires Roku OS 15.3+. Browser emulation stores
the requested bounds and keeps its existing caption placement. The browser
DASH player currently starts this stream at zero despite `playStart: 105`;
use Replay to reach the dialogue. The stream and its
[English WebVTT](https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/s-eng.webvtt)
were checked for playback and real caption cues in Chromium. Native placement
still requires physical Roku verification.

## Poster Effect

Open **Poster Effect** in Images, or launch with
`defaultSpringboardRig=Poster%20Effect`. Eight local-image examples compare
bitmap shader preparation, rounded and per-corner edges, border padding,
linear/radial gradients, and a gradient border. **Mutate effect**, **Replace
effect**, **Remove effect**, and **Restore effect** change the second image.
For portable behavior, follow the [Poster documentation](https://developer.roku.com/dev/docs/poster):
set `shaderCompatible` before `uri`. The browser enforces this requirement, so
its first and third images retain square corners. On Roku 3820EU2 running
OS 16.0.4 build 852, both images also render rounded. Separate probes reproduced
this exception with distinct image URIs and with Effect attached only after
the bitmap was ready. The device journey records these corner pixels without
requiring the undocumented exception on other models or OS builds.

On the tested Roku OS 16.0.4 build 852, four corner radii run clockwise from
top left, and the native default `gradientRadius` is `[0.5, 0.5]`. These differ
from [Roku's Effect documentation](https://developer.roku.com/dev/docs/effect), which currently starts at top right and
lists a scalar `1.0` default. The rig and browser implementation follow the
observed device values; the status report records the actual default.

```bash
npm --prefix test/rigs run test:journeys:web -- scenegraph/poster-effect.test.ts
```

The journey verifies loaded bitmaps, field changes, and pixels for corner
geometry, borders, gradients, mutation, replacement, removal, and restoration.
It captures each rendering state and enforces negative shader-preparation
cases on the browser. For physical Roku, run the same
journey with `HS_TEST_PLATFORM=roku`, `HS_TEST_TARGET=device`, the supported
Roku IP/password variables, and a device-reachable asset/debug host. Effect
rendering requires Roku OS 16 and `Effect.supported` to be true. Older or
unsupported devices show ordinary images and a capability explanation; the
journey records that screen and marks effect rendering as skipped.

## Button Shadows

Open **Button Shadows** in Images, or launch with
`defaultSpringboardRig=Button%20Shadows`. This separate Hosanna TypeScript proof
keeps the standalone [BrightScript reference](../test/roku-effect-native/README.md)
available for comparison. The native host is not embedded or called by this rig.

The nine presets use the same reviewed Figma surface data and translucent probe.
Six panels compare the compiled image baseline, a native linear shadow under a
compiled surface, a fully native linear candidate, separate shadow/surface
Posters, a hybrid radial candidate, and a fully native radial candidate.
Hosanna `Rectangle.effectStyleKey` creates the native Effects; native faces,
borders, highlights and the arrow use Rectangles. Hybrid references use Hosanna
`Image` and the translucent probe uses `Mask`. No runtime bitmap drawing or
framework implementation is added to the rig.

- Gallery: D-pad selects a preset; OK opens its comparisons; Play cycles methods.
- Comparison: Left/Right changes preset; OK toggles 688 px width; Play toggles bevel.
- Forward switches native-only/hybrid views and retains the preset.
- Rewind cycles authored shadows, explicitly labelled 4x diagnostic opacity,
  outer shadows off, and shadows only.
- Up in comparisons (Options in the gallery) forces Effects off. Hybrids use
  image fallback; fully native candidates show a disabled message.
- Down in comparisons (Replay in the gallery) switches the backdrop.
- Back returns to the gallery, then exits the screen.

`buttonShadowReport` audits the actual native candidate renderer subtrees, with
`assets=0` (Poster/MaskGroup count) required in both native comparison panels and all nine tiles
of the native gallery. This refers to those candidate subtrees; the shared rig
app still contains other proofs, assets and framework controls.

Gradient falloff and inset highlights approximate the source, and backdrop blur
is omitted. Transparent native candidates restore only the known flat/striped
fixture backdrop with rounded Rectangles; this is not arbitrary backdrop
sampling. The compiled image baseline is not an exact Figma export.

To regenerate the Hosanna fixture settings and hybrid reference assets after
changing the standalone experiment's data:

```bash
npm --prefix rigs run assets:button-shadows
npm --prefix rigs run generate
npm --prefix test/rigs run test:journeys:web -- scenegraph/button-shadows.test.ts
```

The sync script invokes the Hosanna Tools shape compiler and copies its output.
Both PNG output folders are ignored by Git. Build, generation, browser launch,
asset precompile and boundary-test commands prepare them automatically. Disposable
regression hosts prepare their own fixtures after dependency installation.
Native candidates use the public Effect configuration API without precompiled
shapes or masks. Launch the shared app with its normal device-reachable
development asset host for the other rigs' app-level bundle requirements.

## Dedicated video Task

Open **Dedicated video Task** in the Async group. A single `video` Task owns
the shared Video while its context accepts sequenced Pause, Resume and Stop
requests. The report checks node identity, command acknowledgements, the
foreground player lock, default-pool responsiveness, early Stop and cleanup.
The Video renderer is retained until the session command completes.

Run the focused journey from the repository root:

```bash
npm --prefix test/rigs run test:journeys:web -- scenegraph/video-task.test.ts
```

For playback and real HTTP proof, set `HS_TEST_STREAM_BASE_URL` to a fixture
server containing `contract/sample.mp4` and `contract/sample.vtt`. The latter
must begin with `WEBVTT`. The journey passes this URL explicitly when reopening
the rig. Without that variable it checks the command contract without claiming
media decoding or HTTP coverage.

For the same journey on an authorized Roku, set `HS_TEST_PLATFORM=roku`,
`HS_TEST_TARGET=device`, `HOSANNA_ROKU_DEVICE_IP` and the existing supported
developer-password environment variable. Use a fixture URL reachable from the
Roku, and set `HS_TEST_DEBUG_HOST` if automatic host selection is unsuitable.
The run builds and sideloads the development channel.
The Roku journey selects the existing integration compiler configuration so
the debugger's native component is packaged. The host also needs its generated
`public/asset-bundles` available at `assetServer.baseUrl`; when using a retained
regression runtime, serve that runtime's `public/` directory at the configured
address before launch.

The observer cleanup check keeps one shared probe node across sessions. A live
signal must reach both its foreground callback and the Task's private port.
After completion, the foreground receives a new signal and asks the same Task
to drain its retained old port: that exact signal must be absent, and the port
must reach empty. Restart must deliver another signal through the fresh port.
This checks native scoped observer removal as well as session completion.

The rig registers its Task ports with `observeFieldScopedEx`. The native cleanup
proof requires a compiler whose port-observer helper tracks those registrations
and calls native `unobserveFieldScoped` even when the
field has no registered callback. Roku supports the Ex port API from OS 12;
this journey passed on OS 15.3.4. The older `observeFieldScoped(field, port)`
overload leaked the post-cleanup probe on that device. The compiler's legacy
fallback has not passed this cleanup proof. The explicit Ex API returns `false`
without registering on runtimes that do not support it.

The journey checks runtime errors from the first video-session request across
all log levels, because Roku console error headlines can arrive at info level.
This does not certify a clean host startup: the baseline springboard calls
`GetPlatform()` when adding browser-only examples, which throws on Roku before
the direct rig launch. That existing host issue is separate from the video
session assertions and is not filtered out of a session's logs.

## Roku asset rendering regression

Open **Roku Asset Rendering** in the Images group, or launch with
`defaultSpringboardRig=Roku%20Asset%20Rendering`. The rig compares embedded
and bundled transparent borders and blurred shadows. Three icon masks use
white-pixel Posters with theme tint, including `@res` and data-bound mask size.
The Rectangle control records Roku firmware behaviour and is not a pass condition.

After capturing the physical Roku at native 1920 × 1080 resolution, run:

```bash
npm --prefix test/rigs run test:assets:roku -- /absolute/path/to/capture.png
```

The proof includes data-bound 56px arrows and 302 × 454px cards with 64px corners.
The image checks assert arrow face size/position independently of shadow padding,
matching logo/card mask and border curves, and the existing icon-mask and shadow checks.
Run it with tooling that includes smooth raster edges and an SDK that preserves
compiled shape offsets during data and function binding.

The Roku portal can return JPEG screenshots which the test client normalizes to
PNG. Logo/card inside and outside checks classify the known fixture colors at
fixed positions, avoiding false failures from compression ringing. The white
contour, arrow-size, and shadow checks retain their existing pixel bounds.


This fails for filled logo borders, hard shadows, missing icons, and solid
icon squares. Compile the assets with the Hosanna Tools border/blur fix and
serve the generated bundle before capturing; old tooling intentionally fails
this proof. The visual check does not alter the semantic browser CI contract.

## Font reload through the existing pools

Run `npm --prefix rigs run dev:browser` from the framework root, then open
**Font Reload** in the Styles group, or use
`?defaultSpringboardRig=Font%20Reload`. The rig uses bundled fonts and no remote
service. Preset A is Poppins Regular 24; B is Bitter Medium 38.

1. Observe the Label, SimpleLabel and DynamicCell text in A.
2. Select **Release samples**, then **Apply B and reuse**.
3. Select **Check reuse**. Both view identity checks should read true, and all
   three rendered lines should use the larger serif font.
4. Release again, apply A, and check reuse. All lines should return to Poppins.

The alias `theme.fonts.fontReloadProof` and `cells.fontReloadProof` stay the same.
The buttons use public AppConfig branch update/reset and the normal declarative
view removal/recreation path. The rig does not clear font, instance or fragment
pools. The changed style-layout revision must invalidate a retained cell fragment.
Capture screenshots of A/B/restored A and a video of these real button actions.
The framework font-manager, Label, SimpleLabel and DynamicCell regression tests
cover the cache contracts separately from this visual proof.

## Fragment shape focus geometry

Open **Fragment Shape Focus** in View Fragments. **Toggle focus** applies a
provider status without rebinding data, as CollectionView cells do. The badge
must remain behind its number. **Rebind size / position** alternates logical
bounds of `48 × 48 @ 32,32` and `72 × 64 @ 120,64`. The on-screen report reads
actual node geometry, subtracting compiled Roku shadow outsets, and shows
PASS only when all four values match the current data.

Run the focused journey:

```bash
npm --prefix test/rigs run test:journeys:web -- fragments/shape-focus-geometry.test.ts
```

Set `HS_TEST_VIDEO=1` and `HS_RIG_ARTIFACT_DIR` to a directory outside the
checkout to retain browser video proof. For an authorized Roku, use the same
journey with `HS_TEST_PLATFORM=roku`, `HS_TEST_TARGET=device`, the supported
Roku IP/password environment variables, and a reachable `HS_TEST_DEBUG_HOST`.
Serve the prepared host's generated `public/asset-bundles` at its configured
LAN asset address; capture the physical display with OBS for device video.
