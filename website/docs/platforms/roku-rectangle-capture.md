---
id: platforms-roku-rectangle-capture
title: Rectangle edges and JPEG
description: Separate JPEG artifacts, SceneGraph rectangle placement and opacity differences in two original Roku samples.
---

# Rectangle edges and JPEG

**Hosanna now matches the interior blend within two RGB levels on the nested overlap.**
Both previews still fail the strict visual check on both samples.
JPEG compression can change hundreds of pixels along a colored edge.
It cannot explain why a flat patch well inside an overlap looks different.
The [64-sample scorecard](./roku-sample-scorecard.md#scoring-rules) keeps
every edge pixel, its original thresholds and its original results.

We replayed the unchanged [opaque siblings](/roku-comparisons?sample=ZORectanglesExample)
and [nested rectangles](/roku-comparisons?sample=PCRectanglesInheritExample)
from Roku samples `35f8dcb7`. A Roku Ultra 4850X on OS 16.0.4 and both Edge
previews used 1280 × 720 scenes with a 1920 × 1080 display profile, empty
launch arguments and no keys. The three rectangles kept their order and
position for 2.2 seconds. Each target returned byte-identical stills at both
checkpoints. These static scenes expose no navigation or callback sequence.

## Compare three measurements

The Ultra saved 4:2:0 JPEGs. Edge saved lossless PNGs. For the control,
Sharp 0.33.5 encoded each complete Edge frame once at quality 75 and 4:2:0
before cropping. Both quantization tables and the sampling matched the
device files. The Ultra’s encoder settings remain unknown.

- **Strict** compares Roku with the original Edge frame.
- **Same frame** compares that Edge frame with its own JPEG round trip.
- **Residual** compares Roku with that round trip. Use this to investigate
  differences. The strict result stands even when the residual is zero.

The table records the original Hosanna run at `f223b6f590`. Each cell
gives changed pixels in the red, green and blue regions in that order. Those regions overlap. Their areas are 10,800, 43,200 and 172,800
pixels. A change requires a difference above 24 in at least one RGB channel.
The 2% limits are 216, 864 and 3,456 pixels.

| Sample and preview | Strict | Same frame | Residual |
| --- | ---: | ---: | ---: |
| Siblings · Hosanna | 874 / 1,979 / 2,817 | 875 / 2,117 / 2,061 | 240 / 934 / 358 |
| Siblings · brs-engine | 874 / 1,979 / 2,817 | 875 / 2,117 / 2,063 | 240 / 918 / 370 |
| Nested · Hosanna | 820 / 822 / 268 | 642 / 999 / 497 | 0 / 543 / 227 |
| Nested · brs-engine | 820 / 866 / 310 | 644 / 1,054 / 545 | 0 / 319 / 193 |

In both previews, all 874 and 820 first-region changes lay within two
pixels of a rectangle edge. Outside that band the green region still had
five changed pixels for the siblings and two for the nested sample.
All blue-region changes lay in the band. A previous quality-85 experiment
also produced 874 changes. Matching the count alone cannot identify the cause.

## Check shape and opacity independently

We compared each pixel with the packaged background and expected fill
colors. The nearest color classified 208,800 foreground pixels in both
previews. The Ultra had 208,634 for the siblings and 208,965 for the nested
scene. On twelve exposed edge scans per scene, every transition was within
one pixel of its Edge position. Compression and faint fills can move the
classification boundary. The counts describe the observed images.

The nested blue child has 25% opacity under a 50% parent. In isolation
its apparent opacity was close to 12.5% on all three targets. On top of
green, **the earlier Hosanna build drew a bluer patch**. In a 16 × 16 block at (528, 312),
the per-channel differences stayed below the strict threshold.

| Nested blue over green | Mean RGB | Apparent opacity |
| --- | --- | ---: |
| Ultra | 65, 127, 116 | 12.50% |
| Hosanna before | 73, 117, 128 | 18.96% |
| Hosanna after | 66, 128, 118 | 12.72% |
| brs-engine | 66, 128, 118 | 12.72% |

We estimated opacity by projecting measured RGB onto the line from the
expected underlay to the solid blue. This estimate includes rounding,
background decoding and capture error. The green region was under the
strict limit for the earlier Hosanna build and over it for brs-engine, even though
brs-engine was closer to Roku in this overlap.

## Inherited opacity

A parent with 50% opacity draws its green fill at 50%. Its blue child
draws at 25% × 50% = 12.5%, including where they overlap. Applying CSS
opacity to the entire parent flattened both shapes first. Hosanna now
applies the multiplier separately to each draw. The alpha byte of a
fill affects only that fill. A child can opt out with
`inheritParentOpacity = false`. Its local `opacity` field stays unchanged.

We replayed both original ZIPs against the same Ultra model and OS with
Hosanna `aab9cb6616` and brs-engine 2.7.4 with brs-scenegraph 0.7.4.
The table above also includes this new overlap measurement. At 0 and
2,200 ms each preview matched all five 16 × 16 interior patch means
per sample within three levels per channel. The JavaScript trees matched
the corresponding Hosanna BrightScript patch means. Exposed blue still
measured 12.34% in Hosanna, compared with 12.27% on the Ultra.

Strict counts for Hosanna are now **820 / 866 / 312** for the nested
sample and **874 / 1,979 / 2,817** for siblings. Green now exceeds its
864-pixel limit by two. In both samples every changed red or blue pixel
lies within two pixels of an edge. The original masks and thresholds
still apply.

### Check the blend while the scene changes

Eight HD controls compare nested and separate rectangles, a Group,
fill alpha, two ancestors, reversed draw order and an opaque case.
Each has a green patch, a blue patch and an overlap. For these interior
checks only, each 32 × 32 patch mean must stay within three levels of
the Ultra on each RGB channel.

| Check | Earlier Hosanna | Current Hosanna | brs-engine |
| --- | ---: | ---: | ---: |
| Interior patches within tolerance | 20/24 | 24/24 | 24/24 |
| Largest channel error | 18 | 3 | 3 |

A second probe uses eight Right presses to fade a parent, move a child,
hide and show its new parent, remove and restore the child, bypass
inheritance and restore it. Both simulators matched all ten log entries,
including the local opacities and focus at each step. We also checked
clipping, Poster fills and the space around a Label. All four sampled
areas in each of eight tiles matched within three levels in **72/72**
tile states in Hosanna and **62/72** in brs-engine. In one tile the
Ultra kept the green fill bright when inheritance was disabled. The
maximum channel error there was 1 for Hosanna and 92 for brs-engine.
These areas do not establish text shape or motion parity.

In Edge 159.0.4402.72, a JavaScript scene with 225 elements retained
its element count. Across three runs of 120 frames each, the 95th
percentile frame interval was 16.8 ms before and 16.7 ms after, for
both opaque movement and parent fades. Updating the scene and forcing
layout cost more. The 95th percentile rose from 0.9 to 1.1 ms for
opaque movement and from 0.1 to 0.9 ms for fades. The nested ZIP’s
compressed preview script grew from 186,212 to 186,963 bytes with gzip.
These local measurements compare `35acf99a69` with `aab9cb6616` on
one host. They do not measure the Ultra’s frame rate.

## Where the control fails

We introduced defects in copies of each opaque Edge frame and compared
each with its unchanged counterpart. After encoding both copies, a
one-pixel right shift exceeded the red-region limit in both previews.
Reversing red and green or adding 48 red levels to blue also exceeded a
limit. **Clipping one column of blue and adding 18 red levels in separate
trials both escaped detection.** The clip changed 473 of 172,800 encoded
pixels in each preview. Check clipping, color and stacking separately.

Independent controls also exposed a drawing difference. A flat test
pattern displayed as HD rectangles and as one lossless Poster differed
by 17,810 pixels on the Ultra, although both previews produced identical
RGB for both paths. Applying the same JPEG step to the HD rectangle
pattern left **four of twelve correct regions** over the limit and
**four of eighteen deliberate defects** under it. For the same pattern
at native FHD coordinates in a 1280 × 720 area, both previews went
from 30,778 changed pixels to zero after encoding.

On a separate 349-rectangle chart, encoding alone
left 59,241 differences out of 921,600 pixels. A prediction that first
rounded each origin and size down on a 3:2 grid, then area-averaged to HD
before encoding, left zero above 24. It also predicted four visible seams
in 16 joined-rectangle pairs. Neither preview showed the seams.

This prediction used the known opaque layers. It cannot replace an
observed frame or establish a correction for transparent content, text
or posters. The same 2% test missed a removed line in the independent
chart. See [Roku capture limits](./roku-capture.md) for HDMI color shifts.

## Calibrated capture score

**Use the capture model for Full HD stills on the measured Ultra.
Leave HD calibration unmeasured.** The same encoding can remove a
capture artifact in one region and make a real rendering difference
more obvious in another. Every original strict score stays visible.

We froze `ultra-jpeg-v1` at `5991059ebf` before making two new offline
charts. The [signal chart](./roku-capture.md) and an earlier Full HD
rectangle pattern supplied the fit. Encode the complete Edge image
once at quality 75 with 4:2:0 chroma, then use the original foreground
regions and the same 2% limit. Also check each 8 × 8 tile, including
partial tiles along the bottom and right. A mean absolute error above
two levels in any RGB channel fails that region. This catches small
errors that occupy less than 2% of a large region.

On January 2, both previews matched the source RGB of each new chart
exactly. Each had eight regions, observed at startup, after Right and
after Left. All three targets logged the same focus sequence and
returned to their original images. We then introduced eight defects
one at a time in copies of each browser image. The following numbers
apply separately to each preview on the Ultra 4850X, OS 16.0.4.

| Design | Raw differences | After prediction | Clean regions rejected | Defects detected |
| --- | ---: | ---: | ---: | ---: |
| Full HD | 59,442 | 0 | 0 of 24 | 8 of 8 |
| HD | 84,288 | 55,906 | 24 of 24 | 8 inconclusive |

Differences are pixel counts summed over 24 region observations. The
Full HD model caught a small tint, a missing line, an E changed to F,
a one-pixel shift, reversed stacking, a clipped column, a missing item
and stale focus. Six of those would have passed the 2% test on the
predicted image alone. The letter shapes were made from rectangles.
Real font metrics and motion still require separate checks.

The HD model rejected all eight altered patches, but it also rejected
every clean patch, so none of those rejections demonstrates detection.
A separate calculation using the known shapes on a 3:2 grid brought
the residual below 25 levels everywhere. That calculation depends on
knowing the scene. It cannot stand in for what the browser drew.

For an unchanged Full HD [InfoPane](/roku-comparisons?sample=InfoPaneExample)
run at the same commit, the 812 × 490 crop went from 42,994 to 43,877
changed pixels in Hosanna and from 60,512 to 61,550 in brs-engine at
each of two checkpoints. Both still failed. The [refresh guide](./contribute-scenegraph.md#refresh-the-sample-scorecard)
explains how to request the additional score and retain every observation.

## Repeat the diagnosis

The January 2, 2027 replay used Hosanna `f223b6f590`, brs-engine 2.7.4
with brs-scenegraph 0.7.4 and Edge 159.0.4402.72. All twelve stills matched
their earlier counterparts at `2a050a8e8f`. Use the
[gallery refresh guide](./contribute-scenegraph.md#refresh-the-sample-scorecard)
and the rectangle commands in `test/brs-preview/conformance/gallery.md`.
Keep the full-frame originals and the simulator commit with the private
replay so the same masks can be checked again.
