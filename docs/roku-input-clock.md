# Testing the input-driven Roku clock

The default Roku build uses a repeating timer on Main. With an SDK that
includes the input clock, merge this setting into the app's development
configuration (typically `build-config/dev.roku.json`). Keep any existing
settings under `roku`. Rebuild and sideload the channel.

```json
{
  "roku": {
    "inputDrivenClock": true
  }
}
```

Check the resolved `assets/meta/build-config.json` in the package. The
setting must be a JSON boolean. Remove it or set it to `false` to restore
the original clock. The browser emulator and the event and main-thread
loop builds ignore this setting. Check for an additional host timer below
before comparing performance.

## During input

Only one frame timer runs at a time. On startup Main stops its repeating
timer and signals the Scene. Scene can then render pending work, schedule
a deadline, or sleep.

When a remote key arrives, Scene stops its timer before asking Main to
start its 16 ms timer. The frames run through the same scheduler as
background work. Continued input or animation can request another frame.
When no follow-up frame is requested, Main stops its timer and confirms
the stop. Scene then checks for fresh input and recalculates deadlines.
An input arriving during the handoff goes to Main as soon as it stops.
A background timer alone does not extend an input burst.

Reserve the Scene field `hsMainClock` for the framework. It adds this
boolean field at runtime. Main writes `true` for a tick and `false` after stopping. The
field notifies on every write, including consecutive ticks. Custom hosts
keep their existing `hs_app_tick` implementation and Scene XML.

Taps are delivered on release. If a handler injects another key while
a tap is being delivered, the adapter finishes the original press and
release before processing the extra key.

## Who needs to request frames

App screens using normal Hosanna APIs need no new calls. The framework
handles remote input, invalidated views, timers, collection movement and
incoming HSC Task results. Leave background processing in the Task.

A custom tickable stays continuous by default. Unregister it when finished,
including when a view disappears or is reused. A spinner that outlives its
screen can keep the clock awake. Only opt a tickable into `ticksOnDemand`
if it can call `timerService.frameClock?.requestFrame()` when work starts
and again during a tick while work remains. Test completion after idle
with the flag both off and on.

## Hosts with an additional timer

If the Scene host already owns a repeating Timer for `hs_app_tick`, also
set `roku.hostFrameTimerField` to its name in the Scene script. For a timer
stored at `m.frameTimer`, the value is `"frameTimer"`. Use this only for
a timer dedicated to frame updates. The clock stops that timer and uses
a separate node so the host's fire observer stays inactive. If the configured field is
missing or is not a Timer, the current clock stays active. Set this field
once in the development config, then switch only `inputDrivenClock`.
Confirm the timer's creation and its `fire` observer in the Scene host.
Never choose a timer from its name alone or point this at a shared timer.

## What to check on device

1. Start from the same screen and focus in both builds. After launch, press
   Right once, let the screen settle, hold Right and then release it.
   Verify that focus stops moving and that the next direction responds.
2. In a Perfetto trace, check that direct Main calls to `hs_app_tick`
   stop after startup. During input look for `hsMainClock` field callbacks
   without concurrent Scene frame timer fires. After movement settles,
   check that the callbacks stop. Try fast taps and direction changes.
   Check both the press and release sequence and the final focus.
3. Leave the screen idle. A static screen can stop ticking. Timed work arms
   a one-shot wakeup, and held input and animation keep frames running.
   Existing tickable services keep continuous frames unless they declare
   `ticksOnDemand` and request frames while busy. An animated screen may
   therefore continue ticking at rest. Direct callback counts alone do
   not prove idle. Check for repeated Scene timer fires and for
   `roSGNode.AddReplace` errors on `duration` after scrolling stops. For
   a long one-shot, the timer must replace the short repeat period and
   still wake for the deadline.
4. Verify that a Task result delivered during idle updates the UI. Task
   execution, request and result formats, and background scheduling stay
   unchanged. Only the UI queue requests a frame on arrival.
