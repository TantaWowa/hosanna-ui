---
id: platforms-roku-sample-scorecard
title: Roku sample scorecard
description: Compare visual and behavioral results for 64 original Roku packages in Hosanna and brs-engine against a physical Roku Ultra.
---

import {SampleResults, SampleTotals} from '@site/src/components/SampleScorecard';

# Roku sample scorecard

On January 2, 2027, Hosanna matched the Roku Ultra’s behavior on
**22 of 64** original packages and brs-engine on **20 of 64**.
Only [ExtendingCustomComponents](/roku-comparisons?sample=ExtendingCustomComponents)
passed every applicable check in both previews. It draws a red square
and reports initialization and color changes in order.

<SampleTotals />

### What changed between runs

Select January 1 or 2 for that run’s results. **Compare** shows paired
changes across the same packages. Each preview ran independently against
the device. The image method changes the pixel test only. A mismatch on
text, clipping, movement or any other required check still counts.

- **Behavior.** Hosanna went from 19 to 22 passes. Four previously
  unmeasured packages passed (ContentNode, InfoPane, Panel and SimpleBusySpinner).
  AnimationSequential became unmeasured because the recording held frames.
  Among the 25 packages with a measured result on both dates, every result
  tied. For brs-engine, MultiStyleLabel moved to pass and PosterAnimation,
  SimpleTask and Timer moved to mismatch. There were 21 ties. The 39
  unavailable pairs in each preview remain in the denominator.
- **Images.** Hosanna went from one perceptual pass to three. It gained
  [inherited rectangles](/roku-comparisons?sample=PCRectanglesInheritExample&metric=perceptual&step=0&region=2)
  and [z-order](/roku-comparisons?sample=ZORectanglesExample&metric=perceptual).
  The pinned preview kept its two passes. Both previews still failed
  the strict color limit on these rectangles. Calibration covered the
  four matched FHD packages. All four failed in both previews.
- **Focus and timing.** Hosanna changed from mismatch to pass on the focus
  check in CheckList, RadioButtonList, KeyboardDialog, Keyboard and ZoomRowList.
  In [TwoRowFixedFocus](/roku-comparisons?sample=TwoRowFixedFocus&view=video)
  the blue 300 × 376 focus area matched all seven settled positions.
  Midway through the first Right, Roku’s progress was 0.135 and Hosanna’s
  was about 0.456. We could not resolve the Down duration because HDMI
  showed no intermediate frame. brs-engine omitted the blue focus area.

These are changes in observations. The capture clock and available
evidence also changed. A higher pass count alone cannot identify the
cause. The [run details](#revisions-and-evidence) and
[separate focused tests](#later-measurements) give the context for each.

### Text and focus against the Ultra

Each percentage is the **largest changed share of a foreground region**
over all checkpoints. Lower is closer to Roku. All of these samples
still exceeded the 2% strict limit in both previews.

| Original package | Hosanna Jan 1 | Hosanna Jan 2 | brs-engine both dates |
| --- | ---: | ---: | ---: |
| [CheckList](/roku-comparisons?sample=CheckListExample&step=5) | 82.99% | 10.83% | 14.11% |
| [RadioButtonList](/roku-comparisons?sample=RadioButtonListExample&step=4) | 83.03% | 10.17% | 13.14% |
| [LabelList](/roku-comparisons?sample=LabelListExample&step=4) | 10.29% | 7.77% | 13.05% |
| [LabelListFocusStyle](/roku-comparisons?sample=LabelListFocusStyleExample) | 8.91% | 6.43% | 10.12% |
| [LabelListFocusFont](/roku-comparisons?sample=LabelListFocusFontExample) | 10.06% | 7.92% | 11.33% |
| [ZoomRowList](/roku-comparisons?sample=zoomRowListDefaultLayoutTest&view=video) | 100.00% | 7.48% | 10.28% |

The default LabelList and CheckList focus strip measured 380 × 52 at
(426, 244) across all eleven Roku and Hosanna checkpoints. In brs-engine
it measured 376 × 44 at (428, 250). The last focused LabelList title
was 238 px wide on the Ultra, 237 in Hosanna and 235 in brs-engine.
In [the first scroll](/roku-comparisons?sample=LabelListExample&view=video)
the moving title still crossed the focus area early in Hosanna.

### Remaining differences

- In [boundingRecttest](/roku-comparisons?sample=boundingRecttest&step=2)
  both Up presses produced stripes and numeric labels on Roku. Hosanna
  kept the solid yellow rectangle and omitted the coordinates. brs-engine
  drew the guides but printed a width of 243.8084 instead of 243.8085.
- In [variableWidthRowList](/roku-comparisons?sample=variableWidthRowList&step=3)
  Roku and Hosanna moved to item 1 of 3. brs-engine moved to item 2.
  Hosanna printed six content-change notifications where the other
  two printed one. The [SimpleRowList control](/roku-comparisons?sample=SimpleRowList)
  exposed a shared ordering gap. Roku first reported focus after three item
  initializations. Both previews waited for six.
- [BusySpinner](/roku-comparisons?sample=BusySpinnerExample&view=video)
  took about two seconds per turn on Roku and one in Hosanna.
  [SimpleBusySpinner](/roku-comparisons?sample=SimpleBusySpinner&view=video)
  took about two seconds on all three, but Hosanna’s 128 px ring was
  larger than Roku’s 85–86 px ring. The pinned ring was about 80 px.

### Separate BrightScript checks

A [receiver](./scenegraph-coverage.md#how-it-runs) probe compared the same
ZIP against an archived Ultra 4850X trace on OS 16.0.4. Both previews
matched all five lines. Calling with the first and second receivers,
then reassigning `m` inside a method, left the two original objects and
the calling scene intact. Hosanna matched in fast and native timing modes.

In a separate Edge debugger test, a breakpoint in `locals.brs` at
line 5, column 3 hit before and after reload. The original arguments
were `key = "right"`, `scale = 11`, `layout = 22` and `color = 33`.
`scale + layout + color` evaluated to 66 on both pauses. These probes
sit outside the 64 originals. They do not establish all component,
observer or Task scope behavior.

## Inspect a sample

Watch the focus outline move in [GridPanel](/roku-comparisons?sample=GridPanelExample&view=video)
or [RowList](/roku-comparisons?sample=RowListExample&view=video). Both use
offline controls. For any sample, choose **Compare checkpoints** in its row
to step through the recorded inputs. Drag the wipe across a pair or use
**Difference** to see where the displayed pixels differ. Those previews
include scaling and compression. The table uses the original measurements.

Each preview shows **image**, **visual**, **behavior** and **combined** results
in that order. Choose **Image** under **Check** to filter by the selected
image test alone. The two **pass only** filters require a verified pass in
one preview and a mismatch or unsupported result in the other.

Try the [nested rectangles](/roku-comparisons?sample=PCRectanglesInheritExample&metric=perceptual&step=0&region=2).
At checkpoint 0, both previews pass the perceptual test in region 1.
In region 2 Hosanna improved from 0.9734 to 0.9968 against a minimum
of 0.985. brs-engine scored 0.9945 both times. The original content
check still fails for both previews, so both fail the sample.

Open a row to inspect checks and source. **First miss** jumps to a failed
region. **Outline** marks the same scene coordinates on all three stills.
Use the arrow keys to step through checkpoints. **Link to this view** keeps
the build, image test, region and checkpoint. An outline only appears on
a matching ZIP, resolution and build. Some recordings show a later build
or a substituted control. Check the build label before comparing them.
The January 1 → 2 filters find gains, losses, ties or unavailable pairs
in either preview for the selected check. Expand an offline control to
inspect its own results separately from the original.

<SampleResults />

## Later measurements

These focused replays followed the January 1 baseline. Each uses its
own build and checkpoints. The January 2 full run above has separate
scores and evidence.

We reran six unchanged packages in both previews at Hosanna
`3ce7ac85fd`, using the original keys and Ultra frames. The
[five comparable examples](https://github.com/user-attachments/assets/a13a72f1-0df9-4217-a866-12ce155d3337)
cover 25 checkpoints. Each number below is the **largest percentage of
changed pixels** in any scored foreground region at any checkpoint.
Lower is closer to Roku. All five improved in Hosanna, and all five
still exceeded the 2% limit in at least one region.

| Sample | Hosanna baseline | Hosanna rerun | brs-engine rerun |
| --- | ---: | ---: | ---: |
| Button | 78.01% | 14.31% | 25.63% |
| ButtonGroup | 69.33% | 4.66% | 12.45% |
| CheckList | 82.99% | 9.26% | 14.11% |
| RadioButtonList | 83.03% | 8.61% | 13.14% |
| ZoomRowList | 100.00% | 8.87% | 10.28% |

- **Buttons and lists.** After [the focus and selection changes](./scenegraph-coverage.md#buttons-and-choice-lists)
  in #180, the checklist highlight stayed at (426, 244) like Roku’s.
  The [list replay](https://github.com/user-attachments/assets/2c7491f4-ec3d-462f-9753-d2fda8e46213)
  still shows differences during motion.
- **ZoomRowList.** [Package lookup](./scenegraph-coverage.md#packaged-posters)
  in #177 restored [all 90 visible posters](https://github.com/user-attachments/assets/17709a1c-1e5c-4792-a9f0-6e959cdefcf7).
  In the main artwork region alone, the worst difference fell from 100% to
  1.43% in Hosanna. It reached 4.79% in brs-engine.
  In [a later replay](/roku-comparisons?sample=zoomRowListDefaultLayoutTest&view=video&head=0d50ebdb054ae3ab5bbf2a443c1d275d1988bc8a)
  at `0d50ebdb05`, Hosanna [slides the posters](./scenegraph-coverage.md#zoomrowlist-horizontal-motion)
  and updates the counter at landing. All seven settled positions matched
  Roku. The strict image check stayed at 50 of 90 regions for Hosanna
  and 0 of 90 for brs-engine. This targeted run leaves the original
  64-sample totals unchanged.
- **MaskGroup.** The sixth sample [renders after #175](https://github.com/user-attachments/assets/57067444-63c2-447a-9477-fd040b231df8).
  Blank phases fell at different times, leaving its still comparison
  unmeasured. Aligning the [five sweeps](https://github.com/user-attachments/assets/c4146096-42b3-4c4a-a9ba-c627b5b8896b)
  once at the first reveal gave median visible times of 533 ms on Roku,
  560 ms in Hosanna and 680 ms in brs-engine. Each frame spans about 67 ms
  on Roku and 40 ms in Edge. A [separate motion check](./scenegraph-coverage.md#maskgroup-motion)
  found that both previews exceeded the movement and timing limits.

These comparisons cover selected checks and leave both full runs intact.

### LabelList rerun

All three original HD packages ran on the Ultra and both Edge previews.
The first two numeric columns show the mean absolute error in focused
title width across launch, Down, Down, OK and Up. The range in parentheses
covers those five observations. The last two columns show the worst
foreground pixel difference from the Ultra across the same checkpoints.

| Original package | Hosanna width error | brs-engine width error | Hosanna pixels | brs-engine pixels |
| --- | ---: | ---: | ---: | ---: |
| [LabelListExample](/roku-comparisons?sample=LabelListExample&head=d9ee665fca82a7d6fe208bbb8cdee215b4ef43a3) | 0.4 px (0–1) | 2.8 px (2–4) | 8.36% | 13.05% |
| [LabelListFocusStyleExample](/roku-comparisons?sample=LabelListFocusStyleExample&head=d9ee665fca82a7d6fe208bbb8cdee215b4ef43a3) | 1.8 px (1–3) | 3.8 px (3–5) | 6.81% | 10.12% |
| [LabelListFocusFontExample](/roku-comparisons?sample=LabelListFocusFontExample&head=d9ee665fca82a7d6fe208bbb8cdee215b4ef43a3) | 1.0 px (1–1) | 3.8 px (0–8) | 8.23% | 11.33% |

In that order, Hosanna averaged 7.2, 7.8 and 1.6 px at `f8bc796a91`.
The first shared font measurements at `491d4d7217` brought default and
floating errors down to the values above but increased the enlarged
error to 5.8 px. The [run shown in the table](./scenegraph-coverage.md#labellist-text-and-focus)
at `d9ee665fca` includes the HD font rounding fix. The regular title
immediately below focus averaged 1.2 px of width error in each sample
in Hosanna and 2.6, 2.6 and 2.4 px in brs-engine.

After the startup callback fix at `d942e70671`, we reran both Edge
previews with the same packages and inputs. All 30 checkpoint images
matched their earlier captures byte for byte. The explorer retains the
recorded build `d9ee665fca`.

The [letter placement rerun](./scenegraph-coverage.md#letter-placement-in-list-titles)
on the Ultra and both Edge previews used the same three original packages.
From `6bc59f4940` to `64a1c6db70`, Hosanna's changed pixels fell from
144,341 to 135,884 across the 15 foreground regions. Every checkpoint
improved. The worst differences were 7.77% for default, 6.43% for floating
and 7.92% for enlarged text. The brs-engine maxima matched the table.

Both previews still exceeded the 2% pixel limit in all three samples.
The original channels expose no selection log, so the separate callback
control cannot give them a combined pass.

### Stock input rerun

We replayed the [stock keyboard and text entry examples](./scenegraph-coverage.md#stock-keyboard-and-text-entry)
in Edge on Hosanna `8c956583e2` and pinned brs-engine using the same 24
Ultra checkpoints. The table shows the largest percentage of changed
pixels in each sample’s scored foreground region. Hosanna was closer
on this measure at every checkpoint. **Both previews still missed the
2% limit on all four samples.**

| Sample | Stills | Hosanna baseline | Hosanna rerun | brs-engine rerun |
| --- | ---: | ---: | ---: | ---: |
| Keyboard | 9 | 73.90% | 4.07% | 7.43% |
| MiniKeyboard | 9 | 80.57% | 2.84% | 10.76% |
| PinPad | 4 | 90.00% | 3.02% | 6.28% |
| TextEditBox | 2 | 99.96% | 6.68% | 18.54% |

Both previews now reach the same focused keys and produce the same
visible input as the Ultra. The full keyboard enters `h a` and the mini
keyboard enters `hgb`. The PIN stays masked. Neither keyboard sample
nor the PIN sample logs field callbacks, so all three remain unmeasured
for behavior. Only TextEditBox passes behavior in both previews. No
sample in this rerun passes all applicable checks.

### Legacy dialog rerun

On January 2, 2027 we replayed all 20 checkpoints in four unchanged HD
dialog samples against a Roku Ultra 4850X, OS 16.0.4. Both previews used
Edge 159. These are the **worst foreground pixel differences** from Roku
per package. The baseline is the 64-sample run at `3e912e2`. The two
later Hosanna revisions use a new four-package hardware capture.
The [node coverage table](./scenegraph-coverage.md#legacy-dialogs) lists
the panel sizes and key sequences.

| Original sample | Stills | Hosanna baseline | Hosanna `3a3a9c1` | Hosanna `3351e5a` | brs-engine 2.7.4 with SG 0.7.4 |
| --- | ---: | ---: | ---: | ---: | ---: |
| DialogExample | 4 | 53.31% | 1.96% | 1.96% | 27.80% |
| PinDialogExample | 6 | 27.62% | 1.71% | 1.71% | 6.36% |
| KeyboardDialogExample | 6 | 26.32% | 3.25% | 2.94% | 22.64% |
| ProgressDialogExample | 4 | 48.07% | 1.64% | 1.64% | 29.05% |

Hosanna was closer on that measure at every checkpoint. **16 of 20**
stills met the original 2% limit in Hosanna. The four open keyboard
frames exceeded it. At the first open checkpoint, 8,106 of 13,334
differing pixels were in key labels and actions, 3,152 in the title
and 44 in the edit strip and cursor. Changing the shared keyboard
also reduced the worst difference in the separate nine-checkpoint
KeyboardExample from 4.07% to 3.79%.

Both previews reached the same visible states. After aligning on first
dimming, the Down highlight in KeyboardDialog began 440 ms later than
the HDMI recording in Hosanna and 400 ms later in brs-engine. PinDialog
differed by 173 ms and 133 ms respectively against a 134 ms limit.
Hosanna measured 133 ms for the same PIN move in the preceding run.
These recording offsets include capture variability. They don't isolate
input latency.

The ProgressDialog ring took about two seconds per clockwise turn on
all three targets. It disappeared after 46 frames at 15 fps on Roku
and 76 at 25 fps in both previews. In Hosanna the artwork followed the
ring by six frames in this run and one in the preceding run.

Including the artwork delay, Hosanna passed the behavior checks on
Dialog alone. The pinned preview passed on Dialog, PinDialog and
ProgressDialog. Letter shapes still differed, and both previews missed
the perceptual test in all four packages. HD calibration remains
unverified. **Neither preview passed all applicable checks on any of
the four.** The explorer and the 64-sample totals retain their own
recorded revision.

### Perceptual foreground score

**Check the lowest-scoring window as well as the average.** Clipping
one column from a 200 × 200 square gave a mean similarity of 0.9926.
That passed the mean limit. The window at the edge scored 0.6378 and
caught the defect.

We froze `foreground-v1` at `1e1c97f844` before this January 2 study.
It compares the original developer JPEG and Edge PNG in 8-bit sRGB.
Each 8 × 8 window combines local contrast and structure with the
difference in average brightness and color. The windows advance four
pixels at a time and include both edges of the original foreground.
A perfect copy scores 1. Every region at every matched checkpoint
needs a mean of at least **0.985** and a lowest score of at least
**0.75**. Regions smaller than a window remain unmeasured. These limits
have not been tested against human judgments.

On the same Roku Ultra 4850X, OS 16.0.4, the 13 developer stills were
byte-identical across two independent runs. All 16 region comparisons
scored 1. We changed copies of the repeated images in memory. Eight
of nine alterations failed, including a one-pixel shift, substituted
letter, missing text, blur, wrong color, clipped edge, missing highlight
and stale focus. **A subtle red tint escaped detection.** In a separate
15 fps HDMI test, freezing a checklist transition three frames early
scored 0.7291. Check motion and timing independently.

For each unchanged package, the table gives the **lowest regional mean**
over all checkpoints, then the **lowest window**. Higher is closer to
Roku. We ran both previews in Edge 159.0.4402.72 with Hosanna at
`1e1c97f844`, brs-engine 2.7.4 and brs-scenegraph 0.7.4.

| Sample | Hosanna mean / lowest | brs-engine mean / lowest |
| --- | ---: | ---: |
| Inherited rectangle | 0.9984 / 0.9202 | 0.9984 / 0.9202 |
| CheckList | 0.8256 / 0 | 0.7396 / 0 |
| Label | 0.8070 / 0 | 0.6473 / 0 |
| MultiStyleLabel | 0.7543 / 0 | 0.6068 / 0 |

Only the inherited rectangle passed in both previews. The zeroes
indicate at least one local contrast reversal. A higher mean still
leaves visible text and alignment differences.

We also rescored the **existing January 1 recordings** without changing
the original results. On the perceptual image check alone, Hosanna
had 1 pass, 31 mismatches, 2 unsupported and 30 unmeasured out of 64.
brs-engine had 2 passes, 31 mismatches and 31 unmeasured. Its extra pass
was [PCRectanglesInheritExample](/roku-comparisons?sample=PCRectanglesInheritExample&head=60816856310829d1c453178eefc3a27d8ee19b08&metric=perceptual),
which still exceeded the strict pixel limit. Both previews retained
one combined pass. See the [refresh guide](./contribute-scenegraph.md#refresh-the-sample-scorecard)
to reproduce all three scores.

## Scoring rules

### Three image tests

Use the Ultra’s developer JPEG and the lossless Edge PNG for stills.
Use HDMI and the Edge recordings for motion. Scaling the public sheets
for display never changes the measurements.

| Image test | What must pass |
| --- | --- |
| Strict | At most 2% changed pixels per region. A change requires an absolute difference above 24 in at least one RGB channel. |
| [Calibrated](./roku-rectangle-capture.md#calibrated-capture-score) | Predict a single full-frame JPEG at quality 75 with 4:2:0 sampling. Apply the same 2% limit and require a mean absolute error of at most 2 per channel in every 8 × 8 tile. Only Full HD passed calibration. |
| [Perceptual](#perceptual-foreground-score) | Require a mean similarity of at least 0.985 per region and 0.75 in every 8 × 8 window. This test missed a subtle tint during validation. |

Strict and calibrated also check the full frame with the planned clock
allowance. An image pass requires every matched checkpoint at every
requested resolution. A still from an unmatched animation phase leaves
the image result unmeasured. Inspect motion independently.

### Whole sample

We scored each simulator against the device. **Visual** requires the
selected image test and every applicable original visual check, including
strict content. **Combined** requires every applicable visual and
behavioral check to pass in every requested resolution.
A **mismatch** records a measured difference. **Unsupported** means the
preview lacked a required feature. **Unmeasured** means there was no
reliable comparison. **Inapplicable** means the journey had no such check,
for example text on a solid rectangle. A mismatch takes precedence over
unsupported and unmeasured checks in the totals. Each sample still lists
those gaps.

- **Visual.** Compare foreground content, clipping, overlap, text and
  motion. Match strings, line breaks, truncation and glyphs exactly.
  Allow 3 scene pixels per edge and 2 per text baseline. A pixel counts
  as changed when any RGB channel differs by more than 24 out of 255.
  At most 2% may change in each foreground region. Missing content fails
  even below that threshold. Exclude only changing clock digits where
  the plan allows it.
- **Behavior.** Verify state, focus, navigation, selection, events and
  timing. Match values, counts and order exactly. A screenshot cannot
  confirm a callback. For example, [FloatingFocusWrap](https://github.com/user-attachments/assets/48dd8367-30c9-4cf0-a03c-9e70836161f2)
  reached item 24 on Roku and Hosanna, and 23 on brs-engine. The
  January 2 replay includes the initial Hosanna callback, but the complete
  startup logs still differ.
- **Movement and timing.** Align recordings once on the first common event.
  Check positions at 25%, 50% and 75%, plus holds, reversals and endpoints.
  Allow 6 scene pixels of displacement and 134 ms of timing difference.
  Require at least 15 fps and no more than 100 ms between matched key
  sends. The maximum was 12 ms on January 1 and 10 ms on January 2. The [checklist video](https://github.com/user-attachments/assets/1cceda36-b39e-4021-a15a-af27c5fdaf82)
  pairs 15 fps HDMI with 25 fps Edge footage.

**Timing limit on the recorded baseline.** In a later Edge 159 test,
350–367 ms of `requestAnimationFrame` updates occupied 440 ms in the
25 fps Playwright recording. Even at normal playback speed, these clips
can stretch short movements. Use them to compare geometry, sequence and
direction. The historical scores remain unchanged. Verify precise duration
or latency with new captures that retain compositor timestamps.
The [Roku capture measurements](./roku-capture.md) also show how repeated
HDMI frames can hide intermediate motion.

### What the evidence leaves open

The 64 samples required **65 resolution cases**. RectangleExample passed
at HD (1280 × 720). All three returned HD again for FHD (1920 × 1080).
The Ultra returned HTTP 503 on RectangleRotatedExample. A blank frame,
wrong scene size or failed device launch provides no evidence of a match.

**15 originals** reference external services. Edge used offline responses.
We kept those packages off live networks and left the original device
comparisons unmeasured. Separate runs rewrote URLs to local fixtures
on all three targets. These 15 controls contribute no passes or failures
to the original totals. Choose **External hosts** in the sample filter to
find them.

The Ultra produced JPEG stills and Edge produced PNGs. On January 1 in
`ZORectanglesExample` both previews matched each other exactly in one
180 × 60 crop. Against Roku, 874 pixels differed, all within 2 px of an
edge. Re-encoding the PNG as JPEG reproduced that count. We kept the
mismatch because the test cannot isolate every cause. A
[follow-up rectangle comparison](./roku-rectangle-capture.md) separates
encoding from placement and shows a difference in inherited opacity
that the pixel threshold missed. On January 2 the same crop had
838 changed pixels in Hosanna and 874 in brs-engine.

## Revisions and evidence

The [original examples](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components)
ran with empty launch arguments and a 1080p display profile. Each sample
links to the original source and ZIP digest. The January 1 rows also
link to the eight reviewed overview sheets from #178. The [three-way comparison](https://github.com/user-attachments/assets/86c1a3cf-87f9-4e5f-9760-2bf1ac7d4ca9)
from #182 shows the passing square, CheckList and FloatingFocusWrap.

### January 2, 2027 UTC

- Hosanna and the recording and scoring tools used
  `3e912e268163a0508ea1a70ae5d513be33bd5a4b`. The Ultra 4850X ran
  OS 16.0.4 at 1080p. Both Edge 159.0.4402.72 sessions used the same
  package and inputs as the device in each matched run. brs-engine
  stayed at 2.7.4 with brs-scenegraph 0.7.4.
- We recorded 297 device checkpoints across 48 originals and 15
  offline controls, including 51 HDMI recordings. Edge used compositor
  timestamps. Scheduled key times differed by at most 10 ms, still
  requests by at most 35 ms. The [SimpleAnimatedSprite](/roku-comparisons?sample=SimpleAnimatedSprite)
  reference preview reported a different scene resolution. Its comparison
  remains unmeasured.
- For ContentNode, HDMI became ready 1,449 ms after the first scheduled
  checkpoint. The RadioButtonList and boundingRecttest recordings stopped
  before the final checkpoint. We retained those three attempts privately
  and used the first complete device rerun of each whole sequence. The
  ZIPs, OS and schedules stayed the same. No frames were spliced.
- The 119 reviews bind to the new capture hashes. The SHA-256 of the
  three-test report is
  `6f4a263e3c68311f98a1a7aff273b988c30403804821dc4fd3d1666c46753cf4`.
  The independent strict-only run matched the reconstructed report at
  `f0a92feb54e4896155ac6fa06bc796f0a435e9764525fa388b823be8e4710858`.
- The separate receiver ZIP had SHA-256
  `1241203224e6b79db17410232679e6197f66135ee4876ecbb5765054b9c6e04c`.

### January 1, 2027 UTC and focused replays

- **Hosanna and the capture harness** used
  `60816856310829d1c453178eefc3a27d8ee19b08`. Only the Ultra recording
  for ExtendingCustomComponents used the earlier harness
  `314428a83bc9298b92a1ebd3ab3437f2a79a14a7` with identical ZIP bytes.
- **Microsoft Edge 159.0.4402.72** ran the previews separately.
  The other preview used [brs-engine 2.7.4](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158)
  and brs-scenegraph 0.7.4.
- **Scoring** used `875c7ab18856d47c6616d48aa992a71938247dfa` and 118
  inspections bound to the replay. The reviewed report’s SHA-256 was
  `35e53c58b0eadd14da9ead51bcb51385c5b17cb0ca75e9558c107ad79b1fcd33`.
- **The three-test report** used the same recordings and reviews at
  `30440b230a89ee75d824ea34d3d0facff70116d1`. Its SHA-256 was
  `b971f15b7e297dbfebf5f571626804daff8055b91aa27d7d8b54033d1ecae5e0`.
  The strict report remained byte-identical. Both previews retained one
  combined pass with the perceptual test. Neither had a calibrated combined
  pass because the inherited square uses HD.
- **The button, list and mask rerun** used
  `3ce7ac85fddbd3f7a19b3cdf0ab5d6e0548c0ff4`.
- **The stock input rerun** used
  `8c956583e2b16f5a286ba48087b3d915879a6ef1`.

To verify a change, [refresh the sample comparison](./contribute-scenegraph.md#refresh-the-sample-scorecard).
For individual node types, see [the 72-node replay](./scenegraph-scenarios.md).
