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

Strict counts for that Hosanna build were **820 / 866 / 312** for the nested
sample and **874 / 1,979 / 2,817** for siblings. Green exceeded its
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
in 16 joined-rectangle pairs. Neither preview showed them in that run.

This prediction used the known opaque layers. It cannot replace an
observed frame or establish a correction for transparent content, text
or posters. The same 2% test missed a removed line in the independent
chart. See [Roku capture limits](./roku-capture.md) for HDMI color shifts.

## HD rectangle edges

On an Ultra 4850X with OS 16.0.4, an HD scene fills a 1080p display.
A rectangle at x = 1 starts one display pixel from the left. A width of
one HD unit also covers one display pixel. Rounding the two endpoints
instead would give a two-pixel width. In the 720p screenshot, that
difference appears as a change in brightness along the edge.

Hosanna now combines the ancestors’ translations and scales, multiplies
by 1.5 and truncates the position and size separately toward zero.
Only the paint and clip change. A child keeps its original coordinates,
size and opacity. The same browser nodes draw JavaScript and BrightScript.

### Original samples

We repeated the two ZIPs at 0 and 2,200 ms in Edge 159.0.4402.72.
The table compares Hosanna `3469e72607` and `85c66063e3` with brs-engine
2.7.4 and brs-scenegraph 0.7.4. Each cell counts raw differences above
24 in the same red, green and blue regions as before.

| Sample | Hosanna before | Hosanna after | brs-engine |
| --- | ---: | ---: | ---: |
| Siblings | 874 / 1,979 / 2,817 | 838 / 1,977 / 2,103 | 874 / 1,979 / 2,817 |
| Nested | 820 / 866 / 312 | 549 / 404 / 77 | 820 / 866 / 310 |

**Both previews still fail both samples.** Each red region exceeds 216
changed pixels. The nested green region now passes in Hosanna.
The equivalent JavaScript trees and BrightScript ZIPs produced identical
RGB frames in Hosanna. All twelve exposed edges per scene were within
one pixel of the Ultra. The nested blue-over-green mean stayed at
66, 128, 118.

The same quality-75 JPEG diagnostic left zero differences above 24 in
all six Hosanna regions. This earns no score credit. A one-pixel shift
in a copy of the siblings changed 242 encoded red-region pixels. Clipping
a single blue column changed only 473 blue-region pixels, below its limit.

### Independent controls

We fixed a new 40-cell input and its measurement area before capture.
It places thin lines and rectangles under two Groups, including odd,
even and fractional coordinates. The first two rows below cover the top
1,280 × 600 pixels of this chart. The other rows cover separate HD
frames. Each value counts pixels above the same raw threshold.

| Control | Hosanna before | Hosanna after | brs-engine |
| --- | ---: | ---: | ---: |
| 40 cells at rest | 6,540 | 34 | 7,733 |
| Parent moved by one on both axes | 6,566 | 27 | 7,598 |
| 48 nested origins | 19,638 | 11,117 | 19,141 |
| 349 opaque rectangles | 109,224 | 64,430 | 109,224 |
| Separate 455-shape chart | 35,894 | 27,561 | 35,894 |
| 16 joins | 4,648 | 940 | 4,648 |

For each cell we also measured the smallest box enclosing pixels more
than 24 red levels above the gray background. The Ultra had visible ink
by that rule in 38 of 40 cells at each position. Hosanna matched all
four edges in **36 of 40** at rest and **31 of 40** after Right.
The earlier build matched 3 and 3, and brs-engine matched 7 and 6.
A one-pixel horizontal shift in each image copy gave zero exact matches.
We kept faint or absent boxes in the denominator.

Right moved the parent, Up hid it, Down showed it and Left returned it.
The two BrightScript previews and Roku logged the same position, size,
visibility and focus sequence. In Hosanna, JavaScript and BrightScript
matched pixel for pixel through all five frames. Separate checks covered
parent and child clipping, 1.25× scale and translucent overlap.
On 24 horizontal and vertical strips starting at negative coordinates,
all 30 red readings stayed within ten levels of Roku on 24 strips in
Hosanna and two in brs-engine.

### Limits of the measurement

- On the 349-rectangle chart the JPEG diagnostic still left 91 changed
  pixels. On the 455-shape chart it left 1,765. The HD capture path still
  has no validated calibration.
- For four joins the Ultra showed a line with a contrast of 143, 143,
  144 and 148 red levels toward the background. Hosanna measured 144 on
  each. The other twelve joins were solid on Roku. Hosanna `85c66063e3`
  drew a faint 47-level line on eight of them. See the
  [follow-up measurement](#touching-opaque-rectangles) below.
- The original and updated Hosanna Full HD frames were identical across
  the five states. The new chart still differed from Roku at 2,846 pixels
  at rest. Rotations, reflections and scales below two thirds keep the
  browser’s ordinary geometry. The HD result covers only the measured
  display profile.

### Rendering cost

We moved 225 JavaScript rectangles in Edge, first through one parent and
then individually. Each run used 20 warm-up frames and 180 measured
frames. The 95th percentile frame interval stayed between 16.7 and 16.8 ms
in HD and Full HD. The scene kept 226 elements including the parent.

In HD the 95th percentile time to update fields and force layout was
0.2 ms for parent motion and 0.6 ms for individual motion in one run
before this change. Across three runs after it, those times ranged from
0.7 to 2.7 ms and 1.2 to 3.1 ms respectively. The extra work depends
on how many fills move together. These measurements cover one host.

### Touching opaque rectangles

**Hosanna matched all 16 joins on the Ultra.** The four real lines stayed
visible. The other twelve pairs looked like a single solid rectangle.
Two independent CSS clips had let the background show through an edge
even when the fills covered every display pixel between them.

We repeated `JoinedRectangles` on a 4850X running OS 16.0.4, with a
1280 × 720 scene and 1920 × 1080 display. Edge 159.0.4402.72 ran Hosanna
`cf10001b14` and `93f5d35fe5`, plus brs-engine 2.7.4 with brs-scenegraph
0.7.4. The original ZIP's SHA-256 starts with `d5d8539a80bd2856`.
No keys or launch arguments were needed.

For each pair we averaged red over 92 pixels along the join and subtracted
it from the same strip of a single solid fill. We reversed the sign for
dark ink, so positive numbers mean a shift toward the background. Within
each row, origin and first extent are even/even, even/odd, odd/even and
odd/odd, in that order. X measures side-by-side fills and Y measures
stacked fills.

| Axis and ink | Ultra | Hosanna before | Hosanna JS and BRS after | brs-engine |
| --- | --- | --- | --- | --- |
| X light | 0, 0, 0, 143 | 0, 47, 47, 144 | 0, 0, 0, 144 | 0, 0, 0, 0 |
| Y light | 0, 0, 0, 143 | 0, 47, 47, 144 | 0, 0, 0, 144 | 0, 0, 0, 0 |
| X dark | 0, 0, 0, 144 | 0, 47, 47, 144 | 0, 0, 0, 144 | 0, 0, 0, 0 |
| Y dark | 0, 0, 0, 148 | 0, 47, 47, 144 | 0, 0, 0, 144 | 0, 0, 0, 0 |
| Within ten levels of the Ultra | 16/16 | 8/16 | 16/16 | 12/16 |
| Full-frame pixels differing by more than 24 | 0 | 940 | 12 | 4,648 |

The original 50-level classification counted all 16 pairs correctly
in both Hosanna builds. The ten-level comparison exposes the eight
faint lines that slipped through that check. We kept the raw JPEG and
PNG measurements and the original scorecard thresholds.

We fixed a second layout and its checks before running it on hardware.
`BlindJoins` (SHA-256 prefix `ba283aeeb769fca2`) varies the widths,
axes, contrast and draw order of 24 pairs. Right moves their parent
by 13 units across and nine down. Up hides one fill and changes the
color of another. Down restores them and Left returns the parent.
That gives 120 observations, with two changed pairs checked separately
while they no longer show matching fills.

| Within ten levels | Hosanna before | Hosanna JS and BRS after | brs-engine |
| --- | ---: | ---: | ---: |
| HD | 59/118 | 118/118 | 89/118 |
| Full HD | 118/118 | 118/118 | 118/118 |

The updated HD readings differed by at most two levels. The two
Hosanna paths produced identical RGB frames at every checkpoint.
Both simulators matched Roku’s reported bounds, visibility and focus.
The Full HD frames stayed identical to the earlier build. A separate
349-shape chart was unchanged. On the 455-shape chart, raw differences
above 24 fell from 27,561 to 27,543.

Only consecutive, visible solid fills of the same opaque color share
an edge. Their full spans must meet on the display grid. A parent can
clip the pair. A local clip, child artwork, effect, scale or rotation
keeps each draw independent. The extra controls for different colors,
partial opacity, fill alpha and an intervening layer kept their earlier
pixels. Some still differ from Roku. The joined-fill result does not
establish parity for those cases.

We alternated the two Hosanna builds for three paired HD runs with
225 JavaScript rectangles, 20 warm-up frames and 180 measured frames
per case. Both builds kept 226 elements and a 95th percentile frame
interval of 16.7–16.8 ms. Moving 15 rows of adjoining fills took extra
work. The median of the three 95th percentile field-update and layout
times rose from 2.2 to 2.7 ms, with ranges of 2.1–2.4 and 1.0–2.8 ms.
For separated fills the same measure went from 2.3 to 2.4 ms for parent
motion and stayed at 3.0 ms for individual motion.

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
