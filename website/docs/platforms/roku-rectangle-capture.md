---
id: platforms-roku-rectangle-capture
title: Rectangle edges and JPEG
description: Separate JPEG artifacts, SceneGraph rectangle placement and opacity differences in two original Roku samples.
---

# Rectangle edges and JPEG

**Both previews still fail the strict visual check on both samples.**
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

Each cell gives changed pixels in the red, green and blue regions in that
order. Those regions overlap. Their areas are 10,800, 43,200 and 172,800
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
green, **Hosanna drew a bluer patch**. In a 16 × 16 block at (528, 312),
the per-channel differences stayed below the strict threshold.

| Nested blue over green | Mean RGB | Apparent opacity |
| --- | --- | ---: |
| Ultra | 65, 127, 116 | 12.50% |
| Hosanna | 73, 117, 128 | 18.96% |
| brs-engine | 66, 128, 118 | 12.72% |

We estimated opacity by projecting measured RGB onto the line from the
expected underlay to the solid blue. This estimate includes rounding,
background decoding and capture error. The green region was under the
strict limit for Hosanna and over it for brs-engine, even though
brs-engine was closer to Roku in this overlap.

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

## Repeat the diagnosis

The January 2, 2027 replay used Hosanna `f223b6f590`, brs-engine 2.7.4
with brs-scenegraph 0.7.4 and Edge 159.0.4402.72. All twelve stills matched
their earlier counterparts at `2a050a8e8f`. Use the
[gallery refresh guide](./contribute-scenegraph.md#refresh-the-sample-scorecard)
and the rectangle commands in `test/brs-preview/conformance/gallery.md`.
Keep the full-frame originals and the simulator commit with the private
replay so the same masks can be checked again.
