# Testing the input-driven Roku clock

The default Roku build uses a repeating timer on Main. To test the
input-driven clock, add this setting to a local build configuration and
rebuild the channel.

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
loop builds ignore this setting.

## Hosts with an additional timer

If the Scene host already owns a repeating Timer for `hs_app_tick`, also
set `roku.hostFrameTimerField` to its name in the Scene script. For a timer
stored at `m.frameTimer`, the value is `"frameTimer"`. Use this only for
a timer dedicated to frame updates. The clock stops that timer and uses
a separate node so the host's fire observer stays inactive. If the configured field is
missing or is not a Timer, the current clock stays active.

## What to check on device

1. Start from the same screen and focus in both builds. After launch, press
   Right once, let the screen settle, hold Right and then release it.
   Verify that focus stops moving and that the next direction responds.
2. In a Perfetto trace, check that direct `hs_app_tick` callbacks from Main
   end during startup in the opt-in build. Look for key handling and Scene
   field callbacks when scrolling. A continuous stream of direct callbacks
   can indicate that a host still has its own frame timer.
3. Leave the screen idle. A static screen can stop ticking. Timed work arms
   a one-shot wakeup, and held input and animation keep frames running.
   Existing tickable services keep continuous frames unless they declare
   `ticksOnDemand` and request frames while busy. An animated screen may
   therefore continue ticking at rest.
4. Verify that a Task result delivered during idle updates the UI. Task
   execution, request and result formats, and background scheduling stay
   unchanged. Only the UI queue requests a frame on arrival.
