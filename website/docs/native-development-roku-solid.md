---
id: native-development-roku-solid
title: Build a Solid app with tabs and shelves
description: Add the Journey screen to BaseApp and test navigation, resource cleanup and focus restoration across tabs.
---

import SolidWalkthrough from '@site/src/components/shared/SolidWalkthrough';

# Build a Solid app with tabs and shelves

**Journey** is an example of a hosted Solid screen with two tabs. Use
this pattern when a viewer should be able to search for something and
return to the exact card they left, even if data changed while they
were away.

You’ll add the screen to a [fresh Hosanna starter](#create-a-fresh-starter).
Its TypeScript host supplies the collection and tab histories through
callbacks. Solid draws the cards and the details page. To declare tabs
directly in TSX using the extension, see [Navigation, tabs and transitions](./solid-navigation.md).

## Watch the return to Home

This video previews the finished screen. **A15** is a card on the Home
shelf and **S1** is a result in the Search grid. The viewer opens A15,
switches to Search and selects S1. The hidden details page receives
**Result S1**. When the viewer returns and presses **Back**, A15 is still
in the second visible column.

<SolidWalkthrough clip="journey" title="Send a Search result to the hidden Details page, then return to card A15" />

## Create a fresh starter

Follow [the new app instructions](./solid-install.md#new-hosanna-app)
and stay in the new app's root. This example uses the installed Roku SDK
and leaves `solid-extensions` unset. To try a smaller example first, see the
[Solid counter](./solid.md#add-a-counter-to-baseapp). For an app that owns
its own Scene, see [Run a standalone Roku Solid app](./solid-standalone.md).

## Add a hosted screen

The starter has **Home** and **Browse**. To add **Journey**, download
the component and its host from the matching release. The final command
creates `hosanna.json` in a fresh app. If you already have that file,
skip the final command and merge `solid-entry` into it.

```bash
mkdir -p solid
rigs="https://raw.githubusercontent.com/TantaWowa/hosanna-ui/v2.6.5/rigs"
curl -fsSL "$rigs/solid/Journey.tsx" -o solid/Journey.tsx
curl -fsSL "$rigs/src/hosanna-ui-examples/rigs/solid/JourneyScreen.ts" -o src/app/JourneyScreen.ts
printf '%s\n' '{"solid-entry": "solid/Journey.tsx"}' > hosanna.json
```

In `src/app/AppShell.ts`, import the new screen and the starter’s catalog.
The catalog supplies the images for the example.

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
Run setup to generate the typed screen. Then check the app and build the
Roku package. Repeat setup after a clean install with `npm ci`.

```bash
npm run setup
npm run typecheck
npm run lint
npm test
npm run build:roku
```

## How the screens fit together

The TSX in `Journey.tsx` defines the tab bar, Home cells, Details request and
Search grid. The TypeScript host imports `Journey` from
`@hs-generated/solid/Journey` and connects those components to BaseApp.

- [`SolidScreen` and `mountSolidTabs`](./solid-api.md) keep a separate
  history for Home and Search. Down enters the selected tab. Back pops
  Details before closing the outer screen.
- Home uses [`mountSolidCollection` and `withSolidRowFocus`](./solid-collections.md)
  with hybrid movement and previous-item entry. Search uses
  [FlexGrid](./solid-collections.md#hosted-flexgrid) with
  `declineUnhandledNavigation` so Up can return to the tab bar.
- Details uses [`createResource`](./solid-api.md#load-data-with-createresource).
  Search can complete the request while Details is hidden. When Details
  closes early, cleanup resolves the request with `undefined` so the suspended
  load can finish. Dropping the resolver would leave the promise pending.

To remove the example, remove the button, imports, screen files and
`solid-entry`, restore the menu layout and run `npm run setup` again.

## Test in the emulator and on Roku {#run-the-same-app-twice}

From the app root, start the emulator and open the URL printed in the
terminal. Once generation finishes, [try the route below](#check-both-tabs).
If the emulator reloads during initial generation, start the route again
from **Home**. Stop the server with **Ctrl+C** when you finish.

```bash
npm run dev
```

For [device setup](./native-development-roku.md), use a developer-enabled
Roku. Reserve shared devices before connecting and release them afterward.
Set `ROKU_IP` from the active reservation and supply `ROKU_DEVPASSWORD`
through your secret store. Deploy the directory produced by `npm run build:roku`.

```bash
npx hst roku:run --ip "$ROKU_IP" --source-root platforms/roku/src --deploy-timeout-ms 60000
```

To repeat the device test on Hermes, [build the second package](./roku-runtimes.md#switch-runtimes).
You can keep the same Journey screen, button and catalog.

### Check both tabs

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

## What the original device test measured {#observed-on-the-candidate}

These measurements predate the npm release used above. The test used
local packages built from revision `dfce91c` with
Hosanna UI `2.6.3-next`, Tools `5.3.2`, ESLint plugin `2.1.0`, Node 24.17.0,
npm 11.13.0, TypeScript 5.9.3 and HSC 1.61.0 under its bundled Hosanna
Compiler Binary License. Verification also used Sharp 0.33.5 for artwork
and Playwright 1.66.1 for Edge.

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
