---
id: platforms-roku-capture
title: Roku capture limits
description: Choose a Roku reference for stills and motion using measured color, detail and timing errors from an HDMI capture path.
---

# Roku capture limits

Use the **Roku developer screenshot** for color, text and settled layout.
Use **HDMI video with device events** to check the direction and sequence
of motion. When the recording skips a required intermediate state, leave
that observation unmeasured. A 15 fps file can hold the same image for
nearly three seconds.

These measurements describe one Roku Ultra 4850X on OS 16.0.4, its
1920 × 1080 UI and the assigned `USB3.0 capture` input. They leave the
[64-sample scoring rules and results](./roku-sample-scorecard.md#scoring-rules)
unchanged.

## What survives in a still

At a chart time of **17,706 ms**, the
[native JPEG and HDMI frame](https://github.com/user-attachments/assets/336de661-1d74-4afb-bd7b-731f1d8bc52c)
show the same marker position. The JPEG preserved individual black and white
lines one scene pixel wide. In the recording those lines merged into
gray. A gray patch with RGB channels of 128 appeared as 128 in the JPEG
and 145 in the recording.

We compared 36 flat patches to their source colors, then compared the
recording to the native stills. For each patch we averaged a central
block, took each channel’s median over the trial and measured the largest
absolute channel difference on a 0–255 scale. All three trials gave the
same summary.

| Comparison | Mean across 36 patches | Largest difference |
| --- | ---: | ---: |
| Native JPEG against source | 0.22 | 1 |
| Recorded HDMI against native JPEG | 16.94 | 82 |

The recording added 82 red levels to cyan. Its patch centers varied by
at most one level from their own medians within each trial. A repeatable
color shift can still lead to a wrong conclusion about the simulator.

### Edges, ramps and color conversion

We inspected the first native still and the frame at five seconds in each
recording at their actual sizes. The 1920 × 1080 stills use JPEG 4:2:0.
The 1280 × 720 recordings retain two thirds of the samples along each axis.

| Detail | Native still | HDMI recording |
| --- | ---: | ---: |
| Rising crossings in 120 black and white one-pixel pairs | 120 | 1 |
| Rising crossings in 60 two-pixel pairs | 60 | 60 |
| Distinct levels in a 256-step gray ramp | 192 | 154–155 |
| Backward steps along that ramp | 0 | 16–24 |
| Largest ramp error | 1 | 20 |

The single crossing in the recording does not resolve a line pair.
The recordings encode full-range H.264 4:2:0 with the `bt470bg` matrix
tag. Black, middle gray and white on the ramp decoded to 4, 145 and 255,
respectively. Forcing BT.601 produced the same RGB bytes as the tagged
decode. Forcing BT.709 increased the mean patch difference from 16.89 to
18.31 at this frame. This check samples one pixel per patch, which
explains the small difference from the block medians above. The original
HDMI signal’s color range and matrix remain unverified.

## What the recording can show about motion

An offline channel drew a moving marker and a binary clock with 2 ms
units. We decoded every one of the 1,108 frames in three recordings.
The files had evenly spaced presentation timestamps at 15 fps. The
chart clock advanced **6.52 to 11.57 times per second** of recorded time.

| Trial | Frames | Distinct readings | Repeats | Changes/s | Longest hold |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 382 | 295 | 87 | 11.57 | 533 ms |
| 2 | 364 | 265 | 99 | 10.91 | 800 ms |
| 3 | 362 | 158 | 204 | 6.52 | 2,867 ms |

Trial 1 included five screenshot requests during the recording. Trials
2 and 3 took screenshots before and after recording. In the
[trial 3 excerpt](https://github.com/user-attachments/assets/416bca38-c380-40de-903e-0f622ff00e50),
the same reading occupied 43 frames from 3.47 to 6.33 seconds. Across
the full trial, 24.067 seconds passed between the first and last video
frames while the chart clock advanced only 18.368 seconds.

| Trial | 95th percentile positive clock step | Largest clock step |
| --- | ---: | ---: |
| 1 | 134 ms | 900 ms |
| 2 | 166 ms | 984 ms |
| 3 | 232 ms | 2,336 ms |

A hold measures elapsed time in the file. A clock step measures how far
the app’s clock advanced between visible changes. The recording cannot
tell us how many frames the Roku rendered, which stage dropped an update
or whether screenshot requests affected timing. Use ordered callbacks
and visible checkpoints together. Preserve gaps in the evidence.

## Can this input record lossless 1080p60?

**No.** The USB link negotiated 480 Mbit/s. Uncompressed 1080p60
at 16 bits per pixel needs 1,990,656,000 bit/s before transfer overhead.
Even 12-bit-per-pixel 4:2:0 would require 1,492,992,000 bit/s. The only
advertised 1080p60 transport uses Motion JPEG. Re-encoding that stream
losslessly cannot recover detail already lost.

The input advertised Motion JPEG at 60, 50, 30, 20 and 10 fps at **every**
size below. The table lists the separate uncompressed YUY2 rates. Rates
are rounded from the USB frame intervals.

| Dimensions | YUY2 frames per second |
| --- | --- |
| 1920 × 1080 and 1600 × 1200 | 10, 5 |
| 1360 × 768 | 20, 10 |
| 1280 × 1024 and 1280 × 960 | 15, 10 |
| 1280 × 720 and 1024 × 768 | 25, 10 |
| 800 × 600 | 30, 20, 10 |
| 720 × 576 | 50, 30, 20, 10 |
| 720 × 480 and 640 × 480 | 60, 30, 20, 10 |

AVFoundation listed the same 11 sizes with `420v` and `yuvs` pixel
formats. The selected format was 1280 × 720 `420v`. Device Deck’s camera
helper uses a 720p preset, discards late frames and emits sRGB JPEGs
at quality 0.85, leaving at least 1/15 second between emissions. We
measured the authorized recording path. A separate camera process lacked
authorization, so the sustained rate of a direct 1080p60 Motion JPEG
stream remains unmeasured.

## Reproduce the measurements

The January 2027 trials used the same offline chart on the Ultra and
in Edge 159.0.4402.72. Hosanna `5a4c187089` and brs-engine 2.7.4 with
brs-scenegraph 0.7.4 each matched all 36 patch centers at two checkpoints
and advanced the clock. The chart is a control outside the gallery.

From a checkout with the private signal kit, run the procedure in
`test/brs-preview/conformance/gallery-signal.md`. It checks the original
package, screenshots, video timestamps and marker values with FFmpeg
9.0.2 and Sharp 0.33.5. Keep new captures separate from this baseline.
Follow the [scorecard refresh guide](./contribute-scenegraph.md#refresh-the-sample-scorecard)
for actual app comparisons.
