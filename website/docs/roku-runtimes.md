---
id: roku-runtimes
title: Roku runtimes and frame clocks
description: Choose the standard BrightScript clock, enable input-driven frames or try the experimental Hermes renderer on Roku.
---

# Roku runtimes and frame clocks

Start with a regular Roku build. The Hosanna Compiler (HSC) turns your
TypeScript into BrightScript. The **frame clock** decides when Hosanna
processes input, runs timers and updates the view tree. You can change that
schedule while keeping the same BrightScript runtime.

![The regular timer ticks continuously, the input-driven clock gives Main the input burst, and the Hermes UI schedules work in JavaScript.](/img/diagrams/roku-frame-scheduling.svg "diagram:roku-frame-scheduling")

| Goal | Where the UI runs | What drives frames | How to select it |
| --- | --- | --- | --- |
| Build a Roku app with the default clock | BrightScript and SceneGraph | A repeating timer on Roku's Main thread | Run `npm run build:roku` in the app starter. |
| Let a static screen sleep between updates | BrightScript and SceneGraph | Main during input, the Scene for other work | [Enable the input-driven clock](#enable-the-input-driven-clock) and rebuild. |
| Test a JavaScript UI on a device | Roku Hermes and SceneGraph | A JavaScript clock that wakes for input and scheduled work | [Stage a separate Hermes developer package](./roku-hermes.md) from a regular build. |
| Iterate on layout and focus locally | The Roku browser emulator | The browser's app loop | Run `npm run dev` in the starter. [Test on Roku](./environment-setup-building-for-roku.md) for timing and device behavior. |

[Hosanna UI 2.6.5 and Tools 5.4.0](./references-npm.md) support both
BrightScript clocks and experimental Hermes staging. For a hosted Solid
screen, [install Hosanna SolidJS once](./solid-install.md) and use the same
TSX on both runtimes.

[Compare CPU, memory and frame pacing](./roku-runtime-performance.md) for the
same scrolling scenario on all three device builds.

## Where Solid fits

You can use [Solid on Roku](./solid.md) with HSC. A hosted `SolidScreen`
shares the app's input and timer services. Generated calls to `setTimeout`
and `setInterval` use Hosanna's `TimerService` and clean up with their
reactive owner.

In a [standalone Solid project](./solid-standalone.md), your Scene owns the
app. For async projects, the standalone host uses a one-shot SceneGraph
timer to resume queued promise callbacks. It runs independently of the
BaseApp frame clock. Both Solid workflows run without Hermes.

[Hosanna SolidJS](./solid-install.md) adds optional hooks and components
to hosted screens. Build the regular app first, then
[stage the same screen for Hermes](./solid-first-screen.md#try-experimental-hermes).
Use the same extension names on both paths. The UI changes runtime and
the original BrightScript Task still runs background commands.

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

Check for `src/hosanna-bridge-targets/roku/RokuInputClock.ts` in your
installed SDK. If it is missing, use the [local starter setup](./workflow-local-toolchain.md).
You can skip the Solid dependencies and screens.

Merge the following into `build-config/dev.roku.json`.
Preserve your other [build settings](./javascript-runtime-build-config.mdx).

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
