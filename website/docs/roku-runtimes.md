---
id: roku-runtimes
title: Roku runtimes and frame clocks
description: Choose Hosanna on BrightScript or experimental Hermes, switch between builds of the same Roku app and choose when the UI updates.
---

# Roku runtimes and frame clocks

Start with **Hosanna on BrightScript** for a Roku app. To test the same
UI in JavaScript on a developer device, try **Hermes**. For a hosted app,
you can [switch back and forth](#switch-runtimes) without editing a screen.

The **runtime** determines how Roku executes your UI code. The **frame
clock** decides when the app processes input, runs timers and updates
the screen.

## Hosanna or Hermes? {#choose-a-runtime}

In a **hosted app**, Hosanna starts the app and routes input to the
active screen. Both builds keep that host, so you can reuse the same
screens, navigation, focus handling and background commands.

| Choose | How it works | When to use it |
| --- | --- | --- |
| **Hosanna on BrightScript** | The Hosanna Compiler (HSC) translates the app to BrightScript for SceneGraph 1.3. | Build and ship a Roku app. You can also try the [input-driven clock](#enable-the-input-driven-clock) to reduce work on idle screens. |
| **Hosanna on Hermes** | Roku’s Hermes engine runs the UI as JavaScript on SceneGraph 2.0. The original BrightScript Task still runs background commands. | Test the same UI on a developer-enabled Roku running OS 16 or later. The [experimental renderer](./roku-hermes.md#current-limits) supports a subset of Roku APIs and is for sideloading only during the beta. |

For day-to-day work, `npm run dev` opens the [Roku emulator](./platforms/roku-simulator-runtime.md)
in a browser. Use a device to compare the two Roku runtimes.

## Switch between Hosanna and Hermes {#switch-runtimes}

**Choose the package when you launch the app.** Keep your TSX, imports
and installed extensions. Build both packages once, then **sideload**
the one you want to test. Sideloading replaces the development channel
on the Roku and restarts the app. In-memory state such as the current
focus starts over.

### Build both packages once

Start in the [app starter](./solid-install.md#new-hosanna-app) with
Hosanna UI 2.6.5 and Tools 5.4.0. The SolidJS install includes the
tooling for both builds. For an app without Solid, follow the
[Hermes prerequisites](./roku-hermes.md#prepare-the-two-projects).

Keep the starter’s regular timer loop and leave `roku.inputDrivenClock`
off. Run these commands in the app folder. They build the standard
package and create a separate Hermes copy. Keep this terminal open so
both folder names stay available.

```bash
npm run setup
npm run build:roku
hosanna="platforms/roku/src"
trial="$(mktemp -d)"
hermes="$trial/renderer"
npx hst roku:hermes --input "$hosanna" --output "$hermes" \
  --entry 'src/app/StarterApp.ts#StarterApp'
```

For another app, [supply its entry and build directory](./roku-hermes.md#stage-the-javascript-package).
The original package stays in place. After changing the app or its build
settings, repeat this block to create a matching pair in a fresh directory.

### Choose which one to run

[Prepare the device](./environment-setup-building-for-roku.md#prepare-a-device).
Export `ROKU_IP` and `ROKU_DEVPASSWORD` in the same terminal. Keep the
password private. On shared hardware, reserve the device first, use the
leased address and release it when finished, including on failure.

Start with **Hosanna on BrightScript**.

```bash
npx hst roku:run --source-root "$hosanna"
```

To run **Hermes**, change only the folder passed to `--source-root`.

```bash
npx hst roku:run --source-root "$hermes"
```

To switch back, run the command with `"$hosanna"` again. You can reuse
both commands until the app changes.

To verify Hermes, append `--log-output` and look for `HS_JS_READY` in
the [device console](./roku-hermes.md#sideload-and-check-the-result).
Check the same screen, key presses and Task results on both builds.
Stop log streaming with **Ctrl+C** before switching again.

## Choose a frame clock

The starter uses the **regular clock** by default. If a screen spends
most of its time waiting for input, try the **input-driven clock** on
BrightScript. Both run the same UI code. Hermes schedules frames in
JavaScript after launch, so the BrightScript clock setting doesn’t select
Hermes.

![The regular timer ticks continuously, the input-driven clock gives Main the input burst, and the Hermes UI schedules work in JavaScript.](/img/diagrams/roku-frame-scheduling.svg "diagram:roku-frame-scheduling")

[Compare CPU, memory and frame pacing](./roku-runtime-performance.md) for
the same scrolling scenario on all three device builds.

## Where Solid fits

A [hosted Solid screen](./solid-first-screen.md) shares the app's input
and timer services. Generated calls to `setTimeout` and `setInterval` use
Hosanna's `TimerService` and clean up with their reactive owner.
[Hosanna SolidJS](./solid-install.md) adds optional hooks and components
to that screen. Both packages above use the same extension names.

In a [standalone Solid project](./solid-standalone.md), your Scene owns
the app. For async projects, a one-shot SceneGraph timer resumes queued
promise callbacks independently of the `BaseApp` frame clock. The switch
above requires a Hosanna app entry and its native Task. A standalone
project has its own build process.

## How the regular clock works

The starter sets a repeating 16 ms timer on Main. Each time it fires, Main calls
`hs_app_tick` on the Scene. The app checks timers, processes input and
applies view and focus changes even when the screen has been idle. The
timer interval is a scheduling target. Measure frame delivery on hardware.

For custom hosts, check `buildFlags` in the Roku compiler project. The
starter sets both `ROKU_RENDER_LOOP_EVENT` and `ROKU_RENDER_LOOP_MAIN_THREAD`
to `false`, selecting the timer loop. The Main-thread option takes precedence
and ticks the app directly on Main. The event option calls the Scene after
each message wait. Both alternatives bypass the input-driven clock and are
ineligible for Hermes staging.

## Enable the input-driven clock

Use the [app starter](./environment-setup-getting-started.md) with
[Hosanna UI 2.6.5 and Tools 5.4.0](./references-npm.md#distribution-roles).
This option works with or without Solid. Merge the setting into
`build-config/dev.roku.json` and preserve your other
[build settings](./javascript-runtime-build-config.mdx).

```json
{
  "roku": {
    "inputDrivenClock": true
  }
}
```

Rebuild with `npm run build:roku`. Check that
`platforms/roku/src/assets/meta/build-config.json` contains the JSON boolean
`true`. The string `"true"` leaves the regular clock in place. [Sideload the
new build](./environment-setup-building-for-roku.md#build-and-deploy). To
switch back, set the value to `false` or remove it and rebuild. The browser
emulator ignores this setting.

### What wakes a screen

- **At rest**, Main stops its repeating timer. The Scene can sleep, schedule
  a one-shot timer for the next deadline or keep ticking for active work.
- **On remote input**, the Scene stops its timer before Main starts its
  16 ms timer. An ordinary tap delivers `Press` and `Release` on key-up.
  A hold reaches `LongPress` after 500 ms, followed by updates until release
  or cancellation. See [remote input](./ui-and-interaction-handling-remote-control.md).
- **After input**, Main stops its timer once the app finishes requesting
  follow-up frames. The Scene waits for confirmation, checks for new input
  and recalculates the next deadline. A pending timeout can wait with the
  Main timer stopped.

Views, collection movement, timers and incoming [Task results](./ui-and-interaction-background-commands.md)
request their own updates. Screen code needs no manual frame requests.
Background commands still execute in the Task.

![The Scene stops its timer, starts Main ticks and waits for Main to stop before scheduling its next deadline.](/img/diagrams/roku-input-clock-handoff.svg "diagram:roku-input-clock-handoff")

### Custom tickables and Scene hosts

A registered `ITickable` keeps frames running by default. Unregister it
when work ends or its view disappears or is reused. A spinner left
registered can keep the entire app awake.

Set `readonly ticksOnDemand = true` only when your tickable can request
its first frame as work starts and call
`timerService.frameClock?.requestFrame()` again inside `_tick` while work
remains. On a sleeping clock, the next frame may otherwise wait until
another input or timer wakes the app.

For a custom scheduler, `TimerService.nextFrameDelay()` returns `0` for
immediate work, a positive delay in milliseconds for the next deadline
or `-1` when there is no work. The optional
<a href="/hosanna-ui/api/interfaces/Bridge_common.TimerService.IFrameClock.html" data-noBrokenLinkCheck>IFrameClock</a>
has `start()` and `stop()` for its lifetime, `requestFrame()` for pending
work and `timersChanged()` to recalculate deadlines.

Keep your Scene's `hs_app_tick` callback and reserve the `hsMainClock`
field for Hosanna. The framework adds it at runtime. If your custom Scene
also has a repeating timer dedicated to calling `hs_app_tick`, check its
creation and `fire` observer. For a timer stored at `m.frameTimer`, add
`"hostFrameTimerField": "frameTimer"` inside `roku`. Hosanna stops that
timer and creates a separate one. A missing or invalid configured field
leaves the current clock in place. Leave this setting out for the starter
and for timers shared with other work.

## Compare both clocks on one Roku

Use the same device, app data and starting focus for both builds.

1. Pause on a static row, tap Right, hold Right, release and reverse
   direction. Check the final card and that movement stops on release.
2. Let a delayed Task result and a timeout arrive while the screen is idle.
   Both should update the UI without another key press.
3. With the input-driven clock enabled, inspect a trace for `hsMainClock`
   notifications during input. The Scene frame timer should be stopped at
   that point. After movement ends, check both timers for recurring work.
   Animations and continuous tickables can still keep the Scene active.

If the two clocks give different focus or timing results, see
[how to report and reproduce a runtime issue](./solid-contributing.md#report-a-gap).
