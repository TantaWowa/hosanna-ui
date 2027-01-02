# Foreground similarity protocol

Version `foreground-v1` asks how closely two **native stills** agree in
local contrast, structure and color. It is a diagnostic image similarity
measure. It has no human preference data and makes no claim about which
differences a viewer can detect.

## Definition frozen before the challenge

1. Decode the original developer JPEG and lossless Edge PNG to the same
   8-bit sRGB used by the strict comparison. Use the planned scene size
   and foreground rectangles unchanged for both previews. No search,
   resize, exposure correction, recompression or background adjustment.
2. Within each rectangle, use 8 × 8 windows with uniform weights. Start at
   its top left and advance four pixels on each axis. Include a final
   window flush with each far edge if needed. Never extend beyond the
   rectangle. For an extent under eight, use that full extent once and
   keep the result diagnostic only. Reject empty or out-of-frame regions.
3. Work on the encoded channel values. For each pixel compute luma
   `Y = (77R + 150G + 29B) / 256`. Within each window use population moments.
   The contrast and structure term of structural similarity is
   `S = max(0, (2 cov(Y₁,Y₂) + 225) / (var(Y₁) + var(Y₂) + 225))`.
   Use a separate local color term in place of the luminance ratio.
   For differences of window means use
   `D² = ΔY² + ((ΔB − ΔY) / 1.772)² + ((ΔR − ΔY) / 1.402)²`.
   The window score is `S × 1600 / (1600 + D²)`, from zero to one.
   Color shifts lower the score even on flat fills. Contrast reversal
   cannot cancel a color error. A perfect copy scores one.
4. Report the arithmetic mean of window scores and the lowest score with
   its location. Compare unrounded values. Each region needs a mean of
   at least **0.985** and every window must reach **0.75**. The constants
   set a 15-level contrast stabilizer and a 40-level color scale. For
   otherwise identical windows the limits correspond to a uniform color
   distance of about 4.94 and a single-window distance of about 23.09.
   These are engineering thresholds, fixed across targets and resolutions.
5. Require all planned regions at all comparable checkpoints and all
   resolutions. Never pool areas or average across a journey. Keep the
   raw strict and calibrated decisions unchanged. Do not score evidence
   gaps, blanks or unmatched free-running phases as passes. Keep actual
   content, geometry, clipping, typography, motion, state, input, event
   and timing checks binding. A single still cannot establish timing.

## Validation plan

Use the unchanged offline gallery ZIPs for LabelExample, CheckListExample,
ExtendingCustomComponents and MultiStyleLabelExample. Replay the gallery
schedule at native HD or Full HD as specified. Compare fresh Ultra
developer captures to independent repeats. Use both Edge previews for
the sample scores. Keep foreground decisions separate from whole-viewport
and behavioral observations.

Challenge the repeat captures in memory, before comparing them to the
first Ultra run. Shift a label one pixel, remove its text, blur it and
replace one text region with another. Change the rectangle color and
clip one column. Also try a very small tint. Remove the highlight using
the unfocused row and substitute a stale checklist frame. Reject blank
output. Check motion separately by comparing an intermediate native
checklist recording frame with a frozen earlier frame. This is a
sensitivity check only. HDMI never supplies still scores.

For each trial retain the clean baseline, numeric outcome and any gap.
Report rejected repeats, missed alterations and inconclusive trials.
Do not tune the cutoffs on these inputs or count a mismatch on an
already failing baseline as a detection.

## Score the original captures

Use the [gallery setup](gallery.md#score-an-existing-replay). Set `head`
to the full simulator revision from the capture. Supply the same
`--review FILE` to both commands when using signed observations.

```sh
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --perceptual > "$out/foreground.json"
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --calibrated --perceptual > "$out/all-scores.json"
node --test "$suite/gallery-perceptual.node-test.mjs" "$suite/gallery-score.node-test.mjs"
```

- Read `perceptual.version`, thresholds and `counts` at the top level.
  Inspect the separate `controlCounts` for the 15 offline replacements.
  Every original row stays in the denominator of 64.
- `rows[].perceptual` aggregates each simulator across the planned
  resolutions. Under each case read `results.hosanna.perceptual` and
  `results.engine.perceptual`. The `pixels` decision concerns foregrounds
  alone. The `visual` decision also requires the existing inspections.
  The `combined` decision additionally requires behavioral evidence.
  Read `detail` and the individual checks when those decisions differ.
- Match `frames[].index`, `deviceSha` and `simulatorSha` to the run files
  in the case’s `sources`. Each region has the strict `rect` in native
  pixels, its window count, `mean`, `worst.score`, `worst.rect` and
  `exceeds`. The first lowest window in row-major order wins ties.
  A `gap` prevents a pass. Inspect the whole viewport and every region,
  including those outside the worst window.

## Reproduce the sensitivity study

Use the environment and `capture_gallery` function from
[the capture procedure](gallery.md#capture-matching-journeys).
The device steps replace the developer channel. Each package uses the
exclusive `ms` Device Deck wrapper, which checks Home and releases in
`finally`. Use fresh private directories. To reuse two complete device
runs, set the two reference variables to their paths and skip capture.

```sh
export ROKU_PERCEPTUAL_REFERENCE=$(mktemp -d)
export ROKU_PERCEPTUAL_REPEAT=$(mktemp -d)
set -- LabelExample ExtendingCustomComponents CheckListExample MultiStyleLabelExample
evidence="$ROKU_PERCEPTUAL_REFERENCE"
capture_gallery --source device "$@"
capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" "$@"
evidence="$ROKU_PERCEPTUAL_REPEAT"
capture_gallery --source device "$@"
evidence="$ROKU_PERCEPTUAL_REFERENCE"
node "$suite/gallery-perceptual-check.mjs" --reference "$evidence" \
  --repeat "$ROKU_PERCEPTUAL_REPEAT" > "$out/sensitivity.json"
node --test "$suite/gallery-perceptual.node-test.mjs"
```

The January 2, 2027 runs used `1e1c97f844d94f28f78e55d8ac4980c220cb9b94`,
an Ultra 4850X running OS 16.0.4 on a 1080p display and Edge 159.0.4402.72.
The pinned simulator used brs-engine 2.7.4 and brs-scenegraph 0.7.4.
[Gallery hashes](gallery-inputs.mjs) fix each original ZIP. The report
also records the package digests, capture times, revisions and still
hashes. All 13 pairs of stills were byte-identical, with 16 foreground
comparisons including the two Full HD label regions at each checkpoint.

| Altered device repeat | Mean | Lowest window | Result |
| --- | ---: | ---: | --- |
| Shift label right one pixel | 0.8738 | 0.2597 | Detected |
| Remove text | 0.6391 | 0.0057 | Detected |
| Replace first letter | 0.9838 | 0 | Detected |
| Blur label, sigma 1.2 | 0.9187 | 0.4221 | Detected |
| Clip one column | 0.9926 | 0.6378 | Detected |
| Replace red with RGB (0, 131, 0) | 0.0465 | 0.0464 | Detected |
| Replace red with RGB (254, 2, 0) | 0.9976 | 0.9308 | Missed |
| Remove focus | 0.8214 | 0 | Detected |
| Restore previous focus | 0.7829 | 0 | Detected |

The [sensitivity check](gallery-perceptual-check.mjs) uses fixed coordinates
on these originals. Review the altered regions if their content changes.
The separate 15 fps motion control compares the first Down transition’s
middle frame (66) with itself and with frame 63 before movement. It
scored 1 and 0.7291 respectively. No HDMI frame enters a still score.
The tests also reject a uniform blank even with a forged capture status.

Repeated stills on one device do not establish a capture noise floor
across devices. A local color average can miss fine patterns of equal
luma or tiny changes. The [sample results](../../../website/docs/platforms/roku-sample-scorecard.md#perceptual-foreground-score)
include a perceptual pass that still failed the strict check.
