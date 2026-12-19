---
id: native-development-roku-solid
title: Roku Solid screens in Hosanna
description: Run a standalone Roku Solid project or host a screen in BaseApp with independent tabs, FlexGrid and CollectionView row focus.
---

# Roku Solid screens in Hosanna

You can keep your Roku SDK imports and add Hosanna one screen at a time.
Start with **standalone generation** if your existing app owns its Scene.
Choose a **hosted screen** when you want BaseApp to manage launch arguments,
navigation, input and cleanup. Both paths use HSC to emit BrightScript for
SceneGraph 1.3. The browser emulates Roku for development.

The hosted walkthrough opens a two-row Home collection, pushes Details, and
visits a Search grid. Back should return to the same card at the same scroll
offset, even when data changes while Home is covered.

## Install the candidate in a fresh starter

This walkthrough uses **local candidate archives**. The measured run used
Hosanna UI `2.6.3-next`, Tools `5.3.2` and the ESLint plugin `2.1.0` built
from revision `dfce91c`. That revision includes both walkthrough files.
To build everything below, use a clean Hosanna UI checkout containing the
Solid Journey screen. Published packages with matching numbers can differ.
The candidate linter recognizes the public `@hs-generated/solid/` import.
Keep all three archives together with the app's lockfile. See
[framework installation](./workflow-sdk-source-distribution.md) for npm SDK setup.

The run used Node 24.17.0, npm 11.13.0, TypeScript 5.9.3 and `@tantawowa/hsc`
1.61.0 under its bundled Hosanna Compiler Binary License. Run from the repository
root in one shell.

```bash
repo="$PWD"
proof="$(mktemp -d)"
mkdir "$proof/packs" "$proof/scaffold"
npm ci
npm run monorepo:bootstrap
node scripts/monorepo.mjs pack tools
GITHUB_SHA="$(git rev-parse HEAD)" node scripts/monorepo.mjs build eslint-plugin
node scripts/monorepo.mjs pack eslint-plugin
cp artifacts/monorepo-packages/tools/*.tgz "$proof/packs/"
cp artifacts/monorepo-packages/eslint-plugin/*.tgz "$proof/packs/"
npm run package:source -- --out-dir "$proof/packs"
```

If you already have the three archives, start here with `proof` set to a fresh
directory containing `packs/` and an empty `scaffold/`. For the hosted walkthrough
put the supplied `Journey.tsx` and `JourneyScreen.ts` in `$proof/screens/`.
You can skip the standalone section entirely.

The verification install pins Sharp for comparing artwork pixels and Playwright
for driving Edge. Omit those two test dependencies if you only run the app.

```bash
cd "$proof/scaffold"
npm install --no-fund --no-audit ../packs/tantawowa-hosanna-tools-*.tgz
./node_modules/.bin/hst template:create "$proof/consumer" --template app --no-install --no-git
cd "$proof/consumer"
npm install --no-fund --no-audit --save-dev --save-exact ../packs/*.tgz \
  @roku-sdk/solid@2.20.0 @roku-sdk/components@2.20.0 \
  @roku-sdk/navigation@2.20.0 @roku-sdk/rsg-ts@2.20.0 @roku-sdk/flex-grid@3.5.0 \
  sharp@0.33.5 playwright@1.66.1
```

## Keep your standalone Scene

For an existing project, use the installed CLI from the consumer directory.
The following example uses the [RSG SDK v2.20.0](https://gitlab.com/rokudev/rsg-sdk/-/tree/v2.20.0/examples)
baseline app. Set `sdk` to your local checkout of that tag.

```bash
npx hst generate:solid "$sdk/examples/baseline-app/src/index.ts" \
  --project --outDir "$proof/packed-project"
```

Inspect `solid-project.json` for registered anchors, reachable modules and
required adapters. Generation alone produces no launchable package. To build
the unmodified baseline with a SceneGraph host and manifest, use the
standalone build harness from the source checkout. This optional step requires
`repo` set to that checkout's absolute path.

```bash
cd "$repo"
SOLID_OUTPUT="$proof/standalone" node test/solid-catalog/build.mjs "$sdk" baseline-app flex-grid/helloworld
cd "$proof/consumer"
```

The baseline ZIP displays **Baseline App / Roku RSG**. Use its full path
`"$proof/standalone/baseline-app.zip"` as the `--app-package` argument
in the device command below. Keep your app's own packaging and required
assets when migrating an existing project.

## Add a hosted screen

The starter already has a Home and Browse menu. From `$proof/consumer`, copy
only the two authored files from the rig. The SDK supplies the runtime.

```bash
mkdir -p solid
if test -d "$proof/screens"; then
  cp "$proof/screens/Journey.tsx" solid/
  cp "$proof/screens/JourneyScreen.ts" src/app/
else
  cp "$repo/rigs/solid/Journey.tsx" solid/
  cp "$repo/rigs/src/hosanna-ui-examples/rigs/solid/JourneyScreen.ts" src/app/
fi
printf '%s\n' '{"solid-entry": "solid/Journey.tsx"}' > hosanna.json
```

For an existing app, merge `solid-entry` into `hosanna.json`. Keep TSX and
its local modules together. In `src/app/AppShell.ts`, add these imports.

```ts
import { JourneyScreen } from '@hs-src/app/JourneyScreen';
import { catalog } from '@hs-src/app/catalog';
```

Append this button to the `mainMenu` HGroup after Browse. The starter's
`cells.starter.card` key selects its existing cell settings.

```ts
Button({ id: 'menuJourney', text: 'Journey', styleKey: 'starter.menuButton' })
  .onClick(() => this.present(JourneyScreen(catalog.map(item => item.imageUrl), 'cells.starter.card'), { animated: false })),
```

In `assets/meta/app.config.json`, set `starter.menu.normal.translation`
to `[1142, 58]` and `starter.menu.normal.width` to `682` to fit three buttons.
Generate the typed screen and check both a first install and a clean reinstall.

```bash
npm run setup
npm run typecheck
npm run lint
npm test
npm ci --no-fund --no-audit
npm run setup
npm run typecheck
npx hsc --version
node -e "for (const p of ['src/hosanna-solid','node_modules/.bin/hst']) console.log(require('node:fs').realpathSync(p))"
npm run build:browser
npm run build:roku
```

`npm run setup` runs `hst sdk:install` and `hst generate:all --rootFolder ./src`.
Both printed paths should resolve under this consumer's `node_modules/@tantawowa`,
inside `hosanna-ui` and `hosanna-tools` respectively. Check
`node_modules/@tantawowa/hosanna-ui/dist-manifest.json` for the source commit.
Running `npm ci` again requires another `npm run setup`.

## Choose the controls

`Journey.tsx` keeps named imports from `@roku-sdk/solid`, `@roku-sdk/navigation`
and `@roku-sdk/flex-grid`. Its host, `JourneyScreen.ts`, imports `Journey` from
`@hs-generated/solid/Journey`. Keep app services and Hosanna calls in this
TypeScript host.

| Need | Use |
| --- | --- |
| Present a screen | `SolidScreen({ component })` from `@hs-src/hosanna-solid/SolidScreen`. The component receives `launchArgs`, `onKey` and `dismiss`. Return `true` to consume a key, `false` to pass it on. |
| Independent histories | `mountSolidTabs` from `@hs-src/hosanna-solid/SolidTabs`. Give each `{ id, screen }` a unique nonempty ID. The optional `tabBar` receives `selectedTab()` and `selectTab(id)`. With `skipFocusOnTabChange: true`, switching leaves focus in the bar until Down. |
| Details above Home | Read `ScreenControllerContext` with `useContext` inside the tab. `pushScreen` covers the current page, `popScreen` reveals it, `setScreen` replaces the top and `resetScreen` clears history. Back pops the active stack first. |
| Native Home rows | Pass the data source and cell templates to `mountSolidCollection` from `@hs-src/hosanna-solid/SolidCollectionView`. Use `withSolidRowFocus` from the same module on each row's settings. |
| Standard Search grid | Keep `defineFlexGrid` or `createFlexGrid`, a stable `focusId` and `getCellComponent`. Use `declineUnhandledNavigation` to let Up reach the bar at the top edge. Return `true` when `onItemSelected` handles OK. |

For a native row, the host applies `withSolidRowFocus(settings, { animation: 'hybrid', entry: 'previous' })`.
Hybrid also accepts `leadingEdge`. Floating accepts `previous` or `closest`.
Omit the options to preserve existing settings. Set vertical movement separately
on the collection with `verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid`.

Tabs supply the root focus boundary when needed. A screen without tabs can
put `ScreenControllerProvider` inside `RootFocusBoundary` and use
`useFocusable` and `useFocusActions` to manage focus. Give `createResource`
an app-owned request. The screen keeps its state while hidden. Use `onCleanup`
to finish or cancel external work when it closes. In this walkthrough
`settle()` resolves an unanswered request with `undefined` so the suspended
load can finish. Dropping the resolver alone leaves the promise pending.

To remove Solid from the starter, remove the button, imports, screen files
and `solid-entry`, then run `npm run setup` again.

### Hosted grid limits

The hosted grid uses one CollectionView for movement and recycling. Supply
`rows` or `updateRows`, resize with `setNumRows` and navigate with `jumpTo`.
An undefined row shows loading cells. An empty array hides a loaded row.
A pending jump waits for data unless `allowJumpOnEmpty` is set. Moving focus
cancels the pending jump.

Keep the Roku packages at 2.20.0. Use FlexGrid 3.5.0 for the walkthrough and
3.x SDK examples. The adapter also supports FlexGrid 2.20.0. Choose fixed
or floating axes and geometry at mount. Hosted grids reject nested grids,
key delegates, shared pools, buffer overrides, custom strategies or plugins,
multiple highlights, `captureKeyPress`, debug viewports, per-column widths,
non-top alignment, `hideOnSmoothScroll`, custom easing and live geometry changes.

Held directions start at 500 ms. Other `smoothScrollConfig.holdDelay` values
produce a development warning. `msPerStep` changes the fast scroll duration.
Check animated highlight size changes on a physical Roku.

## Run the same app twice

From the consumer, start the emulator. Open the printed URL in a browser.
Add `&deviceChrome=off` to see just the app. Stop the dev server with Ctrl+C.

```bash
npm run dev -- --device rokufhd --no-open --non-interactive
```

For [device setup](./native-development-roku.md), use a developer-enabled
Roku. Reserve shared devices before connecting and release them afterward.
Set `ROKU_IP` from the active reservation and supply `ROKU_DEVPASSWORD`
through your secret store. Deploy the directory produced by `npm run build:roku`.

```bash
npx hst roku:run --app-package platforms/roku/src --deploy-timeout-ms 120000
```

Use the remote or the emulator's arrow keys, Enter for OK, Backspace for Back
and Space for Play.

1. From the regular starter, press **Up**, **Right** twice, then **OK** on
   Journey. Press **Down** to enter Home. Move **Right** 15 times.
2. Press **Down** to B0 and **Up** to A15. Check the focus border on the second
   visible card. Press **OK** to open Details.
3. Press **Up**, **Right**, **Down** to enter Search. Move **Right** to S1.
   Press **Up**, **Left**, **Down** to return to Details. The request is still
   pending. Press **Back** and check A15 before moving again.
4. Open Details and visit Search again. It remembers S1. Press **OK** to
   deliver the delayed result while Details is hidden. Return to Home, verify
   **Result S1** on Details and press **Back**.
5. Press **Play** on Home. B0 changes from an aurora to a forest and reads
   **B0 updated**. Repeat step 4 and check that only B0 changed.
6. Press **OK** and then **Back** without delivering a result. Check for one
   `[Journey] cancelled Details` message and the focus border on A15.
   Press **Back** from the shelf to release both tab stacks. Reopen Journey
   or launch the app again and enter Home to check A0 at offset zero.

## Observed on the candidate

Both the emulator and a leased **Roku Ultra 4850X, OS 16.0.4 build 853**
restored A15 at row 0, column 15 with offset **5,712** and local x **408**
in all three cases. These are 1920 × 1080 layout units. The pitch is 372 + 36,
so `15 × 408 − 408 = 5,712`. The focused artwork stayed in place across Back.
Lower-memory hardware was untested.

| Development run | Observation |
| --- | --- |
| Ultra input | 204 of 204 timed keys produced the expected callback exactly once. Median 51.1 ms, p95 266.8 ms, maximum 276.9 ms. |
| Back to A15 | 27 of 27 returns, including 10 early dismissals. Median 53.1 ms, maximum 62.4 ms. |
| Settled Home | 9 SceneGraph roots and 246 total nodes after five warmup trips, each of 12 more trips and a batch of 10 early dismissals. Resident memory rose from 30,856 to 31,008 KiB and stayed there from the seventh extra trip through the early dismissals. |
| Teardown | Both dismissals left 21 roots and 140 nodes without Journey card labels. Reopening started at A0, offset 0. Relaunch restored the starter’s 3 roots and 105 nodes. |

Timing runs from sending an ECP key to receiving the matching app log on port
8085. It includes transport and focus animation where applicable. Six starter
menu moves were outside this timing set. Display latency was unmeasured.

For each settled sample, check `sgnodes roots` and `sgnodes all` on port 8080
for the app's Scene, a complete response and matching declared and counted
nodes. Read the development channel's resident bytes from
`/query/chanperf?duration-seconds=1` and divide by 1,024.

Compare idle time with active use. An earlier run grew by 2,928 KiB over 12
trips. We also observed growth on the idle starter before opening Journey.
In a separate run of the final app, the measurement script left garbage
collection to the app and Roku. Memory held at 29,828 KiB on the idle starter
and at 31,376 KiB on warmed Home over separate 78-second intervals.
Home stayed at 31,376 KiB at every five-trip sample through 60 more trips
and for another 78 seconds at rest. The full counts remained 9 roots and
246 nodes at trips 20, 40 and 60. All 606 timed inputs matched.
Establish a separate budget on each target device.

A separate diagnostic build called `RunGarbageCollector()` on the render
thread. After warmup, after 5, 10 and 15 more trips, and after ten early
dismissals, each first pass reported 7,357 BrightScript objects, 23 roots
and zero unreachable objects. The input and resident memory runs used the
original app without this probe.
